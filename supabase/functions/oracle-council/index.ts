import 'https://deno.land/x/xhr@0.1.0/mod.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  checkRateLimit,
  checkRateLimitShared,
  createRateLimitResponse,
  getCorsHeaders,
  RATE_LIMITS,
  parseBody,
} from '../_shared/mod.ts';
import { OracleCouncilContracts } from '../_shared/contracts.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { startEdgeTrace } from '../_shared/otel.ts';
import { registrarIdentidade } from '../_shared/requestIdentity.ts';
import { ConselhoFalhou, MOTIVOS, realizarConselho, type ChamarGateway } from './conselho.ts';

// CORS handled by _shared/cors.ts — dynamic origin whitelist

// ═══ Rate Limiting (oracle is expensive — stricter in-process limit) ══════════
const oracleRateLimitMap = new Map<string, number[]>();
const ORACLE_RATE_LIMIT_MAX = 10; // 10 req/min per user
const ORACLE_RATE_LIMIT_WINDOW_MS = 60_000;

function oracleRateLimit(userId: string): boolean {
  const now = Date.now();
  const timestamps = (oracleRateLimitMap.get(userId) || []).filter(
    (t) => now - t < ORACLE_RATE_LIMIT_WINDOW_MS,
  );
  if (timestamps.length >= ORACLE_RATE_LIMIT_MAX) return false;
  timestamps.push(now);
  oracleRateLimitMap.set(userId, timestamps);
  return true;
}

// Input validation via OracleCouncilContracts (`_shared/contracts.ts`).

serve(
  handlerComTelemetria('oracle-council', async (req) => {
    if (req.method === 'OPTIONS') {
      return new Response(null, { headers: getCorsHeaders(req) });
    }

    try {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) {
        return new Response(JSON.stringify({ error: 'Missing authorization' }), {
          status: 401,
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
      const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY')!;
      const supabase = createClient(supabaseUrl, supabaseKey, {
        global: { headers: { Authorization: authHeader } },
      });

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      // Etapa 203: o contador em memoria do isolate (abaixo) zera a cada freeze e
      // permite `maxRequests x numero de isolates`. Somado a ele, o mesmo freio
      // contado no Postgres para todos os isolates (etapa 116).
      const rateCheck = checkRateLimit(`user:${user.id}`, RATE_LIMITS.oracle);
      if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));
      const sharedCheck = await checkRateLimitShared(
        supabase,
        `user:${user.id}`,
        RATE_LIMITS.oracle,
      );
      if (!sharedCheck.allowed) {
        return createRateLimitResponse(
          {
            allowed: false,
            remaining: 0,
            resetAt: Date.now() + RATE_LIMITS.oracle.windowMs,
            limit: RATE_LIMITS.oracle.maxRequests,
            retryAfterMs: RATE_LIMITS.oracle.windowMs,
          },
          getCorsHeaders(req),
        );
      }

      // Rate limit (contador local, mantido para nao afrouxar o comportamento)
      if (!oracleRateLimit(user.id)) {
        return new Response(
          JSON.stringify({ error: 'Rate limit exceeded. Max 10 Oracle requests per minute.' }),
          {
            status: 429,
            headers: {
              ...getCorsHeaders(req),
              'Content-Type': 'application/json',
              'Retry-After': '60',
            },
          },
        );
      }

      // Antes: 400 `{ error: 'JSON inválido' }` para corpo não-JSON e 400
      // `{ error: 'Payload inválido', details: <fieldErrors do zod> }` para payload
      // inválido. Agora: 400 padrão do helper e 422 canônico com `fields[]`.
      const { data: parsed, error: validationError } = await parseBody(
        req,
        OracleCouncilContracts,
        {
          defaultVersion: 'v1',
        },
      );
      if (validationError) return validationError;

      const {
        query,
        mode,
        members,
        chairman_model,
        enable_peer_review,
        enable_thinking,
        custom_guardrails,
      } = parsed!;

      registrarIdentidade(req, { userId: user.id });
      // As chamadas ao gateway entram na mesma trace: dá para ver qual voz do conselho demorou ou caiu.
      const trace = startEdgeTrace(req, { rootName: 'oracle-council.handle' });
      const rootSpan = trace.startSpan('oracle-council.handle', 'server');
      rootSpan.setAttribute('oracle.mode', mode);
      rootSpan.setAttribute('oracle.members', members.length);
      const encerrarTrace = (status: 'ok' | 'error', motivo?: string) => {
        if (motivo) rootSpan.setStatus('error', motivo);
        trace.endSpan(rootSpan, status);
        trace.end(status);
      };
      const conselho = {
        query,
        mode,
        members,
        chairmanModel: chairman_model,
        peerReview: enable_peer_review,
        thinking: enable_thinking,
        guardrails: custom_guardrails,
      };

      const chamar: ChamarGateway = async (pedido, timeoutMs) => {
        const resposta = await fetchWithTimeout(`${supabaseUrl}/functions/v1/llm-gateway`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabaseKey,
            'x-caller-function': 'oracle-council',
            traceparent: trace.toTraceparent(rootSpan),
          },
          body: JSON.stringify(pedido),
          timeoutMs,
        });
        const corpo = await resposta.json().catch(() => null);
        const content = typeof corpo?.content === 'string' ? corpo.content.trim() : '';
        if (!resposta.ok || !content) {
          console.error('oracle-council: gateway', resposta.status, corpo?.error ?? 'sem conteúdo');
          throw new Error(`HTTP ${resposta.status}`);
        }
        return {
          content,
          model: typeof corpo.model === 'string' ? corpo.model : pedido.model,
          tokens: corpo.tokens ?? {},
          cost_usd: typeof corpo.cost_usd === 'number' ? corpo.cost_usd : null,
        };
      };

      // Check if client wants streaming
      if (req.headers.get('accept') === 'text/event-stream') {
        const { readable, writable } = new TransformStream();
        const writer = writable.getWriter();
        const encoder = new TextEncoder();
        const sendUpdate = (type: string, data: unknown) =>
          writer.write(encoder.encode(`data: ${JSON.stringify({ type, data })}\n\n`));

        void (async () => {
          try {
            const { stage1_results: _jaEnviados, ...final } = await realizarConselho(
              conselho,
              chamar,
              sendUpdate,
            );
            await sendUpdate('final', final);
            encerrarTrace('ok');
          } catch (err) {
            const motivo =
              err instanceof ConselhoFalhou ? MOTIVOS[err.motivo] : 'O conselho falhou';
            encerrarTrace('error', motivo);
            if (!(err instanceof ConselhoFalhou)) console.error('oracle-council error:', err);
            await sendUpdate('error', motivo).catch(() => undefined);
          } finally {
            await writer.close().catch(() => undefined);
          }
        })();

        return new Response(readable, {
          headers: {
            ...getCorsHeaders(req),
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
          },
        });
      }

      // --- Sync Flow ---
      try {
        const resultado = await realizarConselho(conselho, chamar);
        encerrarTrace('ok');
        return new Response(JSON.stringify(resultado), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      } catch (err) {
        encerrarTrace('error', err instanceof Error ? err.message : 'falhou');
        if (!(err instanceof ConselhoFalhou)) throw err;
        return new Response(
          JSON.stringify({
            error: MOTIVOS[err.motivo],
            stage1_results: err.opinioes,
            degraded: true,
          }),
          {
            status: 502,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          },
        );
      }
    } catch (error: unknown) {
      console.error('oracle-council error:', error);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
      });
    }
  }),
);
