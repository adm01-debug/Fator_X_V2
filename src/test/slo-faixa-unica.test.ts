/**
 * Guarda da faixa unica de disponibilidade.
 *
 * O mesmo agente aparecia "Saudavel" no dashboard de SLO (meta 99%) e
 * "Critico" na tela de detalhe (meta 99,5%), porque existiam tres copias do
 * numero. Tudo deve sair de src/lib/slo/sloTargets.ts.
 */
import { describe, expect, it } from 'vitest';
import { SLO_TARGETS } from '@/lib/slo/sloTargets';
import { DEFAULT_SLO_TARGETS } from '@/hooks/useAgentSLOTargets';
import { buildSLOTargets, sloHealth } from '@/components/agents/detail/agentMetricsHelpers';

describe('faixa unica de disponibilidade', () => {
  it('metas do detalhe do agente batem com a fonte unica', () => {
    expect(DEFAULT_SLO_TARGETS.availability).toBe(SLO_TARGETS.successRatePct);
    expect(DEFAULT_SLO_TARGETS.p95).toBe(SLO_TARGETS.p95LatencyMs);
    expect(DEFAULT_SLO_TARGETS.p99).toBe(SLO_TARGETS.p99LatencyMs);
    expect(DEFAULT_SLO_TARGETS.errorBudget).toBe(SLO_TARGETS.errorBudgetPct);
  });

  it('buildSLOTargets nao fixa numero proprio', () => {
    const targets = buildSLOTargets({
      successRate: 99,
      errorRate: 1,
      p95: 2000,
      p99: 5000,
    } as never);
    const availability = targets.find((t) => t.label.startsWith('Disponibilidade'));
    expect(availability?.target).toBe(SLO_TARGETS.successRatePct);
  });

  it('99% de disponibilidade e saudavel, nao critico', () => {
    expect(sloHealth({ label: 'Disponibilidade', value: 99, target: 99, unit: '%' })).toBe(
      'healthy',
    );
  });
});
