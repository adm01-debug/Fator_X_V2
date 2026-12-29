/**
 * Etapa 083 (DATA-02), caminho 2 — o botão "Salvar" do builder.
 *
 * Dois comportamentos que precisam valer juntos, e que se contradizem se um for
 * implementado sem o outro:
 *
 * 1. **Criação** tem de gravar o workspace resolvido, nunca nulo.
 * 2. **Atualização** NÃO pode mandar `workspace_id`. `getWorkspaceId()` devolve o
 *    workspace ATIVO do chamador, e o agente aberto no builder pode pertencer a
 *    outro: mandar a coluna num UPDATE moveria o agente de inquilino em silêncio —
 *    pior que o defeito que a etapa fecha. A lista do builder não filtra por
 *    workspace, então esse cenário é alcançável pela própria UI.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const getWorkspaceId = vi.fn();
const chamadas: { update: Record<string, unknown>[]; insert: Record<string, unknown>[] } = {
  update: [],
  insert: [],
};
let linhaAtual: Record<string, unknown> | null = null;

vi.mock('@/lib/agentService', () => ({ getWorkspaceId: () => getWorkspaceId() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/auditService', () => ({
  audit: { agentUpdated: vi.fn(), agentCreated: vi.fn() },
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) },
  },
}));
vi.mock('@/integrations/supabase/externalClient', () => {
  const cadeia = (tabela: string) => {
    const api: Record<string, unknown> = {};
    const self = () => api;
    api.select = self;
    api.eq = self;
    api.is = self;
    api.upsert = self;
    api.update = (row: Record<string, unknown>) => {
      if (tabela === 'agents') chamadas.update.push(row);
      return api;
    };
    api.insert = (row: Record<string, unknown>) => {
      if (tabela === 'agents') chamadas.insert.push(row);
      return api;
    };
    api.maybeSingle = () => Promise.resolve({ data: linhaAtual, error: null });
    api.single = () =>
      Promise.resolve({ data: { id: 'ag-novo', workspace_id: 'ws-chamador' }, error: null });
    api.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: [{ id: 'ag-1' }], error: null }).then(resolve);
    return api;
  };
  return { supabaseExternal: { from: (tabela: string) => cadeia(tabela) } };
});

import { useAgentBuilderStore } from '@/stores/agentBuilderStore';

const agenteBase = {
  name: 'Agente de teste',
  mission: 'missão',
  persona: 'analyst',
  model: 'google/gemini-2.5-flash',
  avatar_emoji: '🤖',
  reasoning: 'cot',
  status: 'draft',
  version: 1,
  tags: [],
  tools: [],
};

beforeEach(() => {
  chamadas.update = [];
  chamadas.insert = [];
  linhaAtual = null;
  getWorkspaceId.mockReset();
  getWorkspaceId.mockResolvedValue('ws-chamador');
});

describe('builder — salvar agente', () => {
  it('na criação, grava o workspace resolvido e nunca nulo', async () => {
    useAgentBuilderStore.setState({ agent: { ...agenteBase } as never });

    await useAgentBuilderStore.getState().saveAgent();

    expect(chamadas.insert).toHaveLength(1);
    expect(chamadas.insert[0].workspace_id).toBe('ws-chamador');
  });

  it('na atualização, NÃO manda workspace_id — não move o agente de inquilino', async () => {
    // Agente que vive em outro workspace, aberto no builder pelo criador.
    linhaAtual = { id: 'ag-1', version: 1, workspace_id: 'ws-do-agente' };
    useAgentBuilderStore.setState({ agent: { ...agenteBase, id: 'ag-1' } as never });

    await useAgentBuilderStore.getState().saveAgent();

    expect(chamadas.update).toHaveLength(1);
    expect(chamadas.update[0]).not.toHaveProperty('workspace_id');
    expect(chamadas.insert).toHaveLength(0);
  });

  it('sem workspace resolvível, não grava nada', async () => {
    getWorkspaceId.mockRejectedValue(new Error('sem workspace'));
    useAgentBuilderStore.setState({ agent: { ...agenteBase } as never });

    await useAgentBuilderStore.getState().saveAgent();

    expect(chamadas.insert).toHaveLength(0);
    expect(chamadas.update).toHaveLength(0);
  });
});
