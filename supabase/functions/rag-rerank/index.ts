import { workspaceSecret } from '../_shared/workspaceSecrets.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  authenticateRequest,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  parseBody,
  z,
} from '../_shared/mod.ts';
import { withRetry, fetchWithTimeout } from '../_shared/retry.ts';
import { loadHfConfig, envDisabled } from '../_shared/hf-config.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

// ═══ Input Schema (Zod) ═══
const RerankInput = z.object({
  query: z.string().min(1).max(2000),
  chunks: z.array(z.record(z.string(), z.unknown())).min(1).max(200),
  top_k: z.number().int().min(1).max(50).default(5),
  knowledge_base_id: z.string().uuid().optional(),
});

serve(
  handlerComTelemetria('rag-rerank', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    try {
      // ═══ Auth ═══
      const auth = await authenticateRequest(req, { requireWorkspace: true });
      if (auth.error) return auth.error;
      const { user, supabase, workspaceId } = auth;

      // ═══ Rate Limiting ═══
      const identifier = getRateLimitIdentifier(req, user.id);
      const rateCheck = checkRateLimit(identifier, RATE_LIMITS.standard);
      if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

      // ═══ Validate Input ═══
      const parsed = await parseBody(req, RerankInput);
      if (parsed.error) return parsed.error;
      const { query, chunks, top_k: topK } = parsed.data;

      // ═══ Workspace ═══
      // Etapa 099 do `docs/qa/04-PLANO.md` (SEC-10). Aqui havia
      //   .from('workspace_members').select('workspace_id').eq('user_id', user.id).limit(1)
      // SEM `order()`. Para quem participa de mais de um workspace, a chave lida logo
      // abaixo — e portanto a conta cobrada pelo rerank — era a do workspace que o
      // Postgres devolvesse primeiro, e isso pode mudar entre dois pedidos identicos.
      // E quando saia `undefined`, as camadas de rerank eram puladas e a resposta vinha
      // `original_order`: degradava em silencio, sem dizer que nao reordenou nada.
      //
      // A resolucao passa a ser UMA, no helper, com `requireWorkspace` ligado: workspace
      // ausente vira 403 com motivo, em vez de resultado pior calado. Medido em producao
      // em 02/12/2026: 0 usuarios sem linha em `workspace_members`, entao o 403 nao
      // tira funcionalidade de ninguem hoje.
      const wsId = workspaceId ?? undefined;
      const hfConfig = await loadHfConfig(supabase, wsId);

      // ═══ Reranking Pipeline (3 layers) ═══
      let reranked: Array<{ chunk: Record<string, unknown>; relevance_score: number }> | null =
        null;
      let usedMethod = 'original_order';

      // Layer 1: Cohere Rerank API
      try {
        if (wsId) {
          // INT-001: valor só pela função do servidor (`key_value` não existe mais).
          const cohereKeyValue = await workspaceSecret(supabase, wsId, 'cohere_api_key');

          if (cohereKeyValue) {
            // Tempo-limite por tentativa; esgotou → cai para a camada HF/lexical abaixo.
            const resp = await withRetry(
              () =>
                fetchWithTimeout('https://api.cohere.ai/v1/rerank', {
                  timeoutMs: 5_000, // igual à camada HF abaixo; withRetry tenta até 3x
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${cohereKeyValue}`,
                  },
                  body: JSON.stringify({
                    model: 'rerank-v3.5',
                    query,
                    documents: chunks.map((c: Record<string, unknown>) => c.content || c.text || c),
                    top_n: topK,
                    return_documents: false,
                  }),
                }),
              { attempts: 3, baseMs: 250, capMs: 3000 },
            );
            if (resp.ok) {
              const data = await resp.json();
              reranked = (data.results || []).map((r: Record<string, unknown>) => ({
                chunk: chunks[r.index as number],
                relevance_score: r.relevance_score as number,
              }));
              if (reranked.length > 0) usedMethod = 'cohere';
            }
          }
        }
      } catch (e: unknown) {
        console.error('Cohere layer failed:', e instanceof Error ? e.message : e);
      }

      // Layer 2: HuggingFace BGE Reranker (free cross-encoder)
      const hfToken = Deno.env.get('HF_API_TOKEN');
      if (
        !reranked &&
        hfToken &&
        hfConfig.enable_hf_reranker &&
        !envDisabled('ENABLE_HF_RERANKER')
      ) {
        try {
          const pairs = chunks.slice(0, 30).map((c: Record<string, unknown>) => ({
            text: query,
            text_pair: String(c.content || c.text || c).substring(0, 512),
          }));
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 5000);
          const resp = await withRetry(
            () =>
              fetch(
                `https://router.huggingface.co/hf-inference/models/${hfConfig.preferred_reranker_model}`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${hfToken}`,
                  },
                  body: JSON.stringify({ inputs: pairs }),
                  signal: controller.signal,
                },
              ),
            { attempts: 2, baseMs: 300, capMs: 2000, signal: controller.signal },
          );
          clearTimeout(timeout);
          if (resp.ok) {
            const scores: unknown = await resp.json();
            if (Array.isArray(scores) && scores.length > 0) {
              const indexed = scores.map((item: unknown, i: number) => {
                const score =
                  typeof item === 'number'
                    ? item
                    : (((item as Record<string, unknown>)?.[0] as Record<string, number>)?.score ??
                      (item as Record<string, number>)?.score ??
                      0);
                return { chunk: chunks[i], relevance_score: score };
              });
              indexed.sort((a, b) => b.relevance_score - a.relevance_score);
              reranked = indexed.slice(0, topK);
              if (reranked.length > 0) usedMethod = 'hf_bge_reranker';
            }
          }
        } catch (e: unknown) {
          console.error('HF rerank failed:', e instanceof Error ? e.message : e);
        }
      }

      // Layer 3: Skip LLM self-call (causes edge function timeout)
      // Fall through to ultimate fallback

      // Ultimate fallback: original order
      if (!reranked) {
        reranked = chunks.slice(0, topK).map((c: Record<string, unknown>, i: number) => ({
          chunk: c,
          relevance_score: 1 - i * 0.05,
        }));
      }

      return jsonResponse(req, {
        reranked,
        method: usedMethod,
        query,
        total_input: chunks.length,
        top_k: topK,
      });
    } catch (error: unknown) {
      console.error('rag-rerank error:', error);
      return errorResponse(req, 'Internal server error', 500);
    }
  }),
);
