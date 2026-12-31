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
const filtroSpy = vi.fn();
const linhasGravadas = vi.fn();
const toastErro = vi.fn();

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: (...a: unknown[]) => toastErro(...a), warning: vi.fn() },
}));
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
    const gravacao: Record<string, unknown> = {};
    gravacao.eq = (coluna: string, valor: unknown) => {
      filtroSpy(coluna, valor);
      return gravacao;
    };
    gravacao.is = gravacao.eq;
    gravacao.select = () => Promise.resolve({ data: linhasGravadas(), error: null });
    return gravacao;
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
  linhasGravadas.mockReturnValue([{ id: 'ag-1' }]);
});
afterEach(() => vi.useRealTimers());

describe('etapa 240 — a versão vem do banco', () => {
  it('parte da versão do banco, não da memória, ao incrementar', async () => {
    readResult.mockResolvedValue({ data: { id: 'ag-1', version: 7 }, error: null });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    useAgentBuilderStore.setState({
      agent: { ...DEFAULT_AGENT, id: 'ag-1', name: 'A', version: 3 },
      savedAgents: [],
      isSaving: false,
    } as never);

    await useAgentBuilderStore.getState().saveAgent();

    expect(confirm).toHaveBeenCalled();
    expect(updateSpy).toHaveBeenCalled();
    expect((updateSpy.mock.calls[0][0] as { version: number }).version).toBe(8);
  });

  it('só grava se a versão ainda for a lida (compare-and-set)', async () => {
    readResult.mockResolvedValue({ data: { id: 'ag-1', version: 3 }, error: null });
    // Outro save venceu a corrida entre a leitura e o UPDATE: zero linhas gravadas.
    linhasGravadas.mockReturnValue([]);
    useAgentBuilderStore.setState({
      agent: { ...DEFAULT_AGENT, id: 'ag-1', name: 'A', version: 3 },
      savedAgents: [],
      isSaving: false,
      savedSignal: 0,
    } as never);

    await useAgentBuilderStore.getState().saveAgent();

    expect(filtroSpy).toHaveBeenCalledWith('version', 3);
    expect(toastErro).toHaveBeenCalledWith('O agente não foi salvo', expect.anything());
    const estado = useAgentBuilderStore.getState();
    expect(estado.savedSignal).toBe(0);
    expect(estado.agent.version).toBe(3);
    expect(estado.isSaving).toBe(false);
    // Nem snapshot nem auditoria de um save que não houve.
    expect(updateSpy).toHaveBeenCalledTimes(1);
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

  it('com um save em andamento, o autosave espera em vez de disputar a versão', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    useAgentBuilderStore.setState({
      agent: { ...DEFAULT_AGENT, id: 'ag-A', name: 'A', version: 1 },
      savedAgents: [],
      isDirty: false,
      saveAgent: save,
    } as never);

    useAgentBuilderStore.getState().updateAgent({ name: 'A editado' });
    useAgentBuilderStore.setState({ isSaving: true });
    vi.advanceTimersByTime(6000);
    expect(save).not.toHaveBeenCalled();

    useAgentBuilderStore.setState({ isSaving: false });
    vi.advanceTimersByTime(6000);
    expect(save).toHaveBeenCalledTimes(1);
  });
});
