import { describe, expect, it } from 'vitest';
import { mapTraceEvent } from '@/lib/tracing/traceEventMapper';

/**
 * Payload real de `trace_events.data`, com o mesmo shape que
 * `exportToSupabase` (src/lib/tracing/tracingExporters.ts) grava.
 */
function linhaTraceCompleto() {
  return {
    id: 'evt-1',
    session_trace_id: 'sess-trace-1',
    event_type: 'trace_complete',
    created_at: '2026-12-13T12:00:00.000Z',
    data: {
      trace_id: 'trace-1',
      agent_id: 'agent-7',
      session_id: 'sess-1',
      workflow_id: null,
      duration_ms: 900,
      status: 'ok',
      span_count: 3,
      spans: [
        {
          span_id: 'sp-root',
          parent_span_id: null,
          trace_id: 'trace-1',
          name: 'agent.run',
          kind: 'agent',
          start_time: 0,
          end_time: 900,
          duration_ms: 900,
          status: 'ok',
          input: { pergunta: 'quanto custa o caneco?' },
          output: { resposta: 'R$ 12,00' },
          attributes: { 'cost.usd': 0.0035 },
          events: [],
        },
        {
          span_id: 'sp-tool',
          parent_span_id: 'sp-root',
          trace_id: 'trace-1',
          name: 'buscar_produto',
          kind: 'tool',
          start_time: 100,
          end_time: 220,
          duration_ms: 120,
          status: 'ok',
          input: { sku: 'CZ-1' },
          output: { preco: 12 },
          attributes: {},
          events: [],
        },
        {
          span_id: 'sp-llm',
          parent_span_id: 'sp-root',
          trace_id: 'trace-1',
          name: 'chat.completions',
          kind: 'llm',
          start_time: 220,
          end_time: 900,
          duration_ms: 680,
          status: 'ok',
          attributes: {
            'gen_ai.usage.input_tokens': 1200,
            'gen_ai.usage.output_tokens': 300,
          },
          events: [],
        },
      ],
    },
  };
}

describe('mapTraceEvent', () => {
  it('le o trace de dentro de data, nao da raiz da linha', () => {
    const trace = mapTraceEvent(linhaTraceCompleto());

    expect(trace.agent_id).toBe('agent-7');
    expect(trace.session_id).toBe('sess-1');
    expect(trace.user_input).toBe('{"pergunta":"quanto custa o caneco?"}');
    expect(trace.final_output).toBe('{"resposta":"R$ 12,00"}');
    expect(trace.latency_ms).toBe(900);
  });

  it('normaliza status ok para success (valor que o STATUS_CONFIG do modulo conhece)', () => {
    expect(mapTraceEvent(linhaTraceCompleto()).status).toBe('success');
  });

  it('deriva chamadas de ferramenta dos spans kind=tool', () => {
    const trace = mapTraceEvent(linhaTraceCompleto());

    expect(trace.tool_calls).toHaveLength(1);
    expect(trace.tool_calls[0]).toMatchObject({
      tool: 'buscar_produto',
      latency_ms: 120,
      success: true,
    });
    expect(trace.tool_calls[0].input).toEqual({ sku: 'CZ-1' });
  });

  it('marca ferramenta com erro como nao sucedida', () => {
    const linha = linhaTraceCompleto();
    const spans = linha.data.spans as Array<Record<string, unknown>>;
    spans[1].status = 'error';

    expect(mapTraceEvent(linha).tool_calls[0].success).toBe(false);
  });

  it('soma tokens e custo dos spans (nao existem como coluna em trace_events)', () => {
    const trace = mapTraceEvent(linhaTraceCompleto());

    expect(trace.total_tokens).toBe(1500);
    expect(trace.total_cost).toBe(0.0035);
  });

  it('nao quebra com linha de alerta de custo (sem spans nem status)', () => {
    const trace = mapTraceEvent({
      id: 'evt-2',
      session_trace_id: null,
      event_type: 'high_cost_usage',
      created_at: '2026-12-13T12:00:00.000Z',
      data: { cost_usd: 2.5, reason: 'acima do limite' },
    });

    expect(trace.status).toBe('unknown');
    expect(trace.tool_calls).toEqual([]);
    expect(trace.total_tokens).toBe(0);
    expect(trace.user_input).toBe('');
  });

  it('nao quebra quando data vem nulo', () => {
    const trace = mapTraceEvent({
      id: 'evt-3',
      session_trace_id: null,
      event_type: 'trace_complete',
      created_at: '2026-12-13T12:00:00.000Z',
      data: null,
    });

    expect(trace.status).toBe('unknown');
    expect(trace.agent_id).toBe('');
  });
});
