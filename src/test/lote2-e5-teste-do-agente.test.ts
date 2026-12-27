/** "Testar agente" chama o agente de verdade (D1-A03): nada sorteado, falha com o motivo. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ invoke: vi.fn(), prompt: 'Você vende brindes.' }));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke: h.invoke } },
}));
vi.mock('@/services/agentPromptSimulationService', () => ({
  fetchAgentPromptContext: async () => ({
    systemPrompt: h.prompt,
    model: 'gpt-4o',
    skills: [{ name: 'Preço' }],
  }),
}));

import { simulateAgentRun, testarAgenteDeVerdade } from '@/services/agentTestSimulationService';

const resposta = (data: unknown) => ({ data, error: null });

beforeEach(() => {
  h.invoke.mockReset();
  h.prompt = 'Você vende brindes.';
});

describe('testarAgenteDeVerdade', () => {
  it('manda o prompt e as skills do agente e mostra o que ele respondeu e gastou', async () => {
    h.invoke.mockResolvedValue(
      resposta({ response: 'Prazo de 10 dias', latency_ms: 800, total_tokens: 40, cost_usd: 0.02, model_used: 'deepseek-flash' }), // prettier-ignore
    );
    const r = await testarAgenteDeVerdade('a1', 3, { customInput: 'Qual o prazo?' });
    expect(h.invoke).toHaveBeenCalledTimes(3);
    expect(h.invoke.mock.calls[0]).toEqual([
      'quick-agent-test',
      { body: { system_prompt: 'Você vende brindes.', user_message: 'Qual o prazo?', model: 'gpt-4o', skills: [{ name: 'Preço' }] } }, // prettier-ignore
    ]);
    expect(r).toMatchObject({ modo: 'real', passed: 3, totalTokens: 120, model: 'deepseek-flash' });
    expect(r.totalCost).toBeCloseTo(0.06);
    expect(r.runs[0].output).toBe('Prazo de 10 dias');
  });

  it('recusa e resposta vazia contam como falha, e sem saldo o teste para', async () => {
    h.invoke
      .mockResolvedValueOnce(resposta({ response: '  ' }))
      .mockResolvedValueOnce(resposta({ error: 'Orçamento esgotado', code: 'BUDGET_EXCEEDED' }));
    const r = await testarAgenteDeVerdade('a1', 5);
    expect(r).toMatchObject({ total: 2, passed: 0, failed: 2 });
    expect(r.runs.map((x) => x.error_message)).toEqual(['Resposta vazia', 'Orçamento esgotado']);
  });

  it('agente sem prompt não gasta chamada', async () => {
    h.prompt = '';
    await expect(testarAgenteDeVerdade('a1', 1)).rejects.toThrow(/prompt/);
    expect(h.invoke).not.toHaveBeenCalled();
  });
});

it('a estimativa se identifica como estimativa', () => {
  expect(simulateAgentRun({ id: 'a', name: 'A', model: 'gpt-4o' }, [], 10).modo).toBe('estimativa');
});
