/**
 * agentTestSimulationService — dois jeitos de testar um agente:
 *  - `testarAgenteDeVerdade`: chama o modelo com o prompt e as skills do agente (consome créditos);
 *  - `simulateAgentRun`: estimativa client-side, sorteada a partir das estatísticas dos traces.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { fetchAgentPromptContext } from '@/services/agentPromptSimulationService';
import type { AgentDetail, AgentTrace } from '@/services/agentsService';
import { getModelPrice, costFromTokens } from '@/lib/llmPricing';

export type SimulatedErrorType =
  | 'timeout'
  | 'rate_limit'
  | 'tool_failure'
  | 'hallucination'
  | 'context_overflow'
  | 'unsafe_output'
  | 'parsing_error';

export interface SimulatedRun {
  id: number;
  input: string;
  status: 'success' | 'error';
  latency_ms: number;
  tokens_used: number;
  cost_usd: number | null;
  error_type?: SimulatedErrorType;
  /** Só no teste de verdade: o que o agente respondeu, ou por que não respondeu. */
  output?: string;
  error_message?: string;
}

export interface SimulationSummary {
  /** `estimativa` = números sorteados; ausente em teste salvo antes de existir o teste de verdade. */
  modo?: 'real' | 'estimativa';
  runs: SimulatedRun[];
  total: number;
  passed: number;
  failed: number;
  successRate: number;     // %
  avgLatency: number;      // ms
  p95Latency: number;      // ms
  totalCost: number | null; // USD — null quando o modelo não tem preço cadastrado

  totalTokens: number;
  model: string;
  generatedAt: string;
}

const MOCK_INPUTS = [
  'Olá, preciso de ajuda com um pedido',
  'Quanto custa o produto X em quantidades de 500 unidades?',
  'Pode me mandar um orçamento por favor?',
  'Qual o prazo de entrega para São Paulo?',
  'Vocês têm catálogo de canetas personalizadas?',
  'Quero comprar 1.000 squeezes com nossa logo',
  'Como funciona o pagamento parcelado?',
  'Qual a política de troca?',
];

function p95(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[Math.max(0, idx)];
}

function jitter(base: number, pct: number): number {
  const factor = 1 + (Math.random() * 2 - 1) * pct;
  return Math.max(0, base * factor);
}

export function simulateAgentRun(
  agent: Pick<AgentDetail, 'id' | 'name' | 'model'>,
  baseTraces: AgentTrace[],
  count = 10,
  options: { customInput?: string } = {},
): SimulationSummary {
  const customInput = options.customInput?.trim();
  // `null` = modelo sem preço em `model_pricing`: o custo simulado é desconhecido.
  const pricing = getModelPrice(agent.model ?? undefined);

  // Base estatística: usa traces reais se houver, senão defaults pelo modelo
  const realLatencies = baseTraces
    .map((t) => Number(t.latency_ms ?? 0))
    .filter((n) => n > 0);
  const realTokens = baseTraces
    .map((t) => Number(t.tokens_used ?? 0))
    .filter((n) => n > 0);
  const realErrors = baseTraces.filter((t) => t.level === 'error' || t.level === 'critical').length;

  const avgLatencyBase = realLatencies.length > 0
    ? realLatencies.reduce((a, b) => a + b, 0) / realLatencies.length
    : (pricing?.avg_latency_ms ?? 1200);
  const avgTokensBase = realTokens.length > 0
    ? realTokens.reduce((a, b) => a + b, 0) / realTokens.length
    : 1100;
  const errorRate = baseTraces.length > 0
    ? Math.min(0.25, Math.max(0.05, realErrors / baseTraces.length))
    : 0.08;

  // Distribuição plausível de tipos de erro (somam 1.0). Latência alta tende a timeout.
  const ERROR_WEIGHTS: Array<{ type: SimulatedErrorType; weight: number }> = [
    { type: 'tool_failure', weight: 0.28 },
    { type: 'timeout', weight: 0.22 },
    { type: 'hallucination', weight: 0.18 },
    { type: 'rate_limit', weight: 0.12 },
    { type: 'context_overflow', weight: 0.10 },
    { type: 'parsing_error', weight: 0.06 },
    { type: 'unsafe_output', weight: 0.04 },
  ];
  const pickErrorType = (latency: number): SimulatedErrorType => {
    // Se latência muito alta, força timeout em ~60% dos casos
    if (latency > avgLatencyBase * 1.6 && Math.random() < 0.6) return 'timeout';
    const r = Math.random();
    let acc = 0;
    for (const e of ERROR_WEIGHTS) {
      acc += e.weight;
      if (r <= acc) return e.type;
    }
    return 'tool_failure';
  };

  const runs: SimulatedRun[] = [];
  for (let i = 0; i < count; i++) {
    const input = customInput && customInput.length > 0
      ? customInput
      : MOCK_INPUTS[i % MOCK_INPUTS.length];
    const isError = Math.random() < errorRate;
    const latency = Math.round(jitter(avgLatencyBase, 0.3));
    const tokens = isError ? 0 : Math.round(jitter(avgTokensBase, 0.2));
    // 60% input, 40% output (aprox)
    const inputTokens = Math.round(tokens * 0.6);
    const outputTokens = tokens - inputTokens;
    const custoCalculado = costFromTokens(pricing, inputTokens, outputTokens);
    const cost = isError ? 0 : Number.isFinite(custoCalculado) ? custoCalculado : null;

    runs.push({
      id: i + 1,
      input,
      status: isError ? 'error' : 'success',
      latency_ms: latency,
      tokens_used: tokens,
      cost_usd: cost,
      error_type: isError ? pickErrorType(latency) : undefined,
    });
  }

  return resumir(runs, 'estimativa', agent.model ?? pricing?.label ?? 'desconhecido');
}

