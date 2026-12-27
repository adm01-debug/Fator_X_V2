import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  handleCorsPreflight,
  getCorsHeaders,
  getRateLimitIdentifier,
  checkRateLimit,
  createRateLimitResponse,
  RATE_LIMITS,
  authenticateRequest,
  parseBody,
} from '../_shared/mod.ts';
import { getBreaker } from '../_shared/circuitBreaker.ts';
import { withRetry, fetchWithTimeout } from '../_shared/retry.ts';
import { claimIdempotencyKey, saveWebhookIdempotency } from '../_shared/idempotency.ts';
import { OpenclawProxyContracts } from '../_shared/contracts.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { constantTimeEqual } from '../_shared/security.ts';

// Ações mutativas que exigem idempotência
const MUTATING_ACTIONS = new Set([
  'whatsapp.send',
  'agent.publish',
  'agent.create',
  'agent.update',
  'agent.delete',
  'skill.deploy',
  'whatsapp.pair',
]);

/** O que a resposta automática do WhatsApp (`whatsapp-router`, `whatsapp-webhook`) precisa fazer. */
const ACOES_INTERNAS = new Set(['chat', 'whatsapp.send']);

/**
 * GUARD: chamada de outra edge, sem usuário. Exige a `service_role` E o workspace no cabeçalho, que
 * a edge chamadora leu do banco. O `cron-executor` repassa a `service_role` com corpo escrito pelo
 * usuário, mas não manda este cabeçalho — por isso só a chave não basta.
 */
function workspaceDaChamadaInterna(req: Request): string | null {
  const chave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!chave || !bearer || !constantTimeEqual(bearer, chave)) return null;
  const workspace = req.headers.get('x-workspace-id') ?? '';
  return /^[0-9a-f-]{36}$/i.test(workspace) ? workspace : null;
}

// Emissão de eventos (best-effort, service-role)
function makeAdmin() {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}
async function emitEvent(
  kind: string,
  level: 'info' | 'warn' | 'error',
  payload: Record<string, unknown>,
  workspaceId?: string | null,
) {
  try {
    const supabase = makeAdmin();
    if (!supabase) return;
    await supabase
      .from('openclaw_events')
      .insert({ workspace_id: workspaceId ?? null, kind, level, source: 'proxy', payload });
  } catch {
    /* ignore */
  }
}

