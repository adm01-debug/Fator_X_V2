/** Hooks: falha de leitura aparece como falha, e gravação barrada não vira sucesso. */
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarBanco } from './lote2-d2-banco-falso';

const h = vi.hoisted(() => ({
  banco: null as unknown as ReturnType<typeof import('./lote2-d2-banco-falso').criarBanco>,
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
  sessao: { user: { id: 'u1' } },
  agendamentos: vi.fn(),
  notificacoes: vi.fn(),
  marcarTodas: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: h.toast }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/agentService', () => ({ getWorkspaceId: async () => 'ws-ativo' }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => h.sessao }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }),
      getSession: async () => ({ data: { session: { user: { id: 'u1' }, access_token: 't' } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
    from: (t: string) => h.banco.from(t),
  },
}));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (t: string) => h.banco.from(t),
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
  },
}));
vi.mock('@/services/cronSchedulerService', () => ({ getScheduleStats: h.agendamentos }));
vi.mock('@/services/executionHistoryService', () => ({ getExecutionStats: async () => ({ total: 4 }) }));
vi.mock('@/services/credentialVaultService', () => ({
  getVaultStats: async () => {
    throw new Error('cofre fora');
  },
}));
vi.mock('@/services/notificationEngineService', () => ({
  getNotificationStats: async () => ({ total_sent: 0 }),
  getInAppNotifications: h.notificacoes,
  markAllRead: h.marcarTodas,
  markRead: vi.fn(),
}));

h.banco = criarBanco();
const { banco } = h;
const NEGADO = { data: null, error: { message: 'negado' } };

import { useAutomationDashboard } from '@/hooks/useAutomation';
import { useNotifications } from '@/hooks/useNotifications';
import { useBillingData } from '@/hooks/useBillingData';
import { useDeleteEvalDataset } from '@/hooks/useAgentEvals';
import { useAgentWorkflows } from '@/hooks/useAgentWorkflows';
import { useStreamingResponse } from '@/hooks/useStreamingResponse';
import { DEFAULT_RESEARCH_CONFIG, useResearchConfig } from '@/lib/researchConfig';

const comQuery = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

beforeEach(() => {
  banco.limpar();
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe('useAutomationDashboard', () => {
  it('serviço que falhou fica nulo e com motivo; os outros seguem', async () => {
    h.agendamentos.mockResolvedValue({ active_schedules: 0 });
    const { result, unmount } = renderHook(() => useAutomationDashboard(0));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data.vault).toBeNull();
    expect(result.current.data.schedules).toEqual({ active_schedules: 0 });
    expect(result.current.error).toBe('cofre fora');
    unmount();
  });
});

describe('useNotifications', () => {
  it('falha mantém a lista já lida e expõe o erro', async () => {
    h.notificacoes.mockResolvedValueOnce([{ id: 'n1', status: 'sent' }]);
    const { result } = renderHook(() => useNotifications(0));
    await waitFor(() => expect(result.current.unreadCount).toBe(1));

    h.notificacoes.mockRejectedValueOnce(new Error('401'));
    await act(() => result.current.refresh());
    expect(result.current.error).toBe('401');
    expect(result.current.notifications).toHaveLength(1);
  });

  it('"marcar todas" sem linha alterada não zera o contador', async () => {
    h.notificacoes.mockResolvedValue([{ id: 'n1', status: 'sent' }]);
    h.marcarTodas.mockResolvedValue(0);
    const { result } = renderHook(() => useNotifications(0));
    await waitFor(() => expect(result.current.unreadCount).toBe(1));
    await act(() => result.current.markAllAsRead());
    expect(result.current.unreadCount).toBe(1);
  });
});

describe('useBillingData', () => {
  it('as quatro semanas usam 28 dias de consumo, e a semana só os últimos 7', async () => {
    const ha = (dias: number) => ({
      cost_usd: 10, record_type: 'llm',
      created_at: new Date(Date.now() - dias * 86_400_000).toISOString(),
    });
    banco.responder('usage_records', 'select', { data: [ha(25), ha(18), ha(11), ha(1)] });
    const { result } = renderHook(() => useBillingData('a1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.projection.map((p) => p.real)).toEqual([10, 10, 10, 10]);
    expect(result.current.totalWeek).toBe(10);
  });

  it.each(['usage_records', 'trace_events'])('erro em %s chega à tela', async (tabela) => {
    banco.responder(tabela, 'select', { data: null, error: { message: 'negado' } });
    const { result } = renderHook(() => useBillingData('a1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeTruthy();
  });
});

describe('gravação barrada pela RLS', () => {
  it('dataset de colega: sem "Dataset removido"', async () => {
    banco.responder('agent_eval_datasets', 'delete', { data: [] });
    const { result } = renderHook(() => useDeleteEvalDataset(), { wrapper: comQuery });
    await expect(act(() => result.current.mutateAsync('d1'))).rejects.toThrow('permissão');
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it('workflow de colega: sem "Workflow salvo"; o criado leva o dono', async () => {
    banco.responder('agent_workflows', 'update', { data: [] });
    const { result } = renderHook(() => useAgentWorkflows('a1'), { wrapper: comQuery });
    await expect(
      act(() => result.current.updateWorkflow.mutateAsync({ id: 'w1', name: 'x' })),
    ).rejects.toThrow('permissão');
    expect(h.toast.success).not.toHaveBeenCalled();

    await act(() => result.current.createWorkflow.mutateAsync({ name: 'n', workspace_id: 'ws' }));
    expect(banco.gravado('agent_workflows')).toMatchObject({ workspace_id: 'ws', user_id: 'u1' });
  });
});

describe('useStreamingResponse', () => {
  it('linha data: vazia é ignorada e a resposta termina', async () => {
    const corpo = 'data: {"token":"Olá"}\n\ndata: \n\ndata: {"token":" mundo"}\n\ndata: [DONE]\n\n';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(corpo, { headers: { 'Content-Type': 'text/event-stream' } })),
    );
    const onComplete = vi.fn();
    const { result } = renderHook(() => useStreamingResponse());
    await act(() => result.current.stream('https://x/y', {}, { onComplete, maxRetries: 0 }));
    expect(onComplete).toHaveBeenCalledWith('Olá mundo');
    expect(result.current.isStreaming).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('useResearchConfig', () => {
  it('salva no banco com workspace e usuário', async () => {
    const { result } = renderHook(() => useResearchConfig());
    await waitFor(() => expect(result.current[2].loading).toBe(false));
    banco.limpar();
    await act(() => result.current[1]({ ...DEFAULT_RESEARCH_CONFIG, maxSources: 9 }));
    expect(banco.gravado('user_research_configs')).toMatchObject([
      { workspace_id: 'ws-ativo', user_id: 'u1', config: { maxSources: 9 } },
    ]);
  });

  it('recusa do banco chega a quem salvou', async () => {
    const { result } = renderHook(() => useResearchConfig());
    await waitFor(() => expect(result.current[2].loading).toBe(false));
    banco.responder('user_research_configs', 'upsert', NEGADO);
    await expect(result.current[1](DEFAULT_RESEARCH_CONFIG)).rejects.toMatchObject({
      message: 'negado',
    });
  });

  it('falha ao ler não grava o padrão por cima do que está salvo', async () => {
    banco.responder('user_research_configs', 'select', NEGADO);
    const { result } = renderHook(() => useResearchConfig());
    await waitFor(() => expect(result.current[2].loading).toBe(false));
    expect(banco.gravado('user_research_configs')).toBeUndefined();
  });
});
