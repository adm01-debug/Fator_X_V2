import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  handleCorsPreflight,
  getCorsHeaders,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  parseBody,
} from '../_shared/mod.ts';
import { identifyCaller } from '../_shared/callerIdentity.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { QueueWorkerContracts } from '../_shared/contracts.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { QUEUE_TARGET_FUNCTIONS } from '../_shared/queueTargets.ts';

/** Tempo a mais na trava além do limite do item, para o próprio worker gravar o resultado. */
const FOLGA_DA_TRAVA_MS = 15_000;
const TENTATIVAS_DE_SOMA = 5;

/**
 * Item preso em `processing` com a trava vencida: o worker dele morreu. Volta para a fila ou, sem
 * tentativas, vai para dead letter; antes ninguém lia `locked_until` e ele ocupava uma vaga para sempre.
 */
async function devolverAbandonados(supabase: SupabaseClient, queueId: string): Promise<void> {
  const agora = new Date().toISOString();
  const { data, error } = await supabase
    .from('queue_items')
    .select('id, attempt, max_retries, locked_until')
    .eq('queue_id', queueId)
    .eq('status', 'processing')
    .lte('locked_until', agora)
    .limit(100);
  if (error) throw error;
  for (const item of data ?? []) {
    const esgotado = (item.attempt ?? 0) >= (item.max_retries ?? 3);
    const { error: erroDaVolta } = await supabase
      .from('queue_items')
      .update({
        status: esgotado ? 'dead_letter' : 'pending',
        error: 'O processamento foi interrompido antes do fim',
        locked_by: null,
        locked_until: null,
        completed_at: esgotado ? agora : null,
      })
      .eq('id', item.id)
      .eq('status', 'processing')
      // Outro worker pode ter devolvido e travado de novo entre a leitura e este update.
      .eq('locked_until', item.locked_until);
    if (erroDaVolta) console.error('queue-worker: item não devolvido', erroDaVolta.message);
  }
}

/**
 * Soma nos contadores só se ninguém mexeu neles desde a leitura; se mexeu, relê e tenta de novo. Ler no
 * começo do lote e gravar no fim apagava a conta do outro worker.
 */
async function somarNaFila(
  supabase: SupabaseClient,
  queueId: string,
  sucessos: number,
  falhas: number,
): Promise<void> {
  const { count: restantes } = await supabase
    .from('queue_items')
    .select('id', { count: 'exact', head: true })
    .eq('queue_id', queueId)
    .eq('status', 'pending');
  for (let i = 0; i < TENTATIVAS_DE_SOMA; i++) {
    const { data: fila, error } = await supabase
      .from('task_queues')
      .select('processed_count, failed_count')
      .eq('id', queueId)
      .maybeSingle();
    if (error || !fila) break;
    let soma = supabase
      .from('task_queues')
      .update({
        processed_count: (fila.processed_count ?? 0) + sucessos,
        failed_count: (fila.failed_count ?? 0) + falhas,
        ...(restantes !== null && { current_size: restantes }),
        updated_at: new Date().toISOString(),
      })
      .eq('id', queueId);
    for (const coluna of ['processed_count', 'failed_count'] as const) {
      soma = fila[coluna] === null ? soma.is(coluna, null) : soma.eq(coluna, fila[coluna]);
    }
    const { data: gravada, error: erroDaSoma } = await soma.select('id');
    if (erroDaSoma) break;
    if (gravada?.length) return;
  }
  console.error('queue-worker: contadores da fila não atualizados', queueId);
}

