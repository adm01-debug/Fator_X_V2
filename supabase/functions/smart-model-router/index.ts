/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — Smart Model Router
 * ═══════════════════════════════════════════════════════════════
 * Routes a query to the optimal LLM tier based on:
 *  - Token complexity
 *  - Required reasoning depth
 *  - Estimated cost vs budget
 *  - Preferred provider
 *  - Latency measured in this workspace (median of the latest calls)
 *
 * Tiers (cheapest → most powerful):
 *   nano    → Haiku 4.5 / GPT-4o-mini / Gemini Flash
 *   small   → Sonnet 4.6 / GPT-4o
 *   large   → Opus 4.6 / GPT-5 / Gemini 2.5 Pro
 *
 * Used by: src/services/modelRouterService.ts
 * Pattern: complexity scoring + cost-aware routing
 * ═══════════════════════════════════════════════════════════════
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  getCorsHeaders,
  handleCorsPreflight, jsonResponse, errorResponse,
  authenticateRequest,
  checkRateLimit, createRateLimitResponse, getRateLimitIdentifier, RATE_LIMITS,
  parseBody, z,
} from "../_shared/mod.ts";
import { FALLBACK_PRICE_PER_1M, aiCostUsd } from "../_shared/ai-provider.ts";
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

// ═══ Input Schema ═══
const RouteInput = z.object({
  query: z.string().min(1).max(20_000),
  preferred_provider: z.enum(['anthropic', 'openai', 'google', 'openrouter', 'auto']).optional().default('auto'),
  budget_tier: z.enum(['economy', 'balanced', 'premium']).optional().default('balanced'),
  task_hint: z.enum(['chat', 'code', 'reasoning', 'extraction', 'creative']).optional(),
});

// ═══ Model Catalog ═══
// Etapa 123: o catálogo é de **capacidade** (tier, provedor, janela de contexto, vocação). O
// preço NÃO vive aqui — a única tabela de preço das edges é `PRICES_PER_1M`
// (`_shared/ai-provider.ts`), consultada por `aiCostUsd`. Cobertura e unidade ficam num lugar só.
type ModelInfo = {
  id: string;
  tier: 'nano' | 'small' | 'large';
  provider: string;
  context_window: number;
  strengths: string[];
};

const MODELS: ModelInfo[] = [
  // NANO tier — high volume, low cost
  { id: 'claude-haiku-4-5-20251001',     tier: 'nano',  provider: 'anthropic',  context_window: 200_000, strengths: ['chat', 'extraction', 'classification'] },
  { id: 'gpt-4o-mini',                   tier: 'nano',  provider: 'openai',     context_window: 128_000, strengths: ['chat', 'extraction'] },
  { id: 'gemini-2.0-flash',              tier: 'nano',  provider: 'google',     context_window: 1_000_000, strengths: ['chat', 'long_context'] },
  // SMALL tier — workhorse
  { id: 'claude-sonnet-4-6',             tier: 'small', provider: 'anthropic',  context_window: 200_000, strengths: ['chat', 'code', 'reasoning', 'extraction'] },
  { id: 'gpt-4o',                        tier: 'small', provider: 'openai',     context_window: 128_000, strengths: ['chat', 'code'] },
  // LARGE tier — top reasoning
  { id: 'claude-opus-4-6',               tier: 'large', provider: 'anthropic',  context_window: 200_000, strengths: ['reasoning', 'code', 'creative'] },
  { id: 'gemini-2.5-pro',                tier: 'large', provider: 'google',     context_window: 2_000_000, strengths: ['reasoning', 'long_context'] },
];

/** Preço de entrada (USD por 1M tokens) do modelo; o chute único do repositório quando desconhecido. */
function inputPricePer1M(id: string): number {
  return aiCostUsd(id, 1_000_000, 0) ?? FALLBACK_PRICE_PER_1M[0];
}

// ═══ Latência medida ═══
const AMOSTRA_DE_LATENCIA = 300;

/** Mediana de latência (ms) por modelo, das últimas chamadas do workspace que o usuário enxerga. */
async function latenciaMedida(
  supabase: SupabaseClient,
  workspaceId: string | null,
): Promise<Map<string, number>> {
  const porModelo = new Map<string, number[]>();
  const { data, error } = await supabase
    .from('agent_traces')
    .select('latency_ms, model:input->>model')
    .eq('workspace_id', workspaceId)
    .eq('event', 'llm_call')
    .gt('latency_ms', 0)
    .order('created_at', { ascending: false })
    .limit(AMOSTRA_DE_LATENCIA);
  if (error) console.error('smart-model-router: latência não lida', error.message);
  for (const linha of (data ?? []) as Array<{ latency_ms: number; model: string | null }>) {
    if (linha.model) porModelo.set(linha.model, [...(porModelo.get(linha.model) ?? []), linha.latency_ms]);
  }
  return new Map(
    [...porModelo].map(([modelo, ms]) => [modelo, ms.sort((a, b) => a - b)[Math.floor(ms.length / 2)]]),
  );
}

/**
 * Peso de escolha dentro do nível: preço de entrada, corrigido pela latência medida em relação à média
 * dos candidatos. Modelo sem medida fica só no preço, nem ajudado nem prejudicado.
 */
export function ordenarPorCustoELatencia<T extends { id: string }>(
  candidatos: T[],
  latencias: Map<string, number>,
  preco: (id: string) => number,
): T[] {
  const medidas = candidatos.flatMap((m) => latencias.get(m.id) ?? []);
  const media = medidas.reduce((soma, v) => soma + v, 0) / (medidas.length || 1);
  const peso = (id: string) => preco(id) * ((latencias.get(id) ?? media) / (media || 1) || 1);
  return [...candidatos].sort((a, b) => peso(a.id) - peso(b.id));
}

