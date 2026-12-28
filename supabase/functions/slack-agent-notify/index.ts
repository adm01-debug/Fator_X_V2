/**
 * slack-agent-notify
 *
 * Fired at the end of agent/graph/eval executions (via pg_net.http_post from server
 * code or triggers) to notify Slack channels about agent runs.
 *
 * Payload:
 *   {
 *     agent_id: uuid,
 *     workspace_id: uuid,
 *     status: 'success' | 'failure',
 *     duration_ms?: number,
 *     cost_usd?: number,
 *     trace_id?: string,
 *     agent_name?: string,
 *     error?: string
 *   }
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
  parseBody,
} from '../_shared/mod.ts';
import { slackApiCall, buildAlertPayload } from '../_shared/slack.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { SlackAgentNotifyContracts } from '../_shared/contracts.ts';

const DEFAULT_TEMPLATE =
  '*{{agent_name}}* finalizou com status *{{status}}*.\n' +
  'Duração: {{duration_ms}} ms · Custo: US$ {{cost_usd}}\n' +
  '{{trace_url}}';

function renderTemplate(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g, (_, k) => vars[k] ?? '');
}

Deno.serve(
  handlerComTelemetria('slack-agent-notify', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);
    // O gatilho do banco chama em nome de toda a frota de agentes, então ele não pode
    // entrar no balde do IP de origem (o do Postgres); ele manda o seu próprio balde.
    const triggerBucket = req.headers.get('x-rate-limit-bucket');
    const identifier =
      triggerBucket === 'service' || triggerBucket === 'user'
        ? `trigger:${triggerBucket}`
        : getRateLimitIdentifier(req);
    const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
    if (!rate.allowed) return createRateLimitResponse(rate, getCorsHeaders(req));
    if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405);

    // Chamada de confiança vem do gatilho do banco (pg_net), com segredo compartilhado:
    // app.settings.slack_notify_secret aqui, x-slack-notify-secret no cabeçalho.
    const triggerSecret = Deno.env.get('SLACK_NOTIFY_SECRET');
    const isTriggerCall =
      !!triggerSecret && req.headers.get('x-slack-notify-secret') === triggerSecret;

    // Era `PayloadSchema.parse` em try/catch, devolvendo 400 com `err.flatten()`
    // e importando o zod por `npm:` na versão 3.23.8 — dentro da faixa do
    // GHSA-mrhx-c7xc-m3w5, que o guard check-edge-zod-pin.mjs não pegava porque só
    // olhava import por URL do esm.sh.
    // Agora usa o zod pinado do barril e o 422 canônico, com guard de tamanho de corpo.
    const { data: parsed, error: validationError } = await parseBody(
      req,
      SlackAgentNotifyContracts,
      { defaultVersion: 'v1' },
    );
    if (validationError) return validationError;
    const payload = parsed!;

    if (!requireEnv('SLACK_BOT_TOKEN')) {
      return errorResponse(req, 'SLACK_BOT_TOKEN não configurado', 503);
    }

    let scopedWorkspaceId: string | null = null;
    if (!isTriggerCall) {
      // Sem o segredo do gatilho, a chamada é de usuário: exige JWT e admin do workspace.
      const auth = req.headers.get('Authorization');
      if (!auth) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }
      const userClient = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
        global: { headers: { Authorization: auth } },
        auth: { persistSession: false },
      });
      const {
        data: { user },
      } = await userClient.auth.getUser();
      if (!user) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }
      const { data: admin, error: adminErr } = await userClient.rpc('is_workspace_admin', {
        _user_id: user.id,
      });
      if (adminErr || admin !== true) {
        return errorResponse(req, 'Forbidden: workspace admin required', 403);
      }
      scopedWorkspaceId = payload.workspace_id;
    }

    const supabase = createClient(
      requireEnv('SUPABASE_URL'),
      requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );

    const { data: rules, error: rulesErr } = await supabase
      .from('slack_agent_notifications')
      .select('id, channel_id, channel_name, notify_on, template, enabled')
      .eq('workspace_id', scopedWorkspaceId ?? payload.workspace_id)
      .eq('agent_id', payload.agent_id)
      .eq('enabled', true);

    if (rulesErr) {
      console.error('slack-agent-notify rules query failed', rulesErr);
      return errorResponse(req, 'Failed to load rules', 500);
    }

    if (!rules || rules.length === 0) {
      return jsonResponse(req, { skipped: true, reason: 'no_rules' });
    }

    const vars: Record<string, string> = {
      agent_name: payload.agent_name ?? payload.agent_id.slice(0, 8),
      status: payload.status,
      duration_ms: String(payload.duration_ms ?? 0),
      cost_usd: (payload.cost_usd ?? 0).toFixed(4),
      trace_url: payload.trace_id
        ? `https://nexus.promobrindes.com.br/traces/${payload.trace_id}`
        : '',
      error: payload.error ?? '',
    };

    const results: Array<{ channel: string; ok: boolean; error?: string }> = [];

    for (const rule of rules) {
      if (rule.notify_on !== 'both' && rule.notify_on !== payload.status) {
        continue;
      }
      const description = renderTemplate(rule.template || DEFAULT_TEMPLATE, vars);
      const severity: 'info' | 'error' = payload.status === 'success' ? 'info' : 'error';

      const msg = buildAlertPayload(rule.channel_id, {
        title: `Agente ${vars.agent_name} — ${payload.status.toUpperCase()}`,
        description,
        severity,
        category: 'Agentes',
        actionUrl: vars.trace_url || undefined,
        actionLabel: 'Ver trace',
      });

      try {
        const resp = await slackApiCall('chat.postMessage', msg);
        results.push({
          channel: rule.channel_id,
          ok: resp.ok,
          error: resp.ok ? undefined : resp.error,
        });
      } catch (err) {
        results.push({
          channel: rule.channel_id,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    await supabase.from('audit_events').insert({
      workspace_id: payload.workspace_id,
      event_type: 'slack_integration',
      action: 'agent_notified',
      resource_type: 'agent',
      resource_id: payload.agent_id,
      metadata: {
        status: payload.status,
        routes: results.length,
        successes: results.filter((r) => r.ok).length,
        failures: results.filter((r) => !r.ok).length,
      },
    });

    return jsonResponse(req, { notified: results.length, results });
  }),
);
