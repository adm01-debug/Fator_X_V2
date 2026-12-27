import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  handleCorsPreflight,
  getCorsHeaders,
  getRateLimitIdentifier,
  checkRateLimit,
  RATE_LIMITS,
  createRateLimitResponse,
  parseBody,
} from '../_shared/mod.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { identifyCaller } from '../_shared/callerIdentity.ts';
import { isKnownEdgeFunction, webhookTargetError } from '../_shared/scheduleTarget.ts';
import { deliverWebhook, segredoDoWebhook } from '../_shared/webhookSender.ts';
import { perguntarAoAgente } from '../agent-invoke/servico.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { CronExecutorContracts } from '../_shared/contracts.ts';

/**
 * Edge functions que um agendamento pode disparar.
 *
 * GUARD: lista fechada. O agendamento é escrito pelo usuário e a chamada sai com a service_role,
 * que ignora a RLS. Só entra aqui edge que trata o `workspace_id` do corpo como único escopo
 * quando quem chama é a service_role; quem o escreve é este executor, a partir do agendamento.
 */
const EDGES_AGENDAVEIS: ReadonlySet<string> = new Set(['crm-cadence-runner']);

/** Quanto a reivindicação segura o agendamento; passa do tempo máximo de uma execução. */
const RESERVA_MS = 10 * 60_000;

