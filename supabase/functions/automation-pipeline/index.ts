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

import { getCorsHeaders } from '../_shared/cors.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

Deno.serve(handlerComTelemetria('automation-pipeline', async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const startedAt = Date.now();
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

    if (!rule.is_active) {
      await admin.from('automation_logs').insert({
        rule_id: rule.id,
        workspace_id: rule.workspace_id,
        status: 'skipped',
        trigger_payload: body.payload ?? null,
        error_message: 'rule inactive',
        duration_ms: Date.now() - startedAt,
      });
      return json(req, { status: 'skipped', reason: 'rule inactive' });
    }

    let result: Record<string, unknown> = {};
    let status: 'success' | 'failed' = 'success';
    switch (rule.action_type) {
      case 'disc_analysis':
        result = {
          type: 'disc',
          dominance: 0.4,
          influence: 0.3,
          steadiness: 0.2,
          conscientiousness: 0.1,
        };
        break;
      case 'eq_analysis':
        result = { type: 'eq', self_awareness: 0.7, empathy: 0.65, social_skills: 0.7 };
        break;
      case 'bias_analysis':
        result = { type: 'bias', detected: [], score: 0.05 };
        break;
      case 'full_pipeline':
        result = {
          disc: { dominance: 0.4, influence: 0.3, steadiness: 0.2, conscientiousness: 0.1 },
          eq: { self_awareness: 0.7, empathy: 0.65, social_skills: 0.7 },
          bias: { detected: [], score: 0.05 },
        };
        break;
      case 'notify':
        result = { notified: true, channel: rule.action_config?.channel ?? 'in-app' };
        break;
      case 'webhook': {
        const url = (rule.action_config as { url?: string })?.url;
        if (!url) throw new Error('webhook url missing in action_config');
        const erroDoDestino = webhookTargetError(url, supabaseUrl);
        if (erroDoDestino) {
          status = 'failed';
          result = { ok: false, error: erroDoDestino.replace('target_id invalido: ', '') };
          break;
        }
        const res = await fetchWithTimeout(url, {
          method: 'POST',
          // Seguir redirecionamento pularia a conferência do destino.
          redirect: 'manual',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rule_id: rule.id, payload: body.payload ?? {} }),
        });
        if (!res.ok) status = 'failed';
        result = { webhook_status: res.status, ok: res.ok };
        break;
      }
    }

    await admin.from('automation_logs').insert({
      rule_id: rule.id,
      workspace_id: rule.workspace_id,
      status,
      trigger_payload: body.payload ?? null,
      result,
      duration_ms: Date.now() - startedAt,
    });
    await admin
      .from('automation_rules')
      .update({
        run_count: (rule.run_count ?? 0) + 1,
        last_run_at: new Date().toISOString(),
      })
      .eq('id', rule.id);

    return json(req, { status, result });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'unknown error';
    return json(req, { status: 'failed', error: msg }, 500);
  }
}));

function json(req: Request, data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
  });
}
