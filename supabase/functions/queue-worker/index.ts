import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  handleCorsPreflight,
  getCorsHeaders,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
} from '../_shared/mod.ts';
import { identifyCaller } from '../_shared/callerIdentity.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { z } from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { QUEUE_TARGET_FUNCTIONS } from '../_shared/queueTargets.ts';

const BodySchema = z.object({
  queue_id: z.string().uuid().optional(),
  worker_id: z.string().min(1).max(120).optional(),
  batch_size: z.number().int().min(1).max(20).optional(),
});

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

      const rawBody = await req.json().catch(() => ({}));
      const parsed = BodySchema.safeParse(rawBody);
      if (!parsed.success) {
        const fieldErrors = parsed.error.flatten().fieldErrors;
        const fields = Object.entries(fieldErrors).flatMap(([field, msgs]) =>
          (msgs ?? []).map((msg) => ({ field, message: msg, code: 'invalid_value' })),
        );
        return new Response(
          JSON.stringify({
            error: 'Validation failed',
            code: 'VALIDATION_ERROR',
            message: 'Payload inválido',
            fields,
          }),
          {
            status: 422,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          },
        );
      }
      const queueId = parsed.data.queue_id;
      const workerId = parsed.data.worker_id ?? `worker-${crypto.randomUUID().slice(0, 8)}`;
      const batchSize = parsed.data.batch_size ?? 5;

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
        const now = new Date();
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
          const lockUntil = new Date(now.getTime() + ((item.timeout_ms as number) ?? 30000));
          const { data: locked, error: lockError } = await supabase
            .from('queue_items')
            .update({
              status: 'processing',
              started_at: now.toISOString(),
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
        if (items.length > 0) {
          await supabase
            .from('task_queues')
            .update({
              processed_count: ((queue.processed_count as number) ?? 0) + successes,
              failed_count: ((queue.failed_count as number) ?? 0) + failures,
              current_size: Math.max(
                0,
                ((queue.current_size as number) ?? 0) - successes - failures,
              ),
              updated_at: new Date().toISOString(),
            })
            .eq('id', queue.id);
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
