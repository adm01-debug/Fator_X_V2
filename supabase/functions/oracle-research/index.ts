/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — Oracle Deep Research
 * ═══════════════════════════════════════════════════════════════
 * Iterative deep research: search → analyze → find gaps → search more → synthesize.
 * Honors client-side ResearchConfig: strategy, queries_per_iteration, limits,
 * stop_on_no_gaps, synthesis_model, language, include_internal.
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { pickRandomRecall } from '../_shared/memory-tiers.ts';
import { startEdgeTrace } from '../_shared/otel.ts';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  authenticateRequest,
  checkRateLimit,
  checkRateLimitShared,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  parseBody,
  z,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

const LimitsSchema = z
  .object({
    max_tokens: z.number().int().min(1000).max(500_000).default(60_000),
    max_sources: z.number().int().min(5).max(50).default(20),
    max_latency_ms: z.number().int().min(30_000).max(600_000).default(180_000),
    max_cost_usd: z.number().min(0.1).max(20).default(2.0),
  })
  .partial()
  .default({});

const ResearchInput = z.object({
  query: z.string().min(10).max(5000),
  max_iterations: z.number().int().min(1).max(10).default(5),
  queries_per_iteration: z.number().int().min(1).max(5).default(3),
  strategy: z.enum(['broad', 'balanced', 'focused']).default('balanced'),
  depth: z.enum(['quick', 'standard', 'deep']).default('standard'),
  synthesis_model: z.string().default('claude-sonnet-4-6'),
  include_internal: z.boolean().default(true),
  stop_on_no_gaps: z.boolean().default(true),
  language: z.enum(['pt', 'en', 'es']).default('pt'),
  limits: LimitsSchema,
});

interface ResearchStep {
  iteration: number;
  action: string;
  query: string;
  findings: string;
  sources: string[];
  gaps_identified: string[];
  timestamp: number;
}

// Strategy → temperature + gap-followup style
const STRATEGY_TUNING: Record<
  'broad' | 'balanced' | 'focused',
  { temp: number; planTemp: number; description: string }
> = {
  broad: {
    temp: 0.7,
    planTemp: 0.6,
    description: 'Explore widely across diverse angles and adjacent topics.',
  },
  balanced: {
    temp: 0.4,
    planTemp: 0.3,
    description: 'Balance breadth of coverage with focused depth on key sub-questions.',
  },
  focused: {
    temp: 0.2,
    planTemp: 0.15,
    description: 'Drill deep into the core question. Avoid tangents.',
  },
};

// O llm-gateway responde `tokens: { total }` e `cost_usd` — nao `usage.total_tokens`.
// Ler o campo errado deixava os tetos de token e de custo sempre em zero (etapa 199).
function tokensOf(data: unknown): number {
  const t = (data as { tokens?: { total?: unknown } } | null)?.tokens?.total;
  return typeof t === 'number' && Number.isFinite(t) ? t : 0;
}

function costOf(data: unknown): number {
  const c = (data as { cost_usd?: unknown } | null)?.cost_usd;
  return typeof c === 'number' && Number.isFinite(c) ? c : 0;
}

/**
 * A plataforma devolve 504 se a edge passar 150 s sem responder (limite documentado do Supabase), e a
 * pesquisa inteira, já paga, se perdia. A tela aceita até 600 s; aqui o pedido é cortado no que cabe.
 */
const DURACAO_MAXIMA_MS = 140_000;
/** Tempo guardado para a síntese: sem ele a pesquisa terminava sem relatório. */
const RESERVA_DA_SINTESE_MS = 45_000;

