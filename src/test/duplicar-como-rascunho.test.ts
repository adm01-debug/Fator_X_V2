import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockAgent = vi.hoisted(() => ({
  id: 'ag-1',
  name: 'Agente do banco',
  mission: 'missao do banco',
  persona: 'assistant',
  model: 'gpt-4o',
  avatar_emoji: '🤖',
  reasoning: 'react',
  status: 'active',
  version: 7,
  tags: ['x'],
  description: '',
  created_at: '2026-01-01T00:00:00Z',
}));

vi.mock('@/integrations/supabase/externalClient', () => {
  const cadeia = {
    select: () => cadeia,
    eq: () => cadeia,
    maybeSingle: () => Promise.resolve({ data: mockAgent, error: null }),
  };
  return { supabaseExternal: { from: () => cadeia } };
});

vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getUser: vi.fn() } } }));

import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { agentDraftKey } from '@/stores/agentBuilderHelpers';

beforeEach(() => {
  window.sessionStorage.clear();
  useAgentBuilderStore.getState().resetAgent();
});

describe('Duplicar como rascunho (tela de versoes -> Builder)', () => {
  it('aplica no Builder o conteudo gravado pela tela de versoes', async () => {
    window.sessionStorage.setItem(
      agentDraftKey('ag-1'),
      JSON.stringify({ model: 'deepseek-flash', mission: 'missao da v3', config: { tags: ['da-v3'] }, from_version: 3 }),
    );

    await useAgentBuilderStore.getState().loadAgentFromDB('ag-1');
    const agente = useAgentBuilderStore.getState().agent;

    expect(agente.model).toBe('deepseek-flash');
    expect(agente.mission).toBe('missao da v3');
    expect(agente.tags).toEqual(['da-v3']);
    expect(useAgentBuilderStore.getState().isDirty).toBe(true);
  });

  it('nao troca a identidade do agente em edicao', async () => {
    window.sessionStorage.setItem(
      agentDraftKey('ag-1'),
      JSON.stringify({ id: 'outro', version: 99, mission: 'x' }),
    );

    await useAgentBuilderStore.getState().loadAgentFromDB('ag-1');
    const agente = useAgentBuilderStore.getState().agent;

    expect(agente.id).toBe('ag-1');
    expect(agente.version).toBe(7);
  });

  it('consome o rascunho uma vez: recarregar nao reaplica', async () => {
    window.sessionStorage.setItem(agentDraftKey('ag-1'), JSON.stringify({ mission: 'da v3' }));

    await useAgentBuilderStore.getState().loadAgentFromDB('ag-1');
    expect(useAgentBuilderStore.getState().agent.mission).toBe('da v3');
    expect(window.sessionStorage.getItem(agentDraftKey('ag-1'))).toBeNull();

    await useAgentBuilderStore.getState().loadAgentFromDB('ag-1');
    expect(useAgentBuilderStore.getState().agent.mission).toBe('missao do banco');
    expect(useAgentBuilderStore.getState().isDirty).toBe(false);
  });

  it('rascunho corrompido nao derruba o Builder', async () => {
    window.sessionStorage.setItem(agentDraftKey('ag-1'), '{nao e json');

    await useAgentBuilderStore.getState().loadAgentFromDB('ag-1');
    const agente = useAgentBuilderStore.getState().agent;

    expect(agente.mission).toBe('missao do banco');
    expect(useAgentBuilderStore.getState().isDirty).toBe(false);
  });
});