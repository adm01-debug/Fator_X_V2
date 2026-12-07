/**
 * Etapa 239 do `docs/qa/04-PLANO.md` (achado HK-OPT-01) — o par que faltava de
 * `deleteAgent` depois da etapa 193.
 *
 * A etapa 193 fez a store ler `error` e lancar antes de mexer na memoria. Faltava
 * provar o que a etapa 239 pede: a lista e a trilha de auditoria **so** mudam
 * quando o banco aceitou. Os tres defeitos do achado original:
 *
 *   (a) `error` ignorado — coberto aqui pela rejeicao;
 *   (b) agente sai da lista mesmo com o banco recusando (some da tela, segue ativo);
 *   (c) auditoria registra exclusao que nao aconteceu.
 *
 * `agentsService.archiveAgent` trata o mesmo caso com outro sintoma (UPDATE que
 * nao afeta linha nenhuma "funciona" em silencio) — coberto no segundo bloco.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

const db = getSharedSupabaseMock('agent-builder-delete');

vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('agent-builder-delete').client };
});

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getUser: () => Promise.resolve({ data: { user: { id: 'u1' } } }) },
    from: () => ({ insert: () => Promise.resolve({ error: null }) }),
  },
}));

vi.mock('@/lib/agentService', () => ({ getWorkspaceId: vi.fn().mockResolvedValue('ws-1') }));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
// O store importa de `@/lib/auditService` — mockar `@/lib/audit` cobria nada e o
// teste só passava porque a auditoria real não é chamada quando o banco recusa.
// O store importa de `@/lib/auditService` — mockar `@/lib/audit` cobria nada e o
// teste só passava porque a auditoria real não é chamada quando o banco recusa.
// `vi.hoisted` porque o `vi.mock` é içado para cima do import do store.
const audit = vi.hoisted(() => ({
  agentDeleted: vi.fn(),
  agentUpdated: vi.fn(),
  agentCreated: vi.fn(),
}));
vi.mock('@/lib/auditService', () => ({ audit }));

import { useAgentBuilderStore } from '@/stores/agentBuilderStore';

describe('agentBuilderStore.deleteAgent — estado so muda quando o banco aceitou (etapa 239)', () => {
  beforeEach(() => {
    db.reset();
    vi.clearAllMocks();
    useAgentBuilderStore.setState({
      agent: { id: 'ag-1', name: 'Agente A' },
      savedAgents: [
        { id: 'ag-0', name: 'Outro' },
        { id: 'ag-1', name: 'Agente A' },
      ],
      savedSignal: 0,
    } as never);
  });

  it('UPDATE recusado: lanca, mantem o agente na lista e nao audita exclusao', async () => {
    db.setTableResult('agents', {
      data: null,
      error: { message: 'new row violates row-level security policy', code: '42501' },
    });

    await expect(useAgentBuilderStore.getState().deleteAgent('ag-1')).rejects.toMatchObject({
      code: '42501',
    });

    const depois = useAgentBuilderStore.getState();
    expect(depois.savedAgents.map((a) => a.id)).toEqual(['ag-0', 'ag-1']);
    expect(depois.savedSignal).toBe(0);
    expect(audit.agentDeleted).not.toHaveBeenCalled();
  });

  it('UPDATE aceito: tira da lista, avisa o cache e audita com o nome do agente', async () => {
    db.setTableResult('agents', { data: null, error: null });

    await useAgentBuilderStore.getState().deleteAgent('ag-1');

    const depois = useAgentBuilderStore.getState();
    expect(depois.savedAgents.map((a) => a.id)).toEqual(['ag-0']);
    expect(depois.savedSignal).toBe(1);
    expect(audit.agentDeleted).toHaveBeenCalledWith('ag-1', 'Agente A');
    expect(db.calls.eq).toHaveBeenCalledWith('id', 'ag-1');
  });
});

describe('agentsService.archiveAgent — UPDATE sem linha afetada vira erro (nao "funciona" em silencio)', () => {
  beforeEach(() => {
    db.reset();
    vi.clearAllMocks();
  });

  it('id inexistente ou fora do workspace: lanca em vez de dar por concluido', async () => {
    db.setTableResult('agents', { data: [], error: null });
    const { archiveAgent } = await import('@/services/agentsService');

    await expect(archiveAgent('fantasma')).rejects.toThrow(/não encontrado ou sem permissão/);
  });

  it('linha realmente arquivada: nao lanca', async () => {
    db.setTableResult('agents', { data: [{ id: 'ag-1' }], error: null });
    const { archiveAgent } = await import('@/services/agentsService');

    await expect(archiveAgent('ag-1')).resolves.toBeUndefined();
  });
});
