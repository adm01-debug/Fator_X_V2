/**
 * slack-dlq-retry
 * Cron-invoked. Reprocessa itens pendentes de slack_dispatch_dlq com backoff.
 * Fase 7: erros permanentes são curto-circuitados (attempts=MAX_ATTEMPTS) para drenar rápido.
 */
import { createClient } from 'npm:@supabase/supabase-js@2.50.0';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
} from '../_shared/cors.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
} from '../_shared/mod.ts';
import { slackApiCall } from '../_shared/slack.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

const MAX_ATTEMPTS = 5;
const BATCH_SIZE = 20;

/**
 * Erros permanentes do Slack — não faz sentido retentar.
 * Fonte: https://api.slack.com/methods/chat.postMessage#errors
 */
const PERMANENT_ERRORS = new Set([
  'channel_not_found',
  'not_in_channel',
  'is_archived',
  'invalid_auth',
  'token_revoked',
  'token_expired',
  'account_inactive',
  'no_permission',
  'restricted_action',
  'msg_too_long',
  'no_text',
  'invalid_blocks',
  'invalid_blocks_format',
  'team_access_not_granted',
  'not_authed',
]);

/** Tempo em que o item reservado fica fora do alcance de outra execução. */
const RESERVA_MS = 5 * 60_000;

function isPermanent(errMsg: string): boolean {
  for (const code of PERMANENT_ERRORS) {
    if (errMsg.includes(code)) return true;
  }
  return false;
}

Deno.serve(handlerComTelemetria('slack-dlq-retry', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  const identifier = getRateLimitIdentifier(req);
  const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
  if (!rate.allowed) return createRateLimitResponse(rate, getCorsHeaders(req));
  if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405);

  const supabase = createClient(
    requireEnv('SUPABASE_URL'),
    requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  // Etapa 017: esta function reprocessa a fila de Slack com a service_role e nao
  // checava nada — qualquer requisicao da internet disparava o lote. Sao dois
  // chamadores legitimos:
  //   1. o job do pg_cron, que manda `x-cron-secret` (etapa 006). A edge nunca
  //      recebe o valor do token: pergunta ao banco se o que chegou confere, por
  //      `public.verify_cron_token` — o mesmo mecanismo que
  //      `crm-cadence-runner/index.ts:118-129` ja usa (internal.cron_tokens).
  //   2. o botao "reprocessar" de src/components/slack/SlackDlqPanel.tsx:45, que
  //      chama via supabase.functions.invoke e manda o JWT do usuario.
  // `verify_jwt` do gateway nao e tratado como defesa aqui: medido em 01/12, ele
  // nao barra requisicao sem cabecalho (docs/qa/06-REVALIDACAO.md §1.2).
  const cronSecret = req.headers.get('x-cron-secret');
  let authorized = false;
  // null = chamador e o job, que varre todos os workspaces por desenho.
  let callerWorkspaceIds: string[] | null = null;
  if (cronSecret) {
    const { data: secretOk } = await supabase.rpc('verify_cron_token', {
      _name: 'slack-dlq-retry',
      _token: cronSecret,
    });
    authorized = secretOk === true;
  }
  if (!authorized) {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return errorResponse(req, 'Unauthorized', 401);
    const userClient = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const {
      data: { user },
    } = await userClient.auth.getUser();
    if (!user) return errorResponse(req, 'Unauthorized', 401);
    // O lote global e do job. Um usuario no botao "reprocessar" so pode mexer
    // na fila dos workspaces dele: antes, qualquer usuario autenticado
    // reprocessava alerta de Slack de qualquer cliente.
    // Etapa 032 do docs/qa/04-PLANO.md: a edge passou a ser `verify_jwt = false`
    // no config.toml, porque o pg_net chama sem bearer e o gateway recusava antes
    // de chegar ao handler — a fila ficava sem quem a drenasse. Sem o JWT do
    // gateway, a unica barreira para o botao e esta consulta, entao ela so aceita
    // quem administra o workspace (o que o painel ja exigia na pratica).
    const { data: memberships } = await supabase
      .from('workspace_members')
      .select('workspace_id')
      .eq('user_id', user.id)
      .like('role', '%admin%');
    callerWorkspaceIds = (memberships ?? [])
      .map((m: { workspace_id: string | null }) => m.workspace_id)
      .filter((id: string | null): id is string => !!id);
    if (callerWorkspaceIds.length === 0) return jsonResponse(req, { processed: 0 });
  }

  let query = supabase
    .from('slack_dispatch_dlq')
    .select('id, workspace_id, alert_id, payload, attempts')
    .is('resolved_at', null)
    .lte('next_retry_at', new Date().toISOString())
    .lt('attempts', MAX_ATTEMPTS);
  if (callerWorkspaceIds) query = query.in('workspace_id', callerWorkspaceIds);
  const { data: pending, error } = await query
    .order('next_retry_at', { ascending: true })
    .limit(BATCH_SIZE);

  if (error) {
    console.error('slack-dlq-retry query failed', error);
    return errorResponse(req, 'Failed to load DLQ', 500);
  }
  if (!pending || pending.length === 0) return jsonResponse(req, { processed: 0 });

  let resolved = 0;
  let stillFailing = 0;
  let deadPermanent = 0;

  let skipped = 0;

  for (const item of pending) {
    // Reserva antes de enviar: o job e o botão podem ler o mesmo lote, e só um deles consegue
    // empurrar `next_retry_at`. Se a execução morrer no meio, o item volta sozinho depois.
    const { data: reservado, error: reservaErr } = await supabase
      .from('slack_dispatch_dlq')
      .update({ next_retry_at: new Date(Date.now() + RESERVA_MS).toISOString() })
      .eq('id', item.id)
      .is('resolved_at', null)
      .lte('next_retry_at', new Date().toISOString())
      .select('id');
    if (reservaErr) console.error('slack-dlq-retry reserva falhou', reservaErr.message);
    if (!reservado?.length) {
      skipped++;
      continue;
    }
    try {
      const resp = await slackApiCall('chat.postMessage', item.payload as Record<string, unknown>);
      if (resp.ok) {
        await supabase
          .from('slack_dispatch_dlq')
          .update({ resolved_at: new Date().toISOString() })
          .eq('id', item.id);
        resolved++;
      } else {
        throw new Error(resp.error ?? 'unknown');
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const permanent = isPermanent(errMsg);
      const attempts = permanent ? MAX_ATTEMPTS : (item.attempts ?? 1) + 1;
      const backoffMin = Math.min(60, 5 * Math.pow(2, attempts - 1));
      await supabase
        .from('slack_dispatch_dlq')
        .update({
          attempts,
          error: permanent ? `permanent:${errMsg}` : errMsg,
          next_retry_at: permanent
            ? new Date().toISOString()
            : new Date(Date.now() + backoffMin * 60_000).toISOString(),
        })
        .eq('id', item.id);
      if (permanent) deadPermanent++;
      else stillFailing++;
    }
  }

  return jsonResponse(req, {
    processed: pending.length - skipped,
    skipped,
    resolved,
    still_failing: stillFailing,
    dead_permanent: deadPermanent,
  });
}));