// ═══ Complexity Analyzer ═══
type Complexity = { level: 'low' | 'medium' | 'high'; score: number; factors: string[] };

function analyzeComplexity(query: string, taskHint?: string): Complexity {
  const factors: string[] = [];
  let score = 0;

  const wordCount = query.trim().split(/\s+/).length;
  if (wordCount > 200) { score += 3; factors.push('long_query'); }
  else if (wordCount > 50) { score += 1; factors.push('medium_query'); }

  const reasoningKeywords = /\b(why|because|reason|analyze|compare|evaluate|por que|porque|análise|comparar|avaliar|raciocin|deduzir|inferir)\b/i;
  if (reasoningKeywords.test(query)) { score += 2; factors.push('reasoning_required'); }

  const codeKeywords = /\b(function|class|def|var|const|let|return|import|SELECT|INSERT|UPDATE|DELETE)\b/;
  if (codeKeywords.test(query) || query.includes('```')) { score += 2; factors.push('code_present'); }

  const multiStep = /\b(step|first|then|after|next|finally|primeiro|depois|então|por fim)\b/i;
  if (multiStep.test(query)) { score += 1; factors.push('multi_step'); }

  const mathHeavy = /[\d+\-*/=<>≤≥∑∫]{3,}/;
  if (mathHeavy.test(query)) { score += 2; factors.push('math_heavy'); }

  if (taskHint === 'reasoning' || taskHint === 'code') { score += 2; factors.push(`hint_${taskHint}`); }
  if (taskHint === 'creative') { score += 1; factors.push('hint_creative'); }
  if (taskHint === 'chat' || taskHint === 'extraction') { score = Math.max(0, score - 1); factors.push(`hint_${taskHint}`); }

  let level: Complexity['level'];
  if (score <= 1) level = 'low';
  else if (score <= 4) level = 'medium';
  else level = 'high';

  return { level, score, factors };
}

// ═══ Routing Logic ═══
function pickModel(
  complexity: Complexity,
  preferredProvider: string,
  budgetTier: string,
  latencias: Map<string, number>,
): { recommended: ModelInfo; alternatives: ModelInfo[] } {
  // Determine target tier from complexity and budget
  let targetTier: 'nano' | 'small' | 'large';
  if (budgetTier === 'economy') {
    targetTier = complexity.level === 'high' ? 'small' : 'nano';
  } else if (budgetTier === 'premium') {
    targetTier = complexity.level === 'low' ? 'small' : 'large';
  } else {
    // balanced
    if (complexity.level === 'low') targetTier = 'nano';
    else if (complexity.level === 'medium') targetTier = 'small';
    else targetTier = 'large';
  }

  // Filter models by target tier
  let candidates = MODELS.filter(m => m.tier === targetTier);

  // Apply provider preference
  if (preferredProvider !== 'auto') {
    const preferred = candidates.filter(m => m.provider === preferredProvider);
    if (preferred.length > 0) candidates = preferred;
  }

  // Sort by cost and measured latency within tier
  candidates = ordenarPorCustoELatencia(candidates, latencias, inputPricePer1M);
  const recommended = candidates[0] ?? MODELS[0];

  // Build alternatives: 1 from each tier
  const alternatives: ModelInfo[] = [];
  for (const tier of ['nano', 'small', 'large'] as const) {
    if (tier === recommended.tier) continue;
    const altList = ordenarPorCustoELatencia(MODELS.filter(m => m.tier === tier), latencias, inputPricePer1M);
    if (altList[0]) alternatives.push(altList[0]);
  }

  return { recommended, alternatives };
}

function estimateCost(id: string, queryTokens: number): number {
  // Assume avg response is ~500 tokens
  const expectedOutput = 500;
  return aiCostUsd(id, queryTokens, expectedOutput) ??
    (queryTokens / 1_000_000) * FALLBACK_PRICE_PER_1M[0] +
      (expectedOutput / 1_000_000) * FALLBACK_PRICE_PER_1M[1];
}

// ═══ Server ═══
serve(handlerComTelemetria('smart-model-router', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  try {
    // Auth
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;
    const { user } = auth;

    // Rate limit
    const identifier = getRateLimitIdentifier(req, user.id);
    const rateCheck = checkRateLimit(identifier, RATE_LIMITS.standard);
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

    // Validate
    const parsed = await parseBody(req, RouteInput);
    if (parsed.error) return parsed.error;
    const { query, preferred_provider, budget_tier, task_hint } = parsed.data;

    // Analyze
    const complexity = analyzeComplexity(query, task_hint);
    const latencias = await latenciaMedida(auth.supabase, auth.workspaceId);
    const { recommended, alternatives } = pickModel(
      complexity, preferred_provider, budget_tier, latencias,
    );

    // Rough token count (~4 chars per token)
    const queryTokens = Math.ceil(query.length / 4);
    const estimatedCost = estimateCost(recommended.id, queryTokens);

    return jsonResponse(req, {
      recommended_model: recommended.id,
      tier: recommended.tier,
      provider: recommended.provider,
      estimated_cost_per_query: Number(estimatedCost.toFixed(6)),
      // Nulo = este workspace ainda não chamou o modelo; não é zero.
      measured_latency_ms: latencias.get(recommended.id) ?? null,
      complexity,
      alternatives: alternatives.map(m => ({
        model: m.id,
        tier: m.tier,
        provider: m.provider,
        cost: Number(estimateCost(m.id, queryTokens).toFixed(6)),
      })),
      version: 'smart-model-router-v1.0',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return errorResponse(req, message, 500);
  }
}));
