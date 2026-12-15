import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  handleCorsPreflight,
  getCorsHeaders,
  getRateLimitIdentifier,
  checkRateLimit,
  RATE_LIMITS,
  createRateLimitResponse,
  z,
} from '../_shared/mod.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { identifyCaller } from '../_shared/callerIdentity.ts';
import {
  isKnownEdgeFunction,
  loadKnownFunctions,
  webhookTargetError,
} from '../_shared/scheduleTarget.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

// Body vazio ou opcional — invocado por cron.
const BodySchema = z.object({}).passthrough().optional();

serve(
  handlerComTelemetria('cron-executor', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);
    const corsHeaders = getCorsHeaders(req);

    const identifier = getRateLimitIdentifier(req);
    const rateCheck = checkRateLimit(identifier, RATE_LIMITS.standard);
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

    try {
      if (req.method === 'POST') {
        const rawBody = await req.json().catch(() => ({}));
        const parsed = BodySchema.safeParse(rawBody);
        if (!parsed.success) {
          return new Response(
            JSON.stringify({
              error: 'Payload inválido',
              details: parsed.error.flatten().fieldErrors,
            }),
            {
              status: 400,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            },
          );
        }
      }
      const supabaseUrl = Deno.env.get('SUPABASE_URL');
      const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
      if (!supabaseUrl || !serviceRoleKey) {
        return new Response(
          JSON.stringify({ error: 'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY' }),
          {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          },
        );
      }
      const supabase = createClient(supabaseUrl, serviceRoleKey);

      // Etapa 008 do docs/qa/04-PLANO.md: o handler lia a service_role e executava
      // agendamento de QUALQUER cliente sem estabelecer quem chamou — qualquer
      // anonimo adiantava o lote de todos os workspaces. Dois chamadores legitimos:
      // o job `cron-executor-tick` (x-cron-secret conferido no banco) e um usuario
      // na tela, que so pode disparar os agendamentos do proprio workspace.
      const caller = await identifyCaller(req, supabase, {
        jobName: 'cron-executor-tick',
        requireWorkspace: true,
      });
      if (caller.kind === 'denied') return caller.error;

      const now = new Date().toISOString();

      // Find all due schedules
      let query = supabase
        .from('cron_schedules')
        .select('*')
        .eq('status', 'active')
        .lte('next_run_at', now);
      // O job varre todos os workspaces por desenho; o usuario, somente o seu.
      // `cron_schedules.workspace_id` so passou a ser preenchido agora
      // (`src/services/cronSchedulerService.ts`), entao as linhas antigas tem nulo:
      // filtrar so por workspace deixaria o botao "rodar agora" sem efeito nenhum
      // para todo agendamento ja existente. A autoria cobre essas, sem abrir o
      // agendamento de outro cliente.
      if (caller.kind === 'user') {
        query = query.or(
          `workspace_id.eq.${caller.workspaceId},and(workspace_id.is.null,created_by.eq.${caller.userId})`,
        );
      }
      const { data: dueSchedules, error: fetchError } = await query
        .order('next_run_at', { ascending: true })
        .limit(50);

      if (fetchError) throw fetchError;

      const schedules = dueSchedules ?? [];
      // Etapa 038 do docs/qa/04-PLANO.md: destino de requisicao vem de texto livre.
      let knownFunctions: Set<string> = new Set();
      if (schedules.some((sch) => sch.target_type === 'edge_function')) {
        knownFunctions = await loadKnownFunctions().catch(() => new Set<string>());
      }
      const baseUrlForCron = () =>
        Deno.env.get('SUPABASE_URL') ?? 'https://qdlnzopxrlsoljcrcmzv.supabase.co';

      const results: Array<{
        schedule_id: string;
        name: string;
        status: string;
        error?: string;
        duration_ms: number;
      }> = [];

      for (const schedule of schedules) {
        const startTime = Date.now();
        let execStatus = 'success';
        let execError: string | undefined;

        try {
          switch (schedule.target_type) {
            case 'edge_function': {
              const targetConfig = schedule.target_config as Record<string, unknown>;
              const baseUrl =
                Deno.env.get('SUPABASE_URL') ?? 'https://qdlnzopxrlsoljcrcmzv.supabase.co';
              // Etapa 038: `target_id` entra no caminho da URL ja com a service_role
              // no header, entao `../` desviaria a chamada para a API REST, sem RLS.
              if (!isKnownEdgeFunction(schedule.target_id, knownFunctions)) {
                execStatus = 'failed';
                execError = 'target_id invalido';
                break;
              }
              const fnUrl = `${baseUrl}/functions/v1/${schedule.target_id}`;
              const resp = await fetchWithTimeout(fnUrl, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${serviceRoleKey}`,
                },
                body: JSON.stringify(targetConfig),
              });
              if (!resp.ok) {
                execStatus = 'failed';
                execError = `Edge function returned ${resp.status}`;
              }
              break;
            }

            case 'webhook': {
              // Etapa 038: o destino deste ramo e qualquer URL (SSRF sem credencial).
              const webhookError = webhookTargetError(schedule.target_id, supabaseUrl);
              if (webhookError) {
                execStatus = 'failed';
                execError = webhookError;
                break;
              }
              const webhookUrl = schedule.target_id;
              const resp = await fetchWithTimeout(webhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  schedule_id: schedule.id,
                  schedule_name: schedule.name,
                  triggered_at: now,
                  config: schedule.target_config,
                }),
              });
              if (!resp.ok) {
                execStatus = 'failed';
                execError = `Webhook returned ${resp.status}`;
              }
              break;
            }

            // Antes estes dois casos apenas atribuiam 'success' sem executar
            // nada: o agendamento era marcado como bem-sucedido e o alvo nunca
            // rodava. Agora disparam a edge que executa de fato.
            case 'workflow': {
              const wfConfig = (schedule.target_config ?? {}) as Record<string, unknown>;
              const resp = await fetchWithTimeout(
                `${baseUrlForCron()}/functions/v1/agent-workflow-runner`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${serviceRoleKey}`,
                  },
                  body: JSON.stringify({
                    workflow_id: schedule.target_id,
                    input: wfConfig.input ?? wfConfig,
                  }),
                },
              );
              if (!resp.ok) {
                execStatus = 'failed';
                execError = `Workflow runner returned ${resp.status}`;
              }
              break;
            }

            case 'agent': {
              const agConfig = (schedule.target_config ?? {}) as Record<string, unknown>;
              const task = String(
                agConfig.task ?? agConfig.prompt ?? schedule.name ?? 'Tarefa agendada',
              );
              const resp = await fetchWithTimeout(
                `${baseUrlForCron()}/functions/v1/smolagent-runtime`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${serviceRoleKey}`,
                  },
                  body: JSON.stringify({ action: 'run', task, agent_id: schedule.target_id }),
                },
              );
              if (!resp.ok) {
                execStatus = 'failed';
                execError = `Agent runtime returned ${resp.status}`;
              }
              break;
            }

            default:
              execStatus = 'failed';
              execError = `Unknown target type: ${schedule.target_type}`;
          }
        } catch (e) {
          execStatus = 'failed';
          execError = e instanceof Error ? e.message : String(e);
        }

        const durationMs = Date.now() - startTime;

        await supabase.from('cron_schedule_executions').insert({
          schedule_id: schedule.id,
          status: execStatus,
          error: execError ?? null,
          duration_ms: durationMs,
          completed_at: new Date().toISOString(),
        });

        const newRunCount = (schedule.run_count ?? 0) + 1;
        const shouldComplete = schedule.max_runs !== null && newRunCount >= schedule.max_runs;

        const updatePayload: Record<string, unknown> = {
          run_count: newRunCount,
          last_run_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        if (shouldComplete) {
          updatePayload.status = 'completed';
          updatePayload.next_run_at = null;
        } else if (schedule.cron_expression) {
          updatePayload.next_run_at = computeNextCronUtc(schedule.cron_expression);
        } else if (schedule.interval_seconds) {
          const next = new Date();
          next.setSeconds(next.getSeconds() + schedule.interval_seconds);
          updatePayload.next_run_at = next.toISOString();
        }

        await supabase.from('cron_schedules').update(updatePayload).eq('id', schedule.id);

        results.push({
          schedule_id: schedule.id,
          name: schedule.name,
          status: execStatus,
          error: execError,
          duration_ms: durationMs,
        });
      }

      return new Response(JSON.stringify({ executed: results.length, results, checked_at: now }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } catch (error) {
      console.error('cron-executor error:', error);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }),
);

// UTC-correct cron next-run (mirrors cronSchedulerService.ts)
// Parses cron in UTC — use this for all schedule calculations.
function computeNextCronUtc(expr: string): string {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return new Date(Date.now() + 60000).toISOString();

  const parseField = (field: string, min: number, max: number): number[] => {
    const values: number[] = [];
    for (const p of field.split(',')) {
      if (p === '*') {
        for (let i = min; i <= max; i++) values.push(i);
      } else if (p.includes('/')) {
        const [r, s] = p.split('/');
        const step = parseInt(s);
        const start = r === '*' ? min : parseInt(r);
        for (let i = start; i <= max; i += step) values.push(i);
      } else if (p.includes('-')) {
        const [a, b] = p.split('-');
        for (let i = parseInt(a); i <= parseInt(b); i++) values.push(i);
      } else {
        values.push(parseInt(p));
      }
    }
    return [...new Set(values)].sort((a, b) => a - b);
  };

  const cron = {
    minute: parseField(parts[0], 0, 59),
    hour: parseField(parts[1], 0, 23),
    dom: parseField(parts[2], 1, 31),
    month: parseField(parts[3], 1, 12),
    dow: parseField(parts[4], 0, 6),
  };

  const start = new Date(Date.now() + 60000);
  start.setUTCSeconds(0, 0);

  for (let i = 0; i < 525960; i++) {
    // All fields use UTC getters — correct for Supabase Edge Functions (UTC environment)
    if (
      cron.month.includes(start.getUTCMonth() + 1) &&
      cron.dom.includes(start.getUTCDate()) &&
      cron.dow.includes(start.getUTCDay()) &&
      cron.hour.includes(start.getUTCHours()) &&
      cron.minute.includes(start.getUTCMinutes())
    ) {
      return start.toISOString();
    }
    start.setUTCMinutes(start.getUTCMinutes() + 1);
  }

  return new Date(Date.now() + 3600000).toISOString();
}
