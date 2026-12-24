/**
 * Guarda dos helpers de SLO que existiam exportados sem nenhum consumidor.
 *
 * `buildSLOTargets` repetia, em números literais, a mesma politica de
 * `DEFAULT_SLO_TARGETS` (99,5% de disponibilidade, 1% de erro, p95 2000ms,
 * p99 5000ms). Duas copias da mesma regra divergem em silencio na primeira vez
 * que alguem ajusta so uma delas -- este teste prende a ligacao com a fonte.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_SLO_TARGETS } from '@/hooks/useAgentSLOTargets';
import {
  buildSLOTargets,
  sloHealth,
  type SLOMetrics,
} from '@/components/agents/detail/agentMetricsHelpers';

function metrics(over: Partial<SLOMetrics> = {}): SLOMetrics {
  return {
    totalTraces: 10,
    successCount: 10,
    errorCount: 0,
    warningCount: 0,
    successRate: 100,
    errorRate: 0,
    p50: 100,
    p95: 100,
    p99: 100,
    avgLatency: 100,
    avgCost: 0,
    totalTokens: 0,
    ...over,
  };
}

const targetOf = (slo: SLOMetrics, label: string) =>
  buildSLOTargets(slo).find((t) => t.label.startsWith(label))?.target;

describe('buildSLOTargets le a politica de DEFAULT_SLO_TARGETS', () => {
  it('usa os mesmos alvos que o painel ajustavel, sem copia literal', () => {
    const original = { ...DEFAULT_SLO_TARGETS };
    const slo = metrics();

    DEFAULT_SLO_TARGETS.availability = 97.25;
    DEFAULT_SLO_TARGETS.errorBudget = 2.5;
    DEFAULT_SLO_TARGETS.p95 = 1234;
    DEFAULT_SLO_TARGETS.p99 = 4321;

    try {
      expect(targetOf(slo, 'Disponibilidade')).toBe(97.25);
      expect(targetOf(slo, 'Taxa de erro')).toBe(2.5);
      expect(targetOf(slo, 'Latência p95')).toBe(1234);
      expect(targetOf(slo, 'Latência p99')).toBe(4321);
    } finally {
      Object.assign(DEFAULT_SLO_TARGETS, original);
    }
  });

  it('marca latencia e erro como "menor e melhor"', () => {
    const slo = buildSLOTargets(metrics());
    expect(slo.find((t) => t.label.startsWith('Latência p95'))?.inverted).toBe(true);
    expect(slo.find((t) => t.label.startsWith('Taxa de erro'))?.inverted).toBe(true);
    expect(slo.find((t) => t.label.startsWith('Disponibilidade'))?.inverted).toBeUndefined();
  });
});

describe('sloHealth define as faixas de status usadas pelo painel', () => {
  it('valor invertido (menor e melhor): dentro do alvo, ate 1,5x e acima', () => {
    const base = { label: 'p95', unit: 'ms', inverted: true, target: 2000 };
    expect(sloHealth({ ...base, value: 2000 })).toBe('healthy');
    expect(sloHealth({ ...base, value: 2001 })).toBe('warning');
    expect(sloHealth({ ...base, value: 3000 })).toBe('warning');
    expect(sloHealth({ ...base, value: 3001 })).toBe('critical');
  });

  it('valor normal (maior e melhor): no alvo, ate 99% dele e abaixo', () => {
    const base = { label: 'disponibilidade', unit: '%', target: 99 };
    expect(sloHealth({ ...base, value: 99 })).toBe('healthy');
    expect(sloHealth({ ...base, value: 98.9 })).toBe('warning');
    expect(sloHealth({ ...base, value: 98.01 })).toBe('warning');
    expect(sloHealth({ ...base, value: 97.99 })).toBe('critical');
  });
});
