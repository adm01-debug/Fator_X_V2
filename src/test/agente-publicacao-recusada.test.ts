/**
 * Comportamento da tela de publicacao (E131): o gatilho do banco recusa a
 * publicacao sem aprovacao com zero linhas alteradas e o PostgREST nao devolve
 * erro. A tela tem de dizer que nao aplicou em vez de anunciar "Salvo".
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const getWorkspaceId = vi.fn();
const update = vi.fn();
const insert = vi.fn();
const toastError = vi.fn();
const isPublished = (s: unknown) => s === 'production' || s === 'active' || s === 'monitoring';
let linhaAtual: Record<string, unknown> | null = null;
let recusarStatus = false;
let inserirRecusado = false;

let tabela = '';
let campoPedido = '*';
let erroDeOperacao: { message: string } | null = null;
let erroUpdate: { message: string } | null = null;

function cadeia(t: string) {
  const api: Record<string, unknown> = {};
  const self = () => api;
  api.select = (col?: string) => {
    campoPedido = col ?? '*';
    return api;
  };
  api.eq = self;
  api.upsert = self;
  api.order = self;
  api.update = (row: Record<string, unknown>) => {
    if (t === 'agents') {
      update(row);
      if (linhaAtual && 'status' in row) erroUpdate = null;
      if (linhaAtual && 'status' in row) {
        if (isPublished(row.status) && recusarStatus && !isPublished(linhaAtual.status)) {
          // o gatilho devolve NULL: nada gravado
        } else {
          linhaAtual = { ...linhaAtual, ...row };
        }
      }
    }
    return api;
  };
  api.insert = (row: Record<string, unknown>) => {
    if (t === 'agents') insert(row);
    return api;
  };
  api.maybeSingle = () => {
    if (t !== 'agents') return Promise.resolve({ data: null, error: null });
    if (campoPedido === 'status') return Promise.resolve({ data: { status: linhaAtual?.status ?? null }, error: null });
    if (campoPedido === 'name, mission') {
      return Promise.resolve({ data: { name: linhaAtual?.name ?? null, mission: linhaAtual?.mission ?? null }, error: null });
    }
    return Promise.resolve({ data: linhaAtual, error: erroDeOperacao });
  };
  api.single = () => {
    if (t === 'agents' && inserirRecusado) return Promise.resolve({ data: null, error: { message: 'violates row-level security' } });
    if (t === 'agents' && insert.length > 0) {
      linhaAtual = { id: 'ag-novo', workspace_id: 'ws-chamador', status: insert[insert.length - 1].status };
      return Promise.resolve({ data: { id: 'ag-novo', workspace_id: 'ws-chamador' }, error: null });
    }
    return Promise.resolve({ data: { id: 'ag-novo', workspace_id: 'ws-chamador' }, error: null });
  };
  api.then = (a: ((v: unknown) => unknown) | undefined, b?: ((e: unknown) => unknown) | undefined) => {
    let result: unknown = { data: null, error: null };
    if (t === 'agents') {
      if (inserirRecusado && insert.length > 0) result = { data: null, error: { message: 'new row violates row-level security policy for table "agents"' } };
      else if (update.length > 0) result = { data: null, error: erroUpdate };
      else result = { data: null, error: erroDeOperacao };
    }
    return Promise.resolve(result).then(a, b);
  };
  return api;
}

vi.mock('@/lib/agentService', () => ({ getWorkspaceId: () => getWorkspaceId() }));
vi.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => toastError(...a), success: vi.fn(), warning: vi.fn() } }));
vi.mock('@/lib/auditService', () => ({
  audit: { agentUpdated: vi.fn(), agentCreated: vi.fn(), agentDeleted: vi.fn() },
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } } }) } },
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: () => Promise.resolve({ data: { user: { id: 'user-1' } }, error: null }) } },
}));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { from: (t: string) => cadeia(t) },
}));
vi.mock('@/services/agentDraftVersionsService', () => ({ saveDraftVersion: vi.fn(), listDraftVersions: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { PUBLISH_APPROVAL_MESSAGE, PUBLISH_NOT_APPLIED_MESSAGE } from '@/lib/agentAtivacao';

const agenteBase = {
  name: 'Agente de teste',
  mission: 'missao',
  persona: 'analyst',
  model: 'gemini-2.5-pro',
  avatar_emoji: 'x',
  reasoning: 'cot',
  status: 'draft',
  version: 1,
  tags: [],
  tools: [],
};

beforeEach(() => {
  update.mockClear();
  insert.mockClear();
  toastError.mockClear();
  campoPedido = '*';
  linhaAtual = null;
  recusarStatus = false;
  inserirRecusado = false;
  erroDeOperacao = null;
  erroUpdate = null;
  getWorkspaceId.mockReset();
  getWorkspaceId.mockResolvedValue('ws-chamador');
});

describe('builder — publicacao recusada sem aprovacao', () => {
  it('UPDATE draft->production recusado: avisa, mantem rascunho, nao anuncia salvo e nao grava versao', async () => {
    recusarStatus = true;
    linhaAtual = { id: 'ag-1', version: 1, workspace_id: 'ws-1', status: 'draft', name: agenteBase.name, mission: 'missao' };
    useAgentBuilderStore.setState({
      agent: { ...agenteBase, id: 'ag-1', status: 'production' } as never,
      isSaving: false,
      saveBlocked: undefined,
      isDirty: true,
      lastSaved: '10:00',
      savedSignal: 0,
    });

    await useAgentBuilderStore.getState().saveAgent();

    expect(update).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith(PUBLISH_APPROVAL_MESSAGE);
    const s = useAgentBuilderStore.getState();
    expect(s.agent.status).toBe('draft');
    expect(s.saveBlocked).toBe(PUBLISH_NOT_APPLIED_MESSAGE);
    expect(s.isDirty).toBe(true);
    expect(s.lastSaved).toBeUndefined();
    expect(s.savedSignal).toBe(0);
    expect(update.mock.calls.filter((c) => (c[0] as Record<string, unknown>).agent_id !== undefined)).toHaveLength(0);
  });

  it('admin publicando (banco grava): salva normal e limpa o aviso', async () => {
    linhaAtual = { id: 'ag-1', version: 1, workspace_id: 'ws-1', status: 'draft', name: agenteBase.name, mission: 'missao' };
    useAgentBuilderStore.setState({
      agent: { ...agenteBase, id: 'ag-1', status: 'production' } as never,
      isDirty: true,
      saveBlocked: PUBLISH_NOT_APPLIED_MESSAGE,
    });

    await useAgentBuilderStore.getState().saveAgent();

    expect(toastError).not.toHaveBeenCalled();
    const s = useAgentBuilderStore.getState();
    expect(s.saveBlocked).toBeUndefined();
    expect(s.isDirty).toBe(false);
    expect(s.lastSaved).toBeTruthy();
  });

  it('edicao comum sem tocar status: salva sem leitura extra', async () => {
    linhaAtual = { id: 'ag-1', version: 1, workspace_id: 'ws-1', status: 'draft', name: 'Antigo', mission: 'missao' };
    useAgentBuilderStore.setState({ agent: { ...agenteBase, id: 'ag-1', name: 'Novo nome' } as never, isDirty: true });

    await useAgentBuilderStore.getState().saveAgent();

    expect(toastError).not.toHaveBeenCalled();
    expect(useAgentBuilderStore.getState().isDirty).toBe(false);
  });

  it('INSERT ja publicado recusado: avisa e nao anuncia salvo', async () => {
    inserirRecusado = true;
    useAgentBuilderStore.setState({
      agent: { ...agenteBase, status: 'production' } as never,
      isDirty: true,
      lastSaved: '10:00',
      saveBlocked: undefined,
    });

    await useAgentBuilderStore.getState().saveAgent();

    expect(insert).toHaveBeenCalledTimes(1);
    expect(toastError).toHaveBeenCalledWith(PUBLISH_APPROVAL_MESSAGE);
    const s = useAgentBuilderStore.getState();
    expect(s.saveBlocked).toBe(PUBLISH_NOT_APPLIED_MESSAGE);
    expect(s.isDirty).toBe(true);
    expect(s.lastSaved).toBeUndefined();
  });
});