serve(
  handlerComTelemetria('queue-worker', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);
    const corsHeaders = getCorsHeaders(req);

    const identifier = getRateLimitIdentifier(req);
    const rateLimit = await checkRateLimit(identifier, RATE_LIMITS.standard);
    if (!rateLimit.allowed) return createRateLimitResponse(rateLimit, corsHeaders);

    try {
      const supabase = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      );

      // Etapa 009 do docs/qa/04-PLANO.md: o handler lia a service_role e drenava a
      // fila de TODOS os workspaces sem estabelecer quem chamou — um POST anonimo
      // marcava itens como `processing` e disparava a function de destino com a
      // service_role no header. Dois chamadores legitimos: o job agendado
      // (`x-cron-secret`) e o botao "processar agora" da tela de filas
      // (`src/services/queueManagerService.ts:308`). O gate vem ANTES do
      // `req.json()` de proposito: `batch_size` vai a 20 e cada item dispara uma
      // function externa, entao validar payload antes de saber quem e daria a um
      // anonimo controle sobre quanto trabalho o sistema executa.
      const caller = await identifyCaller(req, supabase, {
        jobName: 'queue-worker',
        requireWorkspace: true,
      });
      if (caller.kind === 'denied') return caller.error;

      // Antes: 422 com { error, code, message, fields[] } montado à mão aqui mesmo.
      // Agora o mesmo envelope sai do helper compartilhado; `allowEmptyBody` mantém
      // a invocação por cron sem corpo, que antes o `.catch(() => ({}))` cobria.
      const { data: parsed, error: validationError } = await parseBody(req, QueueWorkerContracts, {
        defaultVersion: 'v1',
        allowEmptyBody: true,
      });
      if (validationError) return validationError;
      const queueId = parsed!.queue_id;
      const workerId = parsed!.worker_id ?? `worker-${crypto.randomUUID().slice(0, 8)}`;
      const batchSize = parsed!.batch_size ?? 5;

      // Get queue config
      // Chamador usuario ve apenas as filas do proprio workspace; o job agendado
      // varre todos por desenho.
      let queues: Array<Record<string, unknown>> = [];
      {
        let query = supabase.from('task_queues').select('*').eq('is_paused', false);
        if (queueId) query = query.eq('id', queueId);
        if (caller.kind === 'user' && caller.workspaceId) {
          query = query.eq('workspace_id', caller.workspaceId);
        }
        const { data } = await query;
        queues = data ?? [];
      }

      const results: Array<{
        queue: string;
        items_processed: number;
        successes: number;
        failures: number;
      }> = [];

      for (const queue of queues) {
        await devolverAbandonados(supabase, queue.id as string);

        // Check concurrency
        const { data: processing } = await supabase
          .from('queue_items')
          .select('id')
          .eq('queue_id', queue.id)
          .eq('status', 'processing');

        const currentProcessing = processing?.length ?? 0;
        const maxConcurrency = (queue.max_concurrency as number) ?? 5;
        const slotsAvailable = Math.max(0, maxConcurrency - currentProcessing);
        const toFetch = Math.min(batchSize, slotsAvailable);

        if (toFetch === 0) continue;

        // Determine order
        const strategy = (queue.strategy as string) ?? 'fifo';
        const orderCol = strategy === 'priority' ? 'priority' : 'created_at';
        const ascending = strategy !== 'lifo' && strategy !== 'priority';

        // Fetch pending items
        const { data: pendingItems } = await supabase
          .from('queue_items')
          .select('*')
          .eq('queue_id', queue.id)
          .eq('status', 'pending')
          .order(orderCol, { ascending })
          .limit(toFetch);

        const items = pendingItems ?? [];
        let successes = 0;
        let failures = 0;

        for (const item of items) {
          // Lock item
          const timeoutMs = (item.timeout_ms as number) ?? 30000;
          // Contado de agora, e não do começo do lote: os itens rodam um de cada vez.
          const lockUntil = new Date(Date.now() + timeoutMs + FOLGA_DA_TRAVA_MS);
          const { data: locked, error: lockError } = await supabase
            .from('queue_items')
            .update({
              status: 'processing',
              started_at: new Date().toISOString(),
              attempt: ((item.attempt as number) ?? 0) + 1,
              locked_by: workerId,
              locked_until: lockUntil.toISOString(),
            })
            .eq('id', item.id)
            .eq('status', 'pending')
            .select('id');
          if (lockError) throw lockError;
          // Outro worker travou o item entre a leitura e este update.
          if (!locked?.length) continue;

          // Process item (dispatch to target if specified in payload)
          const _startTime = Date.now();
          try {
            const payload = item.payload as Record<string, unknown>;
            const targetFn = payload._target_function as string | undefined;

            if (targetFn) {
              if (!QUEUE_TARGET_FUNCTIONS.has(targetFn) || !queue.workspace_id) {
                throw new Error(`Target function not allowed: ${targetFn}`);
              }
              const fnUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/${targetFn}`;
              const resp = await fetchWithTimeout(fnUrl, {
                timeoutMs,
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,
                },
                // O escopo é o da fila; o que veio no item é descartado.
                body: JSON.stringify({
                  ...payload,
                  workspace_id: queue.workspace_id,
                  workspaceId: undefined,
                }),
              });
              if (!resp.ok) throw new Error(`Function ${targetFn} returned ${resp.status}`);
              const result = await resp.json();

              await supabase
                .from('queue_items')
                .update({
                  status: 'completed',
                  result,
                  completed_at: new Date().toISOString(),
                  locked_by: null,
                  locked_until: null,
                })
                .eq('id', item.id);
              successes++;
            } else {
              // No target function — mark as completed (processed by consumer later)
              await supabase
                .from('queue_items')
                .update({
                  status: 'completed',
                  completed_at: new Date().toISOString(),
                  locked_by: null,
                  locked_until: null,
                })
                .eq('id', item.id);
              successes++;
            }
          } catch (e) {
            const errorMsg = e instanceof Error ? e.message : String(e);
            const attempt = ((item.attempt as number) ?? 0) + 1;
            const maxRetries = (item.max_retries as number) ?? 3;
            const shouldRetry = attempt < maxRetries;

            await supabase
              .from('queue_items')
              .update({
                status: shouldRetry ? 'pending' : 'dead_letter',
                error: errorMsg,
                locked_by: null,
                locked_until: null,
                completed_at: shouldRetry ? null : new Date().toISOString(),
              })
              .eq('id', item.id);

            failures++;
          }
        }

        // Update queue stats
        if (successes + failures > 0) {
          await somarNaFila(supabase, queue.id as string, successes, failures);
        }

        results.push({
          queue: queue.name as string,
          items_processed: successes + failures,
          successes,
          failures,
        });
      }

      return new Response(
        JSON.stringify({
          worker_id: workerId,
          queues_processed: results.length,
          results,
          processed_at: new Date().toISOString(),
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    } catch (error) {
      console.error('queue-worker error:', error);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }),
);
