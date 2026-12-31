/**
 * A simulação chamava sempre o mesmo modelo, qualquer que fosse o do agente:
 * o resultado não dizia nada sobre o agente que vai para produção.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    auth: { getSession: () => Promise.resolve({ data: { session: null } }) },
  },
}));
vi.mock('@/services/agentPromptSimulationService', () => ({
  fetchAgentPromptContext: () =>
    Promise.resolve({
      id: 'a1',
      persona: 'assistant',
      model: 'claude-sonnet-4-6',
      systemPrompt: 'Atenda bem.',
      skills: [],
    }),
}));

import { runSimulation } from '@/services/agentSimulationRunService';

describe('runSimulation', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('chama o llm-gateway com o modelo configurado no agente', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ content: '{"satisfaction": 70}', model: 'deepseek-flash' }),
    });
    vi.stubGlobal('fetch', fetchSpy);

    const [resultado] = await runSimulation('a1', '', 1);

    const enviado = JSON.parse(fetchSpy.mock.calls[0][1].body as string) as { model: string };
    expect(enviado.model).toBe('claude-sonnet-4-6');
    // O gateway pode trocar o modelo: o resultado guarda o que de fato respondeu.
    expect(resultado.model).toBe('deepseek-flash');
  });
});
