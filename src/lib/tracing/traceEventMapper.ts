/**
 * Mapeia uma linha de `public.trace_events` para o formato que o
 * ObservabilityModule renderiza.
 *
 * `trace_events` tem apenas `id`, `session_trace_id`, `event_type`,
 * `data` (JSONB) e `created_at`. O trace de verdade vive em `data`, no shape
 * gravado por `exportToSupabase` (tracingExporters.ts): tokens, custo e
 * chamadas de ferramenta NAO existem como coluna - so podem ser derivados dos
 * `spans`. Ler `t.agent_id`/`t.total_tokens` na raiz da linha devolvia
 * `undefined` para tudo (tela zerada) e `status: 'ok'` nao existe no
 * STATUS_CONFIG do modulo.
 */
import type { SpanData, SpanKind } from './tracingTypes';

export type MappedTraceStatus = 'success' | 'error' | 'blocked' | 'running' | 'unknown';

export interface TraceToolCall {
  tool: string;
  input: unknown;
  output: unknown;
  latency_ms: number;
  success: boolean;
}

export interface TraceRecord {
  id: string;
  agent_id: string;
  session_id: string;
  user_input: string;
  final_output: string;
  context_retrieved: { source: string; chunk: string; score: number }[];
  memories_used: { type: string; content: string }[];
  total_tokens: number;
  total_cost: number;
  latency_ms: number;
  status: MappedTraceStatus;
  tool_calls: TraceToolCall[];
  guardrails_triggered: Record<string, unknown>[];
  error_details?: string;
  created_at: string;
}

function texto(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function numero(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function comoObjeto(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function traduzirStatus(value: unknown): MappedTraceStatus {
  switch (value) {
    case 'ok':
      return 'success';
    case 'error':
      return 'error';
    case 'running':
      return 'running';
    default:
      return 'unknown';
  }
}

function spansDe(data: Record<string, unknown>): SpanData[] {
  if (!Array.isArray(data.spans)) return [];
  return data.spans.filter(
    (sp) => typeof sp === 'object' && sp !== null,
  ) as unknown as SpanData[];
}

/**
 * Linha de `session_traces` com os seus `trace_events` embutidos — o registro que o gateway
 * grava a cada chamada, com agente, pergunta, resposta, tokens e custo em colunas próprias.
 */
export function mapSessionTrace(row: Record<string, unknown>): TraceRecord {
  const eventos = Array.isArray(row.trace_events) ? row.trace_events.map(comoObjeto) : [];
  const detalhes = eventos.map((e) => comoObjeto(e.data));
  const bloqueado = detalhes.some((d) => d.level === 'error' || d.level === 'critical');
  const guardrails = detalhes.flatMap((d) => (Array.isArray(d.guardrails) ? d.guardrails : []));
  return {
    ...mapTraceEvent({
      id: row.id,
      created_at: row.created_at,
      data: {
        agent_id: row.agent_id,
        session_id: row.session_id,
        duration_ms: row.latency_ms,
        status: bloqueado ? 'error' : 'ok',
        input: comoObjeto(row.input).message ?? row.input,
        output: comoObjeto(row.output).content ?? row.output,
      },
    }),
    total_tokens: numero(row.tokens_used),
    total_cost: numero(row.cost_usd),
    guardrails_triggered: guardrails.map((g) =>
      typeof g === 'string' ? { id: g, action: 'triggered', reason: g } : comoObjeto(g),
    ),
  };
}

export function mapTraceEvent(row: Record<string, unknown>): TraceRecord {
  const data = comoObjeto(row.data);
  const spans = spansDe(data);
  const raiz = spans.find((sp) => sp.parent_span_id === null) ?? spans[0];

  const porTipo = (kind: SpanKind) => spans.filter((sp) => sp.kind === kind);

  const toolCalls: TraceToolCall[] = porTipo('tool').map((sp) => ({
    tool: sp.name,
    input: sp.input ?? null,
    output: sp.output ?? null,
    latency_ms: numero(sp.duration_ms),
    success: sp.status === 'ok',
  }));

  // Mesma conta do exporter (tracingExporters.ts): tokens e custo somam todos os
  // spans, porque os atributos de uso ficam no span do modelo, nao no trace.
  const totalTokens = spans.reduce(
    (soma, sp) =>
      soma +
      numero(sp.attributes?.['gen_ai.usage.input_tokens']) +
      numero(sp.attributes?.['gen_ai.usage.output_tokens']),
    0,
  );
  const totalCost = spans.reduce((soma, sp) => soma + numero(sp.attributes?.['cost.usd']), 0);

  const detalheErro =
    typeof data.error === 'string'
      ? data.error
      : raiz && raiz.status === 'error' && raiz.status_message
        ? raiz.status_message
        : undefined;

  return {
    id: String(row.id ?? ''),
    agent_id: String(data.agent_id ?? ''),
    session_id: String(data.session_id ?? row.session_trace_id ?? ''),
    user_input: texto(raiz?.input ?? data.input),
    final_output: texto(raiz?.output ?? data.output),
    context_retrieved: porTipo('rag').map((sp) => ({
      source: sp.name,
      chunk: texto(sp.output),
      score: numero(sp.attributes?.['score']),
    })),
    memories_used: porTipo('memory').map((sp) => ({
      type: sp.name,
      content: texto(sp.output),
    })),
    total_tokens: totalTokens,
    total_cost: Number(totalCost.toFixed(6)),
    latency_ms: numero(data.duration_ms),
    status: traduzirStatus(data.status),
    tool_calls: toolCalls,
    guardrails_triggered: porTipo('guardrail').map((sp) => ({
      id: sp.span_id,
      action: sp.status,
      reason: sp.name,
    })),
    error_details: detalheErro,
    created_at: String(row.created_at ?? ''),
  };
}

/**
 * Linha de `public.agent_traces` — onde o gateway e os runtimes registram as execuções
 * do agente no servidor (os `trace_events` deles não carregam `agent_id` nem conteúdo).
 */
export function mapAgentTrace(row: Record<string, unknown>): TraceRecord {
  const input = comoObjeto(row.input);
  const output = comoObjeto(row.output);
  const metadata = comoObjeto(row.metadata);
  const event = String(row.event ?? '');
  const failed = row.level === 'error' || row.level === 'critical' || event === 'run_failed';
  const guardrails = Array.isArray(metadata.guardrails) ? metadata.guardrails : [];

  return {
    id: String(row.id ?? ''),
    agent_id: String(row.agent_id ?? ''),
    session_id: String(row.session_id ?? ''),
    user_input: texto(input.user_message ?? input.task ?? row.input),
    final_output: texto(output.content ?? output.answer ?? row.output),
    context_retrieved: [],
    memories_used: [],
    total_tokens: numero(row.tokens_used ?? metadata.total_tokens),
    total_cost: numero(row.cost_usd ?? metadata.total_cost_usd),
    latency_ms: numero(row.latency_ms ?? metadata.latency_ms),
    status: event.includes('block') ? 'blocked' : failed ? 'error' : 'success',
    tool_calls: [],
    guardrails_triggered: guardrails.map((g) =>
      typeof g === 'string' ? { reason: g } : comoObjeto(g),
    ),
    error_details: failed ? event : undefined,
    created_at: String(row.created_at ?? ''),
  };
}