serve(
  handlerComTelemetria('oracle-research', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    // Captured in outer scope so the catch block can persist failure telemetry.
    let supabaseForCatch: ReturnType<typeof authenticateRequest> extends Promise<infer T>
      ? T extends { supabase: infer S }
        ? S
        : null
      : null = null as never;
    let queryForCatch = '';
    let userIdForCatch = '';
    let depthForCatch: 'quick' | 'standard' | 'deep' = 'standard';
    let strategyForCatch: 'broad' | 'balanced' | 'focused' = 'balanced';
    const failureStartTime = Date.now();
    // O dono da trace vem de `authenticateRequest`, que registra quem é depois de conferir o token.
    const trace = startEdgeTrace(req, { rootName: 'oracle-research.handle' });
    const rootSpan = trace.startSpan('oracle-research.handle', 'server');
    // Fora do `try`: uma falha no meio da pesquisa grava o que já foi gasto, não zero.
    let totalTokens = 0;
    let totalCost = 0;

    try {
      const auth = await authenticateRequest(req);
      if (auth.error) return auth.error;
      const { user, supabase } = auth;
      supabaseForCatch = supabase;
      userIdForCatch = user.id;

      const identifier = getRateLimitIdentifier(req, user.id);
      const rateCheck = checkRateLimit(identifier, RATE_LIMITS.oracle);
      if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));
      // Etapa 116: teto de custo real, contado no Postgres para todos os isolates.
      const sharedCheck = await checkRateLimitShared(supabase, identifier, RATE_LIMITS.oracle);
      if (!sharedCheck.allowed) {
        // `rateCheck` é local e acabou de passar; quem negou foi o contador no
        // banco, então a resposta carrega o retry do próprio limite compartilhado.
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

      const parsed = await parseBody(req, ResearchInput);
      if (parsed.error) return parsed.error;
      const {
        query,
        max_iterations,
        queries_per_iteration,
        strategy,
        depth,
        synthesis_model,
        include_internal,
        stop_on_no_gaps,
        language,
        limits,
      } = parsed.data;
      queryForCatch = query;
      depthForCatch = depth;
      strategyForCatch = strategy;

      const maxTokensBudget = limits.max_tokens ?? 60_000;
      const maxSources = limits.max_sources ?? 20;
      const maxLatencyMs = Math.min(limits.max_latency_ms ?? DURACAO_MAXIMA_MS, DURACAO_MAXIMA_MS);
      const prazoDaBusca = maxLatencyMs - Math.min(RESERVA_DA_SINTESE_MS, maxLatencyMs / 3);
      const maxCostUsd = limits.max_cost_usd ?? 2.0;
      const tuning = STRATEGY_TUNING[strategy];

      const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
      const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
      const authHeader = req.headers.get('Authorization')!;
      const cabecalhosDoGateway = {
        'Content-Type': 'application/json',
        Authorization: authHeader,
        apikey: anonKey,
        'x-caller-function': 'oracle-research',
        traceparent: trace.toTraceparent(rootSpan),
      };
      const startTime = Date.now();
      const steps: ResearchStep[] = [];
      let allFindings = '';
      const allSources: string[] = [];
      let stoppedReason:
        | 'completed'
        | 'no_gaps'
        | 'budget_tokens'
        | 'budget_time'
        | 'budget_sources'
        | 'budget_cost' = 'completed';

      // Optional internal RAG seeding (agent_memories) when include_internal=true.
      // Autograph v2: tenta busca híbrida vetorial (0.5*cosine + 0.3*text + 0.2*ebbinghaus)
      // e cai para busca textual+ebbinghaus se o embedding falhar.
      if (include_internal) {
        try {
          // 1) Tenta gerar embedding da query em 1536 dimensões (compatível com agent_memories_v2.embedding).
          let queryEmbedding: number[] | null = null;
          try {
            const embedResp = await fetchWithTimeout(`${supabaseUrl}/functions/v1/rag-embed-v2`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: authHeader,
                apikey: anonKey,
              },
              body: JSON.stringify({
                texts: [query],
                dimension: 1536,
                task: 'retrieval.query',
              }),
              timeoutMs: 5_000,
            });
            if (embedResp.ok) {
              const embedData = (await embedResp.json()) as {
                embeddings?: number[][];
                degraded?: boolean;
              };
              const first = embedData.embeddings?.[0];
              if (
                // `degraded` = vetor de hash, sem significado: busca só textual.
                !embedData.degraded &&
                Array.isArray(first) &&
                first.length === 1536 &&
                first.every((n) => Number.isFinite(n))
              ) {
                queryEmbedding = first;
              }
            }
          } catch {
            /* embedding is best-effort */
          }

          // 2) Preferência: overload 5-arg com pgvector. Fallback: overload 4-arg textual.
          let memories: unknown = null;
          if (queryEmbedding) {
            const { data, error } = await supabase.rpc('hybrid_memory_search', {
              p_agent_id: null,
              p_query: query,
              p_query_embedding: queryEmbedding as unknown as string,
              p_limit: 3,
              p_tiers: ['core', 'active', 'warm'],
            });
            if (!error) memories = data;
          }
          if (!memories) {
            const { data } = await supabase.rpc('hybrid_memory_search', {
              p_agent_id: null,
              p_query: query,
              p_limit: 3,
              p_tiers: ['core', 'active', 'warm'],
            });
            memories = data;
          }

          if (Array.isArray(memories) && memories.length > 0) {
            const rows = memories as Array<{
              id: string;
              content: string;
              memory_tier: string;
              hybrid_score: number;
            }>;
            allFindings += `\n\n--- Internal Knowledge ---\n${rows.map((m) => m.content).join('\n')}`;
            for (const m of rows) {
              supabase.rpc('touch_memory', { p_id: m.id }).then(
                () => undefined,
                () => undefined,
              );
            }
          }
          // Random recall: só para agentes do workspace com a flag ligada na tela de memória.
          const { data: recallAgents } = await supabase
            .from('agents')
            .select('id, name')
            .eq('workspace_id', auth.workspaceId)
            .eq('config->>random_recall_enabled', 'true')
            .limit(50);
          if (recallAgents?.length) {
            const agent = recallAgents[Math.floor(Math.random() * recallAgents.length)];
            const recall = await pickRandomRecall(supabase, agent.id, 0.05, {
              workspaceId: auth.workspaceId,
              userId: user.id,
              agentName: agent.name,
              source: 'oracle-research',
            });
            if (recall) allFindings += `\n\n--- Internal Knowledge ---\n${recall.content}`;
          }
        } catch {
          /* internal search optional */
        }
      }

      // ═══ Research Loop ═══
      // O teto de tempo é conferido também dentro da iteração: cada chamada espera até 30 s.
      const timeUp = () => Date.now() - startTime > prazoDaBusca;
      /** Prazo de cada chamada do laço: nenhuma passa do que falta para a síntese começar. */
      const prazoDaChamada = () =>
        Math.min(30_000, Math.max(5_000, prazoDaBusca - (Date.now() - startTime)));
      let currentQuery = query;
      for (let i = 0; i < max_iterations; i++) {
        const iterStart = Date.now();

        // Budget guards
        if (timeUp()) {
          stoppedReason = 'budget_time';
          break;
        }
        if (totalTokens > maxTokensBudget) {
          stoppedReason = 'budget_tokens';
          break;
        }
        // `>=`: no teto nenhuma busca nova roda, então outra iteração só gastaria LLM.
        if (allSources.length >= maxSources) {
          stoppedReason = 'budget_sources';
          break;
        }
        if (totalCost > maxCostUsd) {
          stoppedReason = 'budget_cost';
          break;
        }

        // Step 1: Plan search queries with strategy-aware prompt
        const planResp = await fetchWithTimeout(`${supabaseUrl}/functions/v1/llm-gateway`, {
          method: 'POST',
          headers: cabecalhosDoGateway,
          body: JSON.stringify({
            model: 'claude-haiku-4-5-20251001',
            messages: [
              {
                role: 'system',
                content: `You are a research planner using a "${strategy}" strategy: ${tuning.description} Generate exactly ${queries_per_iteration} specific search queries to fill knowledge gaps. Return ONLY a JSON array of strings. Language: ${language}`,
              },
              {
                role: 'user',
                content: `Main query: "${currentQuery}"\n\nPrevious findings:\n${allFindings.slice(-2000) || 'None yet'}\n\nGenerate ${queries_per_iteration} search queries:`,
              },
            ],
            temperature: tuning.planTemp,
            max_tokens: 500,
          }),
          timeoutMs: prazoDaChamada(),
        });
        const planData = await planResp.json();
        totalTokens += tokensOf(planData);
        totalCost += costOf(planData);

        let searchQueries: string[];
        try {
          const content = String((planData as Record<string, string>).content || '[]');
          searchQueries = JSON.parse(content.replace(/```json\n?|```/g, '').trim());
        } catch {
          searchQueries = [currentQuery];
        }
        searchQueries = searchQueries.slice(0, queries_per_iteration);
        if (timeUp()) {
          stoppedReason = 'budget_time';
          break;
        }

        // Step 2: Search (DuckDuckGo) — cap by max_sources remaining
        const searchResults: string[] = [];
        let searchCut = false;
        for (const sq of searchQueries) {
          if (allSources.length >= maxSources) break;
          if (timeUp()) {
            searchCut = true;
            break;
          }
          try {
            const searchResp = await fetchWithTimeout(
              `https://api.duckduckgo.com/?q=${encodeURIComponent(sq)}&format=json&no_html=1`,
              { timeoutMs: Math.min(10_000, prazoDaChamada()) },
            );
            const searchData = await searchResp.json();
            const abstract = String((searchData as Record<string, string>).Abstract || '');
            const relatedTopics = (
              (searchData as Record<string, Array<Record<string, string>>>).RelatedTopics || []
            )
              .slice(0, 3)
              .filter((t) => t.Text);

            if (abstract) searchResults.push(abstract);
            searchResults.push(...relatedTopics.map((t) => t.Text));
            // Fonte é só URL que a busca devolveu; a consulta em si nunca conta como fonte.
            const urls = [
              String((searchData as Record<string, string>).AbstractURL || ''),
              ...relatedTopics.map((t) => t.FirstURL || ''),
            ];
            for (const url of urls) {
              if (url && allSources.length < maxSources && !allSources.includes(url)) {
                allSources.push(url);
              }
            }
          } catch {
            /* skip failed searches */
          }
        }

        // Step 3: Analyze + identify gaps
        const analyzeResp = await fetchWithTimeout(`${supabaseUrl}/functions/v1/llm-gateway`, {
          method: 'POST',
          headers: cabecalhosDoGateway,
          body: JSON.stringify({
            model: depth === 'deep' ? synthesis_model : 'claude-haiku-4-5-20251001',
            messages: [
              {
                role: 'system',
                content: `Analyze search results for the research query using a "${strategy}" strategy. Summarize key findings. Identify up to 3 remaining gaps (empty array if none). Language: ${language}. Return JSON: {"findings": "...", "gaps": ["..."]}`,
              },
              {
                role: 'user',
                content: `Query: "${query}"\nSearch results:\n${searchResults.join('\n\n').slice(0, 3000)}`,
              },
            ],
            temperature: tuning.temp,
            max_tokens: 1500,
          }),
          timeoutMs: prazoDaChamada(),
        });
        const analyzeData = await analyzeResp.json();
        totalTokens += tokensOf(analyzeData);
        totalCost += costOf(analyzeData);

        let findings = '';
        let gaps: string[] = [];
        try {
          const content = String((analyzeData as Record<string, string>).content || '{}');
          const parsedAnalysis = JSON.parse(content.replace(/```json\n?|```/g, '').trim());
          findings = parsedAnalysis.findings || content;
          gaps = Array.isArray(parsedAnalysis.gaps) ? parsedAnalysis.gaps : [];
        } catch {
          findings = String((analyzeData as Record<string, string>).content || '');
        }

        allFindings += `\n\n--- Iteration ${i + 1} ---\n${findings}`;

        steps.push({
          iteration: i + 1,
          action: 'search_and_analyze',
          query: searchQueries.join(' | '),
          findings,
          sources: allSources.slice(-5),
          gaps_identified: gaps,
          timestamp: Date.now() - iterStart,
        });

        if (searchCut) {
          stoppedReason = 'budget_time';
          break;
        }
        if (depth === 'quick') break;
        if (stop_on_no_gaps && gaps.length === 0) {
          stoppedReason = 'no_gaps';
          break;
        }
        currentQuery = gaps[0] ?? currentQuery;
      }

      // ═══ Final Synthesis ═══
      const synthesisResp = await fetchWithTimeout(`${supabaseUrl}/functions/v1/llm-gateway`, {
        method: 'POST',
        headers: cabecalhosDoGateway,
        body: JSON.stringify({
          model: synthesis_model,
          messages: [
            {
              role: 'system',
              content: `You are an expert researcher. Synthesize all findings into a comprehensive, well-structured report in ${language === 'pt' ? 'Portuguese' : language === 'es' ? 'Spanish' : 'English'}. Use a "${strategy}" tone. Include sections with headers. Cite sources where possible. Be thorough and analytical.`,
            },
            {
              role: 'user',
              content: `Research query: "${query}"\n\nAll findings from ${steps.length} iterations:\n${allFindings}\n\nSources found: ${[...new Set(allSources)].join(', ')}\n\nWrite a comprehensive report:`,
            },
          ],
          temperature: Math.min(0.6, tuning.temp + 0.1),
          max_tokens: 8000,
        }),
        timeoutMs: Math.max(20_000, DURACAO_MAXIMA_MS - (Date.now() - startTime)),
      });
      const synthesisData = await synthesisResp.json();
      totalTokens += tokensOf(synthesisData);
      totalCost += costOf(synthesisData);

      const report = String((synthesisData as Record<string, string>).content ?? '').trim();
      // Antes "Report generation failed" voltava com 200 e virava um relatório no histórico.
      if (!synthesisResp.ok || !report) {
        throw new Error(`A síntese da pesquisa falhou (HTTP ${synthesisResp.status})`);
      }
      const totalLatency = Date.now() - startTime;

      // Persist (both success and stopped-by-budget)
      const { error: historyError } = await supabase.from('oracle_history').insert({
        user_id: user.id,
        workspace_id: auth.workspaceId,
        query,
        mode: 'deep_research',
        preset_id: 'deep_research',
        results: {
          report,
          steps,
          sources: [...new Set(allSources)],
          stopped_reason: stoppedReason,
          strategy,
          depth,
          budgets: {
            max_tokens: maxTokensBudget,
            max_sources: maxSources,
            max_latency_sec: Math.round(maxLatencyMs / 1000),
            max_cost_usd: maxCostUsd,
          },
        },
        total_tokens: totalTokens,
        total_cost_usd: totalCost,
        total_latency_ms: totalLatency,
      });
      if (historyError)
        console.error('oracle-research: histórico não gravado:', historyError.message);
      rootSpan.setAttribute('cost.usd', totalCost);
      trace.endSpan(rootSpan, 'ok');
      trace.end('ok');

      return jsonResponse(req, {
        report,
        iterations: steps.length,
        sources: [...new Set(allSources)],
        total_tokens: totalTokens,
        total_cost_usd: totalCost,
        latency_ms: totalLatency,
        depth,
        strategy,
        stopped_reason: stoppedReason,
        budgets: { maxTokensBudget, maxSources, maxLatencyMs, maxCostUsd },
        steps,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Research failed';
      rootSpan.setStatus('error', message);
      trace.endSpan(rootSpan, 'error');
      trace.end('error');
      // Persist failure so it appears in ResearchHistoryPanel with status "Falha".
      try {
        if (supabaseForCatch && queryForCatch && userIdForCatch) {
          await (
            supabaseForCatch as unknown as {
              from: (t: string) => { insert: (r: Record<string, unknown>) => Promise<unknown> };
            }
          )
            .from('oracle_history')
            .insert({
              user_id: userIdForCatch,
              query: queryForCatch,
              mode: 'deep_research',
              preset_id: 'deep_research',
              results: {
                error: message,
                strategy: strategyForCatch,
                depth: depthForCatch,
                failed_at: new Date().toISOString(),
              },
              total_tokens: totalTokens,
              total_cost_usd: totalCost,
              total_latency_ms: Date.now() - failureStartTime,
            });
        }
      } catch {
        /* best-effort; do not mask original error */
      }
      return errorResponse(req, message, 500);
    }
  }),
);
