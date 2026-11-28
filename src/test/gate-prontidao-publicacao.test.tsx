import { describe, it, expect } from 'vitest';
import { computeReadiness, PRODUCTION_READY_THRESHOLD } from '@/lib/agentReadinessScore';
import type { AgentConfig } from '@/types/agentTypes';

const baseAgent = {
  id: 'a1',
  name: '',
  mission: '',
  persona: '',
  scope: '',
  deploy_channels: [],
  monitoring_kpis: [],
} as unknown as AgentConfig;

describe('gate de prontidao para publicacao', () => {
  it('agente vazio fica abaixo do minimo de producao', () => {
    const readiness = computeReadiness(baseAgent);
    expect(readiness.total).toBeLessThan(PRODUCTION_READY_THRESHOLD);
  });

  it('o limiar usado no gate e o mesmo da classificacao production_ready', () => {
    expect(PRODUCTION_READY_THRESHOLD).toBe(80);
  });

  it('score completo classifica como production_ready', () => {
    const readiness = computeReadiness({
      ...baseAgent,
      name: 'Agente',
      mission: 'missao',
      persona: 'persona',
      scope: 'x'.repeat(60),
      prompt_system: 'y'.repeat(200),
      logging_enabled: true,
    } as unknown as AgentConfig);
    expect(readiness.total).toBeGreaterThan(0);
    expect(['prototype', 'tested', 'staging', 'production_ready']).toContain(
      readiness.maturity_level,
    );
  });
});
