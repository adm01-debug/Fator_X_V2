/**
 * Politica de ferramenta NOVA precisa gravar.
 *
 * O indice `ux_tool_policies_agent_nome` e parcial e por expressao; o
 * `onConflict` do PostgREST so aceita nomes de coluna, entao o `upsert` antigo
 * era recusado. E a RLS de insert exige `workspace_id` e `user_id`, que nao tem
 * default no banco. O mock abaixo recusa os dois casos.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock('@/lib/agentService', () => ({ getWorkspaceId: vi.fn().mockResolvedValue('ws-chamador') }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/audit', () => ({
  audit: { agentUpdated: vi.fn(), agentCreated: vi.fn(), agentDeleted: vi.fn() },
}));

type Linha = Record<string, unknown>;

const estado = vi.hoisted(() => ({
  politicas: [] as Array<{ id: string }>,
  inseridas: [] as Array<Record<string, unknown>>,
  atualizadas: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/integrations/supabase/externalClient', () => {
  const resposta = (data: unknown, error: unknown = null) => {
    const p: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'is', 'order', 'limit']) p[m] = () => p;
    p.maybeSingle = () => Promise.resolve({ data, error });
    p.single = () => Promise.resolve({ data, error });
    p.then = (ok: (v: unknown) => unknown, falha?: (e: unknown) => unknown) =>
      Promise.resolve({ data, error }).then(ok, falha);
    return p;
  };
  const from = (tabela: string) => {
    if (tabela !== 'tool_policies') {
      const linha = { id: 'ag-1', version: 1, workspace_id: 'ws-do-agente' };
      return {
        select: () => resposta(linha),
        insert: () => resposta(linha),
        // O UPDATE condicionado à versão devolve a linha gravada.
        update: () => resposta([{ id: 'ag-1' }]),
      };
    }
    return {
      select: () => resposta(estado.politicas),
      insert: (row: Linha) => {
        if (!row.workspace_id || !row.user_id) {
          return resposta(null, { message: 'violates row-level security policy' });
        }
        estado.inseridas.push(row);
        return resposta(null);
      },
      update: (row: Linha) => {
        estado.atualizadas.push(row);
        return resposta(null);
      },
      upsert: () => resposta(null, { message: 'column "(config->>\'name\')" does not exist' }),
    };
  };
  return { supabaseExternal: { from } };
});

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }) } },
}));

import { toast } from 'sonner';
import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { DEFAULT_AGENT } from '@/data/agentBuilderData';

const ferramenta = {
  id: 't1',
  name: 'busca_web',
  category: 'search',
  enabled: true,
  permission_level: 'read',
  requires_approval: false,
  max_calls_per_session: 5,
};

beforeEach(() => {
  vi.clearAllMocks();
  estado.politicas = [];
  estado.inseridas = [];
  estado.atualizadas = [];
  useAgentBuilderStore.setState({
    agent: { ...DEFAULT_AGENT, id: 'ag-1', name: 'Agente A', version: 1, tools: [ferramenta] },
  } as never);
});

describe('agent-builder — política de ferramenta', () => {
  it('ferramenta nova é inserida com o workspace do agente e o usuário', async () => {
    await useAgentBuilderStore.getState().saveAgent();

    expect(estado.inseridas).toEqual([
      expect.objectContaining({
        agent_id: 'ag-1',
        workspace_id: 'ws-do-agente',
        user_id: 'u1',
        config: expect.objectContaining({ name: 'busca_web' }),
      }),
    ]);
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it('ferramenta já gravada é atualizada sem trocar o dono da linha', async () => {
    estado.politicas = [{ id: 'pol-1' }];

    await useAgentBuilderStore.getState().saveAgent();

    expect(estado.inseridas).toEqual([]);
    expect(estado.atualizadas).toHaveLength(1);
    expect(estado.atualizadas[0]).not.toHaveProperty('workspace_id');
    expect(estado.atualizadas[0]).not.toHaveProperty('user_id');
  });
});
