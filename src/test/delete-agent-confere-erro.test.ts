/**
 * Etapa 193 do `docs/qa/04-PLANO.md` (achado D-11) — `deleteAgent` arquivava sem
 * conferir se gravou.
 *
 * O `await` do UPDATE não lia `error`. Se a policy `user_id = auth.uid()` recusasse
 * o UPDATE, o agente saía da lista mesmo assim e a auditoria gravava uma exclusão
 * que nunca houve. O que se tranca aqui: com erro, a lista e a trilha **não** mudam
 * e a exceção sobe para quem chamou.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const updateResult = vi.fn();
const agentDeleted = vi.fn();

vi.mock('@/lib/agentService', () => ({ getWorkspaceId: () => Promise.resolve('ws-1') }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }));
vi.mock('@/lib/auditService', () => ({
  audit: {
    agentDeleted: (...a: unknown[]) => agentDeleted(...a),
    agentUpdated: vi.fn(),
    agentCreated: vi.fn(),
  },
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) } },
}));
vi.mock('@/integrations/supabase/externalClient', () => {
  const api: Record<string, unknown> = {};
  const self = () => api;
  api.from = () => api;
  api.select = self;
  const filtro = { eq: () => updateResult() };
  api.update = () => filtro;
  api.order = self;
  api.delete = self;
  return { supabaseExternal: api };
});

import { useAgentBuilderStore } from '@/stores/agentBuilderStore';

const AGENTE = { id: 'ag-1', name: 'Agente A' };

beforeEach(() => {
  vi.clearAllMocks();
  useAgentBuilderStore.setState({ savedAgents: [AGENTE] } as never);
});

describe('agentBuilderStore.deleteAgent — confere o resultado antes de agir', () => {
  it('com erro do banco, lança e mantém o agente na lista e a auditoria limpa', async () => {
    updateResult.mockResolvedValue({ data: null, error: { message: 'permission denied' } });

    await expect(useAgentBuilderStore.getState().deleteAgent('ag-1')).rejects.toThrow(
      'permission denied',
    );

    expect(useAgentBuilderStore.getState().savedAgents.map((a) => a.id)).toEqual(['ag-1']);
    expect(agentDeleted).not.toHaveBeenCalled();
  });

  it('sem erro, arquiva, retira da lista e audita', async () => {
    updateResult.mockResolvedValue({ data: null, error: null });

    await useAgentBuilderStore.getState().deleteAgent('ag-1');

    expect(useAgentBuilderStore.getState().savedAgents).toHaveLength(0);
    expect(agentDeleted).toHaveBeenCalledWith('ag-1', 'Agente A');
  });
});
