// deno-lint-ignore-file no-explicit-any
/**
 * slack-alert-dispatcher
 *
 * Consumes newly created rows in `security_alerts` and forwards them to Slack
 * according to configured `slack_channel_routes`.
 *
 * Invocation modes (as duas exigem credencial; antes nao exigiam nenhuma):
 *  A) Trigger via pg_net.http_post from an AFTER INSERT trigger on security_alerts.
 *     Payload: { record: { id, workspace_id, category, severity, title, metadata } }
 *     `workspace_id` vem NULL no alerta de infraestrutura e `title` vem de
 *     `security_alerts.message` (a tabela nao tem `title` nem `description`).
 *     Autenticacao: cabecalho `x-slack-dispatch-secret` igual ao segredo SLACK_DISPATCH_SECRET.
 *     Mesmo padrao de `slack-agent-notify` (SLACK_NOTIFY_SECRET / x-slack-notify-secret).
 *  B) Manual test from UI: { alert: { workspace_id, category, severity, title, description, action_url? } }
 *     Autenticacao: JWT de usuario + filiacao no workspace do proprio alerta.
 *
 * Por que isso importa: sem credencial, qualquer pessoa postava no Slack do cliente com
 * `title`, `description` e `action_url` escolhidos por ela, com a aparencia de alerta do
 * produto -- canal de phishing para dentro do Slack do inquilino (achado TEN-04).
 *
 * Requires SLACK_BOT_TOKEN (secret).
 */

import { createClient } from 'npm:@supabase/supabase-js@2.50.0';
import { z } from 'npm:zod@3.23.8';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
} from '../_shared/cors.ts';
import {
  checkRateLimit,
  constantTimeEqual,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
} from '../_shared/mod.ts';
import { slackApiCall, buildAlertPayload } from '../_shared/slack.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

// Severidade do alerta segue o CHECK real de `security_alerts`
// (info, low, warning, medium, high, critical); `error` so aparece em
// `slack_channel_routes.min_severity`. Ambas as escalas rankeiam aqui.
const SEVERITY_RANK = {
  info: 0,
  low: 1,
  warning: 2,
  medium: 2,
  error: 3,
  high: 3,
  critical: 4,
} as const;
type Severity = keyof typeof SEVERITY_RANK;

// O bloco do Slack so tem icone/cor para 4 niveis.
const SLACK_SEVERITY: Record<Severity, 'info' | 'warning' | 'error' | 'critical'> = {
  info: 'info',
  low: 'info',
  warning: 'warning',
  medium: 'warning',
  error: 'error',
  high: 'error',
  critical: 'critical',
};

const AlertSchema = z.object({
  id: z.string().uuid().optional(),
  workspace_id: z.string().uuid().nullable(),
  category: z.string().min(1).max(128),
  severity: z.enum(['info', 'low', 'warning', 'medium', 'high', 'error', 'critical']),
  title: z.string().min(1).max(300),
  description: z.string().max(3000).optional(),
  action_url: z.string().url().optional(),
  metadata: z.record(z.unknown()).optional(),
});

const BodySchema = z
  .object({
    record: AlertSchema.optional(),
    alert: AlertSchema.optional(),
    test: z.boolean().optional(),
  })
  .refine((v) => v.record || v.alert, { message: 'record or alert is required' });

