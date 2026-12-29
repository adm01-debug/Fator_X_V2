import { describe, expect, it } from 'vitest';
import { computeMetric } from '@/lib/alertMetrics';
import { evaluateRule, type AlertRule } from '@/services/alertRulesService';
import type { AgentTraceRow } from '@/services/agentTracesService';

/** Trace minima: so o que o calculo de metrica le. */
function trace(id: string, extra: Partial<AgentTraceRow> = {}): AgentTraceRow {
  return {
    id,
    created_at: new Date().toISOString(),
    level: 'info',
    event: 'llm.call',
    latency_ms: 100,
    cost_usd: 0.01,
    metadata: {},
    ...extra,
  } as AgentTraceRow;
}

const regra: AlertRule = {
  id: 'r1',
  name: 'Memoria',
  metric: 'memory_mb',
  aggregation: 'max',
  operator: '>',
  threshold: 800,
  window_minutes: 60,
  channels: [],
  is_enabled: true,
  agent_id: 'a1',
} as AlertRule;

describe('metrica de memoria nao e inventada', () => {
  it('sem metadata.memory_mb nao ha valor', () => {
    const valor = computeMetric('memory_mb', 'max', [trace('t1'), trace('t2')]);
    expect(valor).toBeNull();
  });

  it('a regra nao dispara sem medicao e diz que falta medir', () => {
    const avaliacao = evaluateRule(regra, [trace('t1')]);
    expect(avaliacao.value).toBeNull();
    expect(avaliacao.triggers).toBe(false);
    expect(avaliacao.formatted).toBe('sem medi\u00e7\u00e3o');
  });

  it('com memoria medida o alerta volta a funcionar', () => {
    const valor = computeMetric('memory_mb', 'max', [
      trace('t1', { metadata: { memory_mb: 900 } }),
    ]);
    expect(valor).toBe(900);
    expect(evaluateRule(regra, [trace('t1', { metadata: { memory_mb: 900 } })]).triggers).toBe(true);
  });
});