serve(handlerComTelemetria('openclaw-proxy', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  const corsHeaders = getCorsHeaders(req);

  const workspaceInterno = workspaceDaChamadaInterna(req);
  const identifier = workspaceInterno
    ? `interno:${workspaceInterno}`
    : getRateLimitIdentifier(req);
  const rateCheck = checkRateLimit(identifier, RATE_LIMITS.standard);
  if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, corsHeaders);

  // Etapa 010 do docs/qa/04-PLANO.md: o proxy tirou a credencial do OpenClaw do
  // navegador (certo) e nao pos autorizacao no servidor (errado) — o mapa de acoes
  // inclui whatsapp.send, agent.create/update/delete e skill.deploy, entao um
  // anonimo mandava WhatsApp e apagava agentes usando a conta paga do dono.
  // Chamadores: a UI (`src/services/openclawDeployService.ts:90`) e as duas edges de resposta
  // automatica do WhatsApp, que nao tem usuario e entram por `workspaceDaChamadaInterna`.
  const auth = workspaceInterno
    ? { error: null, workspaceId: workspaceInterno }
    : await authenticateRequest(req, { requireWorkspace: true });
  if (auth.error) return auth.error;
  // O balde do circuit breaker e o workspace_id dos eventos vem DAQUI, nunca do
  // corpo nem do header: quem escolhia o proprio balde escapava do breaker do
  // vizinho e gravava evento no nome de outro cliente.
  const callerWorkspaceId = auth.workspaceId ?? 'global';
  /** Devolve a chave reservada quando a ação não aconteceu, para a nova tentativa poder rodar. */
  let soltarReserva = async () => {};

  try {
    const rawUrl = (Deno.env.get('OPENCLAW_URL') ?? '').trim();
    const openclawToken = (Deno.env.get('OPENCLAW_API_TOKEN') ?? '').trim();

    const urlValid = /^https?:\/\/[^\s]+$/i.test(rawUrl);
    if (!rawUrl || !urlValid) {
      return new Response(
        JSON.stringify({
          error: 'invalid_openclaw_url',
          message: !rawUrl
            ? 'Secret OPENCLAW_URL não configurada.'
            : `OPENCLAW_URL inválida ("${rawUrl}"): deve começar com http:// ou https://.`,
          hint: 'Atualize a secret OPENCLAW_URL em Backend → Secrets.',
        }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }
    if (!openclawToken) {
      return new Response(
        JSON.stringify({
          error: 'missing_openclaw_token',
          message: 'Secret OPENCLAW_API_TOKEN não configurada.',
        }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const openclawUrl = rawUrl.replace(/\/+$/, '');
    // Era `req.json()` + cast manual, sem schema: `action` entrava em
    // `endpoints[action]` e `payload.agent_id`/`payload.instance_name` iam
    // interpolados no caminho da chamada ao upstream (:168, :169, :176).
    const { data: corpo, error: validationError } = await parseBody(req, OpenclawProxyContracts, {
      defaultVersion: 'v1',
    });
    if (validationError) return validationError;
    const { action, payload } = corpo as {
      action: string;
      payload?: Record<string, unknown>;
    };

    if (!action) {
      return new Response(JSON.stringify({ error: 'Missing action parameter' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (workspaceInterno && !ACOES_INTERNAS.has(action)) {
      return new Response(JSON.stringify({ error: 'action_not_allowed', action }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Workspace scoping para circuit breaker (isolamento multi-tenant):
    // resolvido no servidor pelo authenticateRequest, acima.
    const workspaceId = callerWorkspaceId;
    const breaker = getBreaker(`openclaw:${workspaceId}`, {
      failureThreshold: 5,
      openMs: 60_000,
      halfOpenMax: 2,
    });

    // Drena transição pré-request (ex: open→half-open ao expirar cooldown)
    {
      const t = breaker._drainTransition();
      if (t)
        await emitEvent(
          `breaker_${t.replace('-', '_')}`,
          t === 'open' ? 'error' : 'info',
          { action, workspace_id: workspaceId, transition: t },
          workspaceId,
        );
    }

    if (!breaker.canRequest()) {
      await emitEvent(
        'breaker_reject',
        'warn',
        { action, workspace_id: workspaceId },
        workspaceId,
      );
      return new Response(
        JSON.stringify({
          error: 'circuit_open',
          message: 'OpenClaw upstream em cooldown (circuit breaker por workspace).',
          workspace_id: workspaceId,
        }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    // Idempotência para ações mutativas
    const idempotencyKey =
      req.headers.get('idempotency-key') ?? req.headers.get('x-idempotency-key') ?? '';
    const admin = makeAdmin();
    // A chave é reservada antes de chamar: só consultar deixava duas entregas simultâneas do mesmo
    // evento passarem juntas, e o contato recebia a mensagem duas vezes.
    const reserva =
      MUTATING_ACTIONS.has(action) && idempotencyKey && admin
        ? `openclaw:${workspaceId}:${action}:${idempotencyKey}`
        : null;
    if (reserva && admin && !(await claimIdempotencyKey(admin, reserva))) {
      const { data: anterior } = await admin
        .from('idempotency_keys')
        .select('status_code, response_body')
        .eq('key', reserva)
        .maybeSingle();
      // `status_code` 0 é a reserva de quem chegou primeiro e ainda não respondeu.
      const pronto = !!anterior?.status_code;
      return new Response(
        JSON.stringify(pronto ? anterior.response_body : { error: 'action_in_progress', action }),
        {
          status: pronto ? anterior.status_code : 409,
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
            'X-Idempotency-Cache': 'hit',
          },
        },
      );
    }
    if (reserva && admin) {
      soltarReserva = async () => {
        const { error } = await admin.from('idempotency_keys').delete().eq('key', reserva);
        if (error) console.error('openclaw-proxy: reserva não devolvida:', error.message);
      };
    }

    const endpoints: Record<string, { method: string; path: string }> = {
      health: { method: 'GET', path: '/api/health' },
      chat: { method: 'POST', path: '/api/v1/chat' },
      agents: { method: 'GET', path: '/api/v1/agents' },
      'agent.create': { method: 'POST', path: '/api/v1/agents' },
      'agent.update': { method: 'PUT', path: `/api/v1/agents/${payload?.agent_id ?? ''}` },
      'agent.delete': { method: 'DELETE', path: `/api/v1/agents/${payload?.agent_id ?? ''}` },
      'agent.publish': { method: 'POST', path: '/api/v1/agents/publish' },
      skills: { method: 'GET', path: '/api/v1/skills' },
      'skill.deploy': { method: 'POST', path: '/api/v1/skills' },
      'whatsapp.pair': { method: 'POST', path: '/api/v1/whatsapp/pair' },
      'whatsapp.status': {
        method: 'GET',
        path: `/api/v1/whatsapp/status/${payload?.instance_name ?? ''}`,
      },
      'whatsapp.send': { method: 'POST', path: '/api/v1/whatsapp/send' },
    };

    const endpoint = endpoints[action];
    if (!endpoint) {
      await soltarReserva();
      return new Response(
        JSON.stringify({ error: `Unknown action: ${action}`, available: Object.keys(endpoints) }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const requestHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openclawToken}`,
    };
    if (idempotencyKey && MUTATING_ACTIONS.has(action)) {
      requestHeaders['Idempotency-Key'] = idempotencyKey;
    }

    // Retry apenas para GETs (safe) e ações não-mutativas; mutativas com idempotency-key também podem retry
    const canRetry =
      endpoint.method === 'GET' || (MUTATING_ACTIONS.has(action) && !!idempotencyKey);
    const attempts = canRetry ? 3 : 1;

    const response = await withRetry(
      () =>
        fetchWithTimeout(`${openclawUrl}${endpoint.path}`, {
          method: endpoint.method,
          headers: requestHeaders,
          body:
            ['POST', 'PUT', 'PATCH'].includes(endpoint.method) && payload
              ? JSON.stringify(payload)
              : undefined,
          timeoutMs: 30_000,
        }),
      {
        attempts,
        baseMs: 400,
        capMs: 4_000,
        onRetry: (info) =>
          emitEvent(
            'upstream_retry',
            'warn',
            { action, attempt: info.attempt, delay_ms: info.delayMs, status: info.res?.status },
            workspaceId,
          ),
      },
    );

    const data = await response
      .json()
      .catch(async () => ({ raw: await response.text().catch(() => '') }));

    if (response.ok) {
      breaker.recordSuccess();
      const t = breaker._drainTransition();
      if (t === 'closed')
        await emitEvent(
          'breaker_closed',
          'info',
          { action, workspace_id: workspaceId },
          workspaceId,
        );
    } else if (response.status >= 500) {
      breaker.recordFailure(`upstream_${response.status}`);
      const t = breaker._drainTransition();
      if (t === 'open')
        await emitEvent(
          'breaker_open',
          'error',
          { action, status: response.status, workspace_id: workspaceId },
          workspaceId,
        );
      else
        await emitEvent(
          'upstream_error',
          'warn',
          { action, status: response.status, workspace_id: workspaceId },
          workspaceId,
        );
    }

    const responseBody = { success: response.ok, status: response.status, action, data };

    // Salva idempotência (only 2xx para evitar cache de falhas transitórias)
    if (reserva && response.ok) {
      await saveWebhookIdempotency(reserva, response.status, responseBody, admin);
    } else await soltarReserva();

    return new Response(JSON.stringify(responseBody), {
      status: response.ok ? 200 : response.status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    await soltarReserva();
    // `AbortSignal.timeout`, que o `fetchWithTimeout` usa, lança TimeoutError, não AbortError.
    const isTimeout =
      error instanceof DOMException &&
      (error.name === 'AbortError' || error.name === 'TimeoutError');
    const workspaceId = callerWorkspaceId;
    const breaker = getBreaker(`openclaw:${workspaceId}`);
    breaker.recordFailure(error);
    const t = breaker._drainTransition();
    if (t === 'open')
      await emitEvent(
        'breaker_open',
        'error',
        { reason: isTimeout ? 'timeout' : 'exception', workspace_id: workspaceId },
        workspaceId,
      );
    else
      await emitEvent(
        isTimeout ? 'upstream_timeout' : 'upstream_exception',
        'error',
        {
          message: error instanceof Error ? error.message : 'Proxy error',
          workspace_id: workspaceId,
        },
        workspaceId,
      );
    return new Response(
      JSON.stringify({
        error: isTimeout
          ? 'OpenClaw request timed out (30s)'
          : error instanceof Error
            ? error.message
            : 'Proxy error',
      }),
      {
        status: isTimeout ? 504 : 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    );
  }
}));
