/**
 * automation-pipeline — executa uma regra de automação (módulo #16)
 * Suporta: disc_analysis, eq_analysis, bias_analysis, full_pipeline, notify, webhook
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { fetchWithTimeout } from '../_shared/retry.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  parseBody,
} from '../_shared/mod.ts';
import { AutomationPipelineContracts } from '../_shared/contracts.ts';
import { webhookTargetError } from '../_shared/scheduleTarget.ts';
import { deliverWebhook, segredoDoWebhook } from '../_shared/webhookSender.ts';
import { analisar, textoDoGatilho, type TipoDeAnalise } from './analises.ts';

import { getCorsHeaders } from '../_shared/cors.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

Deno.serve(handlerComTelemetria('automation-pipeline', async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const startedAt = Date.now();
  // Só existe depois que a regra foi lida e autorizada: antes disso não há execução a registrar.
  let registrar:
    | ((status: Desfecho, result: Record<string, unknown> | null, motivo?: string) => Promise<void>)
    | null = null;
  try {
    const auth = req.headers.get('Authorization');
    if (!auth) return json(req, { error: 'unauthorized' }, 401);

    const supabaseUrl = requireEnv('SUPABASE_URL');
    const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
    const userClient = createClient(supabaseUrl, requireEnv('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: auth } },
    });
    const admin = createClient(supabaseUrl, serviceKey);

    const { data: userData } = await userClient.auth.getUser();
    if (!userData.user) return json(req, { error: 'unauthorized' }, 401);

    const rate = await checkRateLimit(
      getRateLimitIdentifier(req, userData.user.id),
      RATE_LIMITS.heavy,
    );
    if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);

    // Antes: 400 com `{ error: 'Payload inválido', details: {...fieldErrors} }`.
    // Agora: 422 canônico (`code: VALIDATION_ERROR` + `fields[]`) vindo do `parseBody`.
    const { data: parsed, error: validationError } = await parseBody(
      req,
      AutomationPipelineContracts,
      { defaultVersion: 'v1' },
    );
    if (validationError) return validationError;
    const body = parsed!;

    const { data: rule, error: ruleErr } = await admin
      .from('automation_rules')
      .select('*')
      .eq('id', body.rule_id)
      .maybeSingle();
    if (ruleErr || !rule) return json(req, { error: 'rule not found' }, 404);

    // A regra veio com service_role (sem RLS): só membro do workspace dela executa. Lido com
    // o client do usuário, como em graph-execute, e 404 para não confirmar que o id existe.
    const { data: membership } = await userClient
      .from('workspace_members')
      .select('workspace_id')
      .eq('user_id', userData.user.id)
      .eq('workspace_id', rule.workspace_id)
      .maybeSingle();
    if (!membership) return json(req, { error: 'rule not found' }, 404);

    registrar = async (status, result, motivo) => {
      const { error } = await admin.from('automation_logs').insert({
        rule_id: rule.id,
        workspace_id: rule.workspace_id,
        user_id: userData.user!.id,
        status,
        trigger_payload: body.payload ?? null,
        result,
        error_message: motivo ?? null,
        duration_ms: Date.now() - startedAt,
      });
      if (error) console.error('automation-pipeline: log não gravado:', error.message);
    };

    if (!rule.is_active) {
      await registrar('skipped', null, 'rule inactive');
      return json(req, { status: 'skipped', reason: 'rule inactive' });
    }

    let result: Record<string, unknown> = {};
    let status: Desfecho = 'success';
    let motivo: string | undefined;
    const falhar = (texto: string) => {
      status = 'failed';
      motivo = texto;
    };
    const chamar = (edge: string, corpo: Record<string, unknown>) =>
      fetchWithTimeout(`${supabaseUrl}/functions/v1/${edge}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: auth,
          apikey: requireEnv('SUPABASE_ANON_KEY'),
          'x-workspace-id': rule.workspace_id,
        },
        body: JSON.stringify(corpo),
        timeoutMs: 60_000,
      });
    const config = (rule.action_config ?? {}) as Record<string, unknown>;

    switch (rule.action_type) {
      case 'disc_analysis':
      case 'eq_analysis':
      case 'bias_analysis':
      case 'full_pipeline': {
        const texto = textoDoGatilho(body.payload);
        if (!texto) {
          status = 'skipped';
          motivo = 'Nada foi medido: a execução não trouxe texto para analisar';
          result = { measured: false };
          break;
        }
        const tipos: TipoDeAnalise[] =
          rule.action_type === 'full_pipeline'
            ? ['disc', 'eq', 'bias']
            : [rule.action_type.replace('_analysis', '') as TipoDeAnalise];
        const analise = await analisar(tipos, texto, (corpo) =>
          chamar('llm-gateway', { ...corpo, workspace_id: rule.workspace_id }),
        );
        if (analise.erro !== null) falhar(analise.erro);
        else
          result =
            tipos.length === 1
              ? { type: tipos[0], measured: true, method: 'llm', ...analise.notas[tipos[0]] }
              : { measured: true, method: 'llm', ...analise.notas };
        break;
      }
      case 'notify': {
        const canal = String(config.channel ?? 'in_app').replace('-', '_');
        const resp = await chamar('notification-sender', {
          channel: canal,
          // Aviso interno sem destinatário configurado vai para quem criou a regra.
          recipient: String(config.recipient ?? rule.created_by ?? rule.user_id ?? userData.user.id),
          subject: String(config.subject ?? rule.name ?? 'Automação').slice(0, 500),
          message: String(
            config.message ?? `A automação "${rule.name ?? 'sem nome'}" foi executada.`,
          ),
        });
        const corpo = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
        const enviado = resp.ok && corpo.success === true;
        result = {
          notified: enviado,
          channel: canal,
          notification_id: corpo.notification_id ?? null,
        };
        if (!enviado) falhar(`Aviso não enviado: ${corpo.error ?? `resposta ${resp.status}`}`);
        break;
      }
      case 'webhook': {
        const url = config.url;
        if (typeof url !== 'string' || !url) {
          falhar('A regra não tem endereço de webhook');
          break;
        }
        const erroDoDestino = webhookTargetError(url, supabaseUrl);
        if (erroDoDestino) {
          falhar(erroDoDestino.replace('target_id invalido: ', ''));
          result = { ok: false, error: motivo };
          break;
        }
        // Assinado com o segredo do workspace; sem ele sai sem assinatura, e o resultado diz.
        const entrega = await deliverWebhook({
          url,
          secret: await segredoDoWebhook(userClient, rule.workspace_id),
          event: 'automation.executed',
          payload: {
            event: 'automation.executed',
            timestamp: new Date().toISOString(),
            // Na raiz, como já ia antes do formato novo: é onde quem já recebe lê.
            rule_id: rule.id,
            payload: body.payload ?? {},
            data: { rule_id: rule.id, payload: body.payload ?? {} },
          },
          retries: 1,
        });
        if (!entrega.success) falhar(entrega.error ?? `O destino respondeu ${entrega.statusCode}`);
        result = {
          webhook_status: entrega.statusCode ?? null,
          ok: entrega.success,
          signed: entrega.signed,
          ...(entrega.aviso ? { aviso: entrega.aviso } : {}),
        };
        break;
      }
    }

    await registrar(status, result, motivo);
    await admin
      .from('automation_rules')
      .update({
        run_count: (rule.run_count ?? 0) + 1,
        last_run_at: new Date().toISOString(),
      })
      .eq('id', rule.id);

    return json(req, { status, result, ...(motivo ? { reason: motivo } : {}) });
  } catch (e) {
    console.error('automation-pipeline error:', e);
    const msg = e instanceof Error ? e.message : 'unknown error';
    await registrar?.('failed', null, msg);
    return json(req, { status: 'failed', error: 'A automação falhou' }, 500);
  }
}));

type Desfecho = 'success' | 'failed' | 'skipped';

function json(req: Request, data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
  });
}