serve(
  handlerComTelemetria('cron-executor', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);
    const corsHeaders = getCorsHeaders(req);

    try {
      if (req.method === 'POST') {
        // Antes: `z.object({}).passthrough().optional()` com `.catch(() => ({}))`
        // — não validava campo nenhum e devolvia 400 com `fieldErrors`. Agora é o
        // contrato versionado + 422 canônico do helper compartilhado.
        // `allowEmptyBody`: o cron invoca sem corpo, e antes `req.json().catch(() => ({}))`
        // transformava isso em `{}`. Sem a opção, corpo vazio estoura no JSON.parse e vira
        // 400 — regressão medida, não desenho.
        const { error: validationError } = await parseBody(req, CronExecutorContracts, {
          defaultVersion: 'v1',
          allowEmptyBody: true,
        });
        if (validationError) return validationError;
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
      // Por usuário, depois de identificar; o job agendado tem o próprio segredo como freio.
      if (caller.kind === 'user') {
        const rateCheck = checkRateLimit(
          getRateLimitIdentifier(req, caller.userId),
          RATE_LIMITS.standard,
        );
        if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, corsHeaders);
      }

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
      const knownFunctions = EDGES_AGENDAVEIS;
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
        let execResult: Record<string, unknown> | null = null;

        // Reivindica antes de disparar: o tique do minuto seguinte e o botão da tela liam o mesmo
        // agendamento vencido e o alvo rodava duas vezes. Só leva quem ainda vê a data que leu.
        const { data: reservado, error: reservaErr } = await supabase
          .from('cron_schedules')
          .update({ next_run_at: new Date(startTime + RESERVA_MS).toISOString() })
          .eq('id', schedule.id)
          .eq('status', 'active')
          .eq('next_run_at', schedule.next_run_at)
          .select('id');
        if (reservaErr) {
          console.error('cron-executor: reserva falhou:', schedule.id, reservaErr.message);
          continue;
        }
        if (!reservado?.length) continue;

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
              if (!schedule.workspace_id) {
                execStatus = 'failed';
                execError = 'Agendamento sem workspace';
                break;
              }
              const fnUrl = `${baseUrl}/functions/v1/${schedule.target_id}`;
              const resp = await fetchWithTimeout(fnUrl, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${serviceRoleKey}`,
                },
                // O workspace é o do agendamento, por cima do que o usuário escreveu.
                body: JSON.stringify({ ...targetConfig, workspace_id: schedule.workspace_id }),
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
              // Assinado com o segredo do workspace; sem ele sai sem assinatura, e o histórico diz.
              const entrega = await deliverWebhook({
                url: schedule.target_id,
                secret: await segredoDoWebhook(supabase, schedule.workspace_id),
                event: 'schedule.triggered',
                payload: {
                  event: 'schedule.triggered',
                  timestamp: now,
                  // Na raiz, como já ia antes do formato novo: é onde quem já recebe lê.
                  schedule_id: schedule.id,
                  schedule_name: schedule.name,
                  triggered_at: now,
                  config: schedule.target_config,
                  data: {
                    schedule_id: schedule.id,
                    schedule_name: schedule.name,
                    config: schedule.target_config,
                  },
                },
                retries: 1,
              });
              execResult = {
                webhook_status: entrega.statusCode ?? null,
                signed: entrega.signed,
                ...(entrega.aviso ? { aviso: entrega.aviso } : {}),
              };
              if (!entrega.success) {
                execStatus = 'failed';
                execError = entrega.error ?? `Webhook returned ${entrega.statusCode}`;
              }
              break;
            }

            // Antes estes dois casos apenas atribuiam 'success' sem executar
            // nada: o agendamento era marcado como bem-sucedido e o alvo nunca
            // rodava. Agora disparam a edge que executa de fato.
            case 'workflow': {
              const wfConfig = (schedule.target_config ?? {}) as Record<string, unknown>;
              if (!schedule.workspace_id) {
                execStatus = 'failed';
                execError = 'Agendamento sem workspace';
                break;
              }
              const resp = await fetchWithTimeout(
                `${baseUrlForCron()}/functions/v1/agent-workflow-runner`,
                {
                  // O runner executa todos os nós antes de responder.
                  timeoutMs: 120_000,
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${serviceRoleKey}`,
                  },
                  body: JSON.stringify({
                    workflow_id: schedule.target_id,
                    // O runner só aceita workflow do mesmo workspace do agendamento.
                    workspace_id: schedule.workspace_id,
                    input: wfConfig.input ?? wfConfig,
                  }),
                },
              );
              if (!resp.ok) {
                execStatus = 'failed';
                // Workflow criado na tela Workflows vive em `workflows` e roda no
                // workflow-engine-v2, que exige sessão de usuário: não há como agendá-lo aqui.
                execError =
                  resp.status === 404
                    ? 'Workflow de agente não encontrado neste workspace'
                    : `Workflow runner returned ${resp.status}`;
              }
              break;
            }

            case 'agent': {
              const agConfig = (schedule.target_config ?? {}) as Record<string, unknown>;
              const task = String(
                agConfig.task ?? agConfig.prompt ?? schedule.name ?? 'Tarefa agendada',
              );
              if (!schedule.workspace_id) {
                execStatus = 'failed';
                execError = 'Agendamento sem workspace';
                break;
              }
              // Roda em nome de quem agendou: se a pessoa saiu do workspace, o gateway recusa.
              // O runtime de ferramentas exige sessão de usuário, então aqui o agente responde em
              // texto, e a resposta fica no histórico da execução.
              const lido = await perguntarAoAgente(supabase, {
                agentId: schedule.target_id,
                workspaceId: schedule.workspace_id,
                caller: 'cron-executor',
                onBehalfOf: schedule.created_by ?? schedule.user_id,
                mensagem: task,
              });
              if (lido.ok) execResult = { answer: lido.resposta };
              else {
                execStatus = 'failed';
                execError = lido.erro;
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

        // Sem `workspace_id` a policy de leitura esconde a execução de todo mundo.
        const { error: histErr } = await supabase.from('cron_schedule_executions').insert({
          schedule_id: schedule.id,
          workspace_id: schedule.workspace_id,
          status: execStatus,
          error: execError ?? null,
          result: execResult,
          started_at: new Date(startTime).toISOString(),
          duration_ms: durationMs,
          completed_at: new Date().toISOString(),
        });
        if (histErr) console.error('cron-executor: histórico não gravado:', histErr.message);

        const newRunCount = (schedule.run_count ?? 0) + 1;

        const updatePayload: Record<string, unknown> = {
          run_count: newRunCount,
          last_run_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        const cronDaLinha = expressaoCron(schedule);
        // Sem expressão nem intervalo não há próxima vez (`once`): encerra, em vez de redisparar.
        const semProxima = !cronDaLinha && !schedule.interval_seconds;
        const shouldComplete =
          semProxima || (schedule.max_runs !== null && newRunCount >= schedule.max_runs);
        if (shouldComplete) {
          updatePayload.status = 'completed';
          updatePayload.next_run_at = null;
        } else if (cronDaLinha) {
          updatePayload.next_run_at = computeNextCronUtc(
            cronDaLinha,
            schedule.timezone ?? 'America/Sao_Paulo',
          );
        } else if (schedule.interval_seconds) {
          const next = new Date();
          next.setSeconds(next.getSeconds() + schedule.interval_seconds);
          updatePayload.next_run_at = next.toISOString();
        }

        const { error: proximaErr } = await supabase
          .from('cron_schedules')
          .update(updatePayload)
          .eq('id', schedule.id);
        if (proximaErr) {
          console.error('cron-executor: próxima execução não gravada:', proximaErr.message);
        }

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

// `daily`/`weekly`/`monthly` nascem com `cron_expression` nula (createSchedule so
// grava a expressao no tipo `cron`): sem este mapa o reagendamento caia fora dos
// dois ramos, `next_run_at` ficava no passado e o agendamento redisparava a cada tique.
const CRON_POR_FREQUENCIA: Record<string, string> = {
  daily: '0 0 * * *',
  weekly: '0 0 * * 1',
  monthly: '0 0 1 * *',
};

function expressaoCron(schedule: { cron_expression?: string | null; frequency?: string | null }) {
  return schedule.cron_expression ?? CRON_POR_FREQUENCIA[schedule.frequency ?? ''] ?? null;
}

// Offset em ms a somar a um instante UTC para chegar ao relogio local do fuso.
// Mesma convencao de sinal de src/services/cronSchedulerService.ts: America/Sao_Paulo
// (UTC-3) devolve +3h, e o relogio local de um instante UTC e `utc - offset`.
function tzOffsetMs(tz: string, instant: Date): number {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const p = Object.fromEntries(fmt.formatToParts(instant).map((x) => [x.type, x.value]));
    const localAsUtc = Date.UTC(
      parseInt(p.year),
      parseInt(p.month) - 1,
      parseInt(p.day),
      parseInt(p.hour),
      parseInt(p.minute),
      parseInt(p.second),
    );
    return instant.getTime() - localAsUtc;
  } catch {
    return 0;
  }
}

// Proxima execucao em UTC, com os campos do cron lidos no fuso do agendamento
// (espelha getNextCronRun de cronSchedulerService.ts). Parseando em UTC, quem
// reagendava aqui desfazia o fuso a cada execucao.
function computeNextCronUtc(expr: string, timezone?: string): string {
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
  const offsetMs = timezone ? tzOffsetMs(timezone, start) : 0;

  for (let i = 0; i < 525960; i++) {
    // Campos comparados no relogio local do fuso; `start` segue sendo o instante UTC.
    const local = new Date(start.getTime() - offsetMs);
    if (
      cron.month.includes(local.getUTCMonth() + 1) &&
      cron.dom.includes(local.getUTCDate()) &&
      cron.dow.includes(local.getUTCDay()) &&
      cron.hour.includes(local.getUTCHours()) &&
      cron.minute.includes(local.getUTCMinutes())
    ) {
      return start.toISOString();
    }
    start.setUTCMinutes(start.getUTCMinutes() + 1);
  }

  return new Date(Date.now() + 3600000).toISOString();
}
