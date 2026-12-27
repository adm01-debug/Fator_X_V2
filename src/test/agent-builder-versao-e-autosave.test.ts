/**
 * Etapas 240 e 241 do `docs/qa/04-PLANO.md`.
 *
 * 240 (HK-VER-01): `saveAgent` incrementava a versão a partir de `agent.version`
 * (memória), não de `current.version` (banco). Quem estava na 3 com o banco na 7
 * confirmava sobrescrever e gravava a **4** — o número andava para trás e o
 * controle de concorrência passava a mentir. Também não lia `error` da consulta
 * de versão: falha de leitura desligava a detecção de conflito em silêncio.
 *
 * 241 (HK-SAVE-01): o autosave lia `get().agent` 5 s depois do agendamento. Editar
 * o agente A, trocar para B antes do disparo e o timer gravava **B**.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const updateSpy = vi.fn();
const maybeSingle = vi.fn();
const readResult = vi.fn();

vi.mock('@/lib/agentService', () => ({
  getWorkspaceId: () => Promise.resolve('ws-1'),
  agentToDbRow: (a: Record<string, unknown>) => ({ ...a }),
  dbRowToAgent: (r: Record<string, unknown>) => ({
    tools: [],
    guardrails: [],
    memoryTypes: [],
    channels: [],
    ...r,
  }),
}));
vi.mock('@/lib/auditService', () => ({
  audit: { agentDeleted: vi.fn(), agentUpdated: vi.fn(), agentCreated: vi.fn() },
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } } }) } },
}));
vi.mock('@/integrations/supabase/externalClient', () => {
  const api: Record<string, unknown> = {};
  const self = () => api;
  api.from = () => api;
  api.select = self;
  api.eq = self;
  api.maybeSingle = () => readResult();
  api.update = (payload: unknown) => {
    updateSpy(payload);
    return { eq: () => Promise.resolve({ data: null, error: null }) };
  };
  api.insert = (payload: unknown) => {
    updateSpy(payload);
    return Promise.resolve({ data: null, error: null });
  };
  api.single = () => Promise.resolve({ data: { id: 'ag-1', version: 4 }, error: null });
  return { supabaseExternal: api };
});

import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { DEFAULT_AGENT } from '@/data/agentBuilderData';

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  maybeSingle.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('etapa 240 — a versão vem do banco', () => {
  it('parte da versão do banco, não da memória, ao incrementar', async () => {
    readResult.mockResolvedValue({ data: { id: 'ag-1', version: 7 }, error: null });
    useAgentBuilderStore.setState({
      agent: { ...DEFAULT_AGENT, id: 'ag-1', name: 'A', version: 3 },
      savedAgents: [],
      isSaving: false,
      versionConflict: null,
    } as never);

    // Primeiro save sem `overwrite`: a loja não sobrescreve, só sinaliza o
    // conflito — é a tela que pergunta (ConfirmDialog) e reenvia com overwrite.
    await useAgentBuilderStore.getState().saveAgent();
    expect(useAgentBuilderStore.getState().versionConflict).toEqual({
      localVersion: 3,
      dbVersion: 7,
    });
    expect(updateSpy).not.toHaveBeenCalled();

    useAgentBuilderStore.getState().clearVersionConflict();
    await useAgentBuilderStore.getState().saveAgent(undefined, { overwrite: true });

    expect(updateSpy).toHaveBeenCalled();
    expect((updateSpy.mock.calls[0][0] as { version: number }).version).toBe(8);
  });

  it('falha de leitura da versão interrompe o save em vez de pular o conflito', async () => {
    readResult.mockResolvedValue({ data: null, error: { message: 'boom' } });
    useAgentBuilderStore.setState({
      agent: { ...DEFAULT_AGENT, id: 'ag-1', name: 'A', version: 3 },
      savedAgents: [],
      isSaving: false,
    } as never);

    await expect(useAgentBuilderStore.getState().saveAgent()).rejects.toBeTruthy();
    expect(updateSpy).not.toHaveBeenCalled();
  });
});

describe('etapa 241 — o autosave não grava o agente errado', () => {
  it('disparo após troca de agente é descartado', async () => {
    useAgentBuilderStore.setState({
      agent: { ...DEFAULT_AGENT, id: 'ag-A', name: 'A', version: 1 },
      savedAgents: [],
      isDirty: false,
    } as never);
    const save = vi.fn().mockResolvedValue(undefined);
    useAgentBuilderStore.setState({ saveAgent: save } as never);

    useAgentBuilderStore.getState().updateAgent({ name: 'A editado' });
    // Troca de agente antes dos 5 s. O `setState` direto representa a rota que o
    // `clearTimeout` das ações não cobre (ex.: outro caminho troca `agent`), e é o
    // que prova a guarda de identidade por si só.
    useAgentBuilderStore.setState({
      agent: { ...DEFAULT_AGENT, id: 'ag-B', name: 'B', version: 1 },
    } as never);
    vi.advanceTimersByTime(6000);

    expect(save).not.toHaveBeenCalled();
  });

  it('sem troca, o autosave do agente corrente continua funcionando', async () => {
    useAgentBuilderStore.setState({
      agent: { ...DEFAULT_AGENT, id: 'ag-A', name: 'A', version: 1 },
      savedAgents: [],
      isDirty: false,
    } as never);
    const save = vi.fn().mockResolvedValue(undefined);
    useAgentBuilderStore.setState({ saveAgent: save } as never);

    useAgentBuilderStore.getState().updateAgent({ name: 'A editado' });
    vi.advanceTimersByTime(6000);

    expect(save).toHaveBeenCalledTimes(1);
  });
});
