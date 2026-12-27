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

  /** Agente que satura identidade, cérebro, memória, prompt, guardrails, testes e observabilidade. */
  const completo = {
    ...baseAgent,
    name: 'Agente',
    mission: 'missao',
    persona: 'persona',
    scope: 'x'.repeat(60),
    model: 'm',
    model_fallback: 'm2',
    reasoning: 'cot',
    memory_short_term: true,
    memory_episodic: true,
    memory_episodic_config: { audit_trail: true },
    memory_semantic: true,
    memory_semantic_config: { audit_trail: true },
    memory_consolidation: true,
    system_prompt: 'y'.repeat(201),
    prompt_techniques: [{ enabled: true }, { enabled: true }],
    few_shot_examples: [{}, {}],
    output_format: 'json',
    guardrails: ['Prompt Injection Detection', 'PII Redaction', 'c', 'd', 'e'].map((name) => ({
      name,
      enabled: true,
    })),
    test_cases: [{}, {}, {}],
    last_test_results: { accuracy: 95 },
    logging_enabled: true,
    alerting_enabled: true,
  } as unknown as AgentConfig;

  it('score completo classifica como production_ready', () => {
    const readiness = computeReadiness(completo);
    expect(readiness.total).toBeGreaterThanOrEqual(PRODUCTION_READY_THRESHOLD);
    expect(readiness.maturity_level).toBe('production_ready');
    expect(readiness.blockers).toEqual([]);
  });

  it('sem testes nem detecção de injeção, cai para staging e diz o que bloqueia', () => {
    const readiness = computeReadiness({
      ...completo,
      guardrails: [],
      test_cases: [],
      last_test_results: undefined,
    } as unknown as AgentConfig);
    expect(readiness.total).toBeLessThan(PRODUCTION_READY_THRESHOLD);
    expect(readiness.maturity_level).not.toBe('production_ready');
    expect(readiness.blockers).toHaveLength(2);
    expect(readiness.blockers.join()).toMatch(/Prompt Injection[\s\S]*cenário de teste/);
  });
});