function resumir(
  runs: SimulatedRun[],
  modo: NonNullable<SimulationSummary['modo']>,
  model: string,
): SimulationSummary {
  const passed = runs.filter((r) => r.status === 'success').length;
  const failed = runs.length - passed;
  const successRate = runs.length > 0 ? (passed / runs.length) * 100 : 0;
  const latencies = runs.map((r) => r.latency_ms).filter((n) => n > 0);
  const avgLatency = latencies.length > 0
    ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
    : 0;
  const totalCost = runs.some((r) => r.cost_usd === null)
    ? null
    : runs.reduce((s, r) => s + (r.cost_usd ?? 0), 0);
  const totalTokens = runs.reduce((s, r) => s + r.tokens_used, 0);

  return {
    modo,
    runs,
    total: runs.length,
    passed,
    failed,
    successRate,
    avgLatency,
    p95Latency: Math.round(p95(latencies)),
    totalCost,
    totalTokens,
    model,
    generatedAt: new Date().toISOString(),
  };
}

type RespostaDoTeste = {
  error?: string;
  code?: string;
  response?: string;
  latency_ms?: number;
  total_tokens?: number;
  cost_usd?: number;
  model_used?: string;
};

/**
 * Executa o agente de verdade, uma pergunta por vez (a edge aceita cinco por minuto), com o mesmo prompt
 * e as mesmas skills do atendimento. Falha vira linha com o motivo; nada é sorteado.
 */
export async function testarAgenteDeVerdade(
  agentId: string,
  count: number,
  options: { customInput?: string } = {},
): Promise<SimulationSummary> {
  const contexto = await fetchAgentPromptContext(agentId);
  if (!contexto) throw new Error('Agente não encontrado');
  if (contexto.systemPrompt.trim().length < 10) {
    throw new Error('O agente ainda não tem prompt de sistema para testar');
  }
  const customInput = options.customInput?.trim();
  const runs: SimulatedRun[] = [];
  let model = contexto.model;
  for (let i = 0; i < count; i++) {
    const input = customInput || MOCK_INPUTS[i % MOCK_INPUTS.length];
    const inicio = Date.now();
    const { data, error } = await supabaseExternal.functions.invoke<RespostaDoTeste>(
      'quick-agent-test',
      {
        body: {
          system_prompt: contexto.systemPrompt,
          user_message: input,
          model: contexto.model,
          skills: contexto.skills,
        },
      },
    );
    const motivo =
      error?.message ?? data?.error ?? (data?.response?.trim() ? undefined : 'Resposta vazia');
    model = data?.model_used ?? model;
    runs.push({
      id: i + 1,
      input,
      status: motivo ? 'error' : 'success',
      latency_ms: data?.latency_ms ?? Date.now() - inicio,
      tokens_used: data?.total_tokens ?? 0,
      cost_usd: motivo ? 0 : (data?.cost_usd ?? null),
      output: data?.response,
      error_message: motivo,
      error_type: data?.code === 'RATE_LIMITED' ? 'rate_limit' : undefined,
    });
    // Sem saldo ou sem cota, as próximas falhariam do mesmo jeito.
    if (data?.code === 'BUDGET_EXCEEDED' || data?.code === 'RATE_LIMITED') break;
  }
  return resumir(runs, 'real', model);
}
