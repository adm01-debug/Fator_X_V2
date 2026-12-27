import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  createAdminClient,
  z,
  parseBody,
  getCorsHeaders,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  authenticateRequest,
} from '../_shared/mod.ts';
import { aiCostUsd, aiPricedModels, FALLBACK_PRICE_PER_1M } from '../_shared/ai-provider.ts';
import { USD_TO_BRL } from '../_shared/cambio.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

/**
 * Edge Function to calculate LLM costs based on centralized pricing.
 * Single source of truth for both frontend and backend.
 */

const CostRequestSchema = z.object({
  model: z.string(),
  inputTokens: z.number().nonnegative(),
  outputTokens: z.number().nonnegative(),
});

// Etapa 123: sem preço próprio. O preço vem de `model_pricing` (banco) e, para modelo que o banco
// não cobre, do chute único do repositório em `_shared/ai-provider.ts`. Antes este arquivo tinha a
// sexta tabela de preço do sistema — `0.003 / 0.015`, o preço do Sonnet aplicado a qualquer modelo
// desconhecido, e um câmbio próprio.
const DEFAULT_PRICING = {
  input_cost_per_1k: FALLBACK_PRICE_PER_1M[0] / 1000,
  output_cost_per_1k: FALLBACK_PRICE_PER_1M[1] / 1000,
  provider: 'unknown',
  avg_latency_ms: 1000,
  context_window: 128000,
  label: 'Unknown Model',
};

/** Preço por 1 mil tokens da tabela única das edges; nulo quando o modelo não está nela. */
function precoDaTabela(model: string): { entrada: number; saida: number } | null {
  // O Builder manda `claude-haiku-4.5`; a tabela escreve a versão com hífen.
  const id = model.toLowerCase().replace(/(claude-[a-z]+-\d)\.(\d)/, '$1-$2');
  // A chave mais longa contida no id: `gpt-4o-mini` antes de `gpt-4o`.
  const chave = aiPricedModels()
    .filter((k) => id.includes(k))
    .sort((a, b) => b.length - a.length)[0];
  const entrada = chave ? aiCostUsd(chave, 1000, 0) : null;
  const saida = chave ? aiCostUsd(chave, 0, 1000) : null;
  return entrada !== null && saida !== null ? { entrada, saida } : null;
}

serve(
  handlerComTelemetria('cost-calculator', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    // Etapa 027 do docs/qa/04-PLANO.md: nao havia checagem de identidade, e a
    // `service_role` entra aqui escondida atras de `createAdminClient()` (grep por
    // SUPABASE_SERVICE_ROLE_KEY neste arquivo nao acha nada — a chave esta em
    // `_shared/auth.ts:55-64`). Chamador unico: a UI.
    const auth = await authenticateRequest(req, { requireWorkspace: true });
    if (auth.error) return auth.error;

    const rateCheck = await checkRateLimit(
      getRateLimitIdentifier(req, auth.user.id),
      RATE_LIMITS.heavy,
    );
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

    try {
      const parsed = await parseBody(req, CostRequestSchema);
      if (parsed.error) return parsed.error;

      const { model, inputTokens, outputTokens } = parsed.data;

      const supabaseAdmin = createAdminClient();
      // `model_pricing` não tem latência, janela de contexto nem rótulo: pedir essas colunas derruba a
      // consulta inteira. O client admin ignora RLS, daí o filtro de workspace.
      const { data: pricingList, error: pricingError } = await supabaseAdmin
        .from('model_pricing')
        .select('model_pattern, input_cost_per_1k, output_cost_per_1k')
        .is('effective_to', null)
        .or(`workspace_id.is.null,workspace_id.eq.${auth.workspaceId}`);
      if (pricingError) throw new Error(`model_pricing: ${pricingError.message}`);

      let pricing = { ...DEFAULT_PRICING };
      // `estimativa` = nem o banco nem a tabela conhecem o modelo; o número é um chute.
      let priceSource: 'banco' | 'tabela' | 'estimativa' = 'estimativa';
      const tabelado = precoDaTabela(model);
      if (tabelado) {
        priceSource = 'tabela';
        pricing = {
          ...DEFAULT_PRICING,
          input_cost_per_1k: tabelado.entrada,
          output_cost_per_1k: tabelado.saida,
          provider: model.includes('/') ? model.split('/')[0] : DEFAULT_PRICING.provider,
          label: model,
        };
      }

      if (pricingList) {
        // Sort by pattern length DESC to match most specific pattern first
        const sorted = pricingList
          .filter((p) => !!p.model_pattern)
          .sort((a, b) => b.model_pattern.length - a.model_pattern.length);
        const match = sorted.find((p) =>
          model.toLowerCase().includes(p.model_pattern.toLowerCase()),
        );

        if (match) {
          priceSource = 'banco';
          pricing = {
            input_cost_per_1k: Number(match.input_cost_per_1k),
            output_cost_per_1k: Number(match.output_cost_per_1k),
            provider: model.split('/')[0] || 'unknown',
            avg_latency_ms: DEFAULT_PRICING.avg_latency_ms,
            context_window: DEFAULT_PRICING.context_window,
            label: model,
          };
        }
      }

      const inputCost = (inputTokens / 1000) * pricing.input_cost_per_1k;
      const outputCost = (outputTokens / 1000) * pricing.output_cost_per_1k;
      const costUsd = inputCost + outputCost;
      const estLatencyMs = pricing.avg_latency_ms + Math.floor(outputTokens / 50) * 10;

      return jsonResponse(req, {
        costUsd,
        costBrl: costUsd * USD_TO_BRL,
        estLatencyMs,
        modelLabel: pricing.label,
        contextWindow: pricing.context_window,
        model,
        provider: pricing.provider,
        priceSource,

        tokens: inputTokens + outputTokens,
        breakdown: {
          inputCost,
          outputCost,
        },
      });
    } catch (err) {
      console.error('[cost-calculator] falhou:', err instanceof Error ? err.message : String(err));
      return errorResponse(req, 'Calculo de custo indisponivel', 500);
    }
  }),
);