Deno.serve(
  handlerComTelemetria('slack-alert-dispatcher', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);
    const identifier = getRateLimitIdentifier(req);
    const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
    if (!rate.allowed) return createRateLimitResponse(rate, getCorsHeaders(req));
    if (req.method !== 'POST') return errorResponse(req, 'Method not allowed', 405);

    let parsed;
    try {
      parsed = BodySchema.parse(await req.json());
    } catch (err) {
      return errorResponse(req, 'Invalid payload', 400, {
        details: err instanceof z.ZodError ? err.flatten() : String(err),
      });
    }

    const alert = (parsed.record ?? parsed.alert)!;

    // Porta A -- chamada de maquina (gatilho do banco via pg_net), com segredo compartilhado.
    // Sem o segredo configurado a porta fica fechada: ausencia de env nao vira passe livre.
    const triggerSecret = Deno.env.get('SLACK_DISPATCH_SECRET');
    const sentSecret = req.headers.get('x-slack-dispatch-secret');
    const isTriggerCall =
      !!triggerSecret && !!sentSecret && constantTimeEqual(sentSecret, triggerSecret);

    // Porta B -- chamada de usuario: exige JWT valido E filiacao no workspace DO ALERTA.
    // Nao use `is_workspace_admin(_user_id)` aqui: a variante de 1 argumento nao recebe
    // workspace, entao admin de um inquilino passaria o guard e o `workspace_id` do corpo
    // mandaria a mensagem para o Slack de outro (achado TEN-05). A consulta abaixo roda com
    // o JWT do usuario, sob a RLS de `workspace_members` (policy `members_select`): se ele
    // nao enxerga a filiacao, nao e membro.
    if (!isTriggerCall) {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) return errorResponse(req, 'Unauthorized', 401);

      // Alerta sem workspace so pode vir do gatilho do banco: por JWT nao ha
      // filiacao a verificar, entao nao ha como autorizar.
      if (!alert.workspace_id) {
        return errorResponse(req, 'Forbidden: alert without workspace', 403);
      }

      const userClient = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
        global: { headers: { Authorization: authHeader } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const {
        data: { user },
      } = await userClient.auth.getUser();
      if (!user) return errorResponse(req, 'Unauthorized', 401);

      const { data: membership, error: membershipErr } = await userClient
        .from('workspace_members')
        .select('workspace_id')
        .eq('user_id', user.id)
        .eq('workspace_id', alert.workspace_id)
        .maybeSingle();

      if (membershipErr) {
        console.error('[slack-alert-dispatcher] membership check failed', membershipErr);
        return errorResponse(req, 'Failed to verify workspace membership', 500);
      }
      if (!membership) {
        return errorResponse(req, 'Forbidden: not a member of this workspace', 403);
      }
    }

    const supabaseUrl = requireEnv('SUPABASE_URL');
    const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Fetch active routes for this workspace matching the category (or 'custom' fallback)
    // Sem workspace (alerta de infraestrutura) a rota valida e a global.
    const routesQuery = supabase
      .from('slack_channel_routes')
      .select('id, channel_id, channel_name, min_severity, mention_users, category')
      .eq('enabled', true)
      .in('category', [alert.category, 'custom']);

    const { data: routes, error: routesErr } = await (alert.workspace_id
      ? routesQuery.eq('workspace_id', alert.workspace_id)
      : routesQuery.is('workspace_id', null));

    if (routesErr) {
      console.error('[slack-alert-dispatcher] routes query failed', routesErr);
      return errorResponse(req, 'Failed to load routes', 500);
    }

    if (!routes || routes.length === 0) {
      return jsonResponse(req, { skipped: true, reason: 'no_matching_routes' });
    }

    const alertRank = SEVERITY_RANK[alert.severity];
    const results: Array<{ channel: string; ok: boolean; error?: string }> = [];

    for (const route of routes) {
      const routeMin = SEVERITY_RANK[(route.min_severity as Severity) ?? 'warning'];
      if (alertRank < routeMin) {
        results.push({ channel: route.channel_id, ok: false, error: 'below_min_severity' });
        continue;
      }

      const payload = buildAlertPayload(route.channel_id, {
        title: alert.title,
        description: alert.description,
        severity: SLACK_SEVERITY[alert.severity],
        category: alert.category,
        actionUrl: alert.action_url,
        mentionUsers: (route.mention_users as string[] | null) ?? [],
        fields: alert.metadata
          ? Object.entries(alert.metadata)
              .slice(0, 6)
              .map(([k, v]) => ({ label: k, value: String(v).slice(0, 500) }))
          : undefined,
      });

      try {
        const resp = await slackApiCall('chat.postMessage', payload);
        results.push({
          channel: route.channel_id,
          ok: resp.ok,
          error: resp.ok ? undefined : resp.error,
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        results.push({ channel: route.channel_id, ok: false, error: errMsg });
        // Enfileirar na DLQ para reprocesso automático
        await supabase
          .from('slack_dispatch_dlq')
          .insert({
            workspace_id: alert.workspace_id,
            alert_id: alert.id ?? null,
            payload,
            error: errMsg,
          })
          .then(({ error }) => {
            if (error) console.warn('[slack-alert-dispatcher] dlq insert failed', error.message);
          });
      }
    }

    // Audit
    await supabase
      .from('audit_events')
      .insert({
        workspace_id: alert.workspace_id,
        event_type: 'slack_integration',
        action: 'alert_dispatched',
        resource_type: 'security_alert',
        resource_id: alert.id ?? null,
        metadata: {
          severity: alert.severity,
          routes: results.length,
          successes: results.filter((r) => r.ok).length,
          failures: results.filter((r) => !r.ok).length,
        },
      })
      .then(({ error }) => {
        if (error) console.warn('[slack-alert-dispatcher] audit insert failed', error.message);
      });

    return jsonResponse(req, { dispatched: results.length, results });
  }),
);
