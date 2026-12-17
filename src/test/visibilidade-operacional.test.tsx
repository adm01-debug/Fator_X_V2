/**
 * Cobre as telas abertas em 17/12/2026 para tabelas que o schema declarava e que
 * nenhuma página lia: DLQ do Slack, entregas de webhook, pedidos de exclusão
 * LGPD e os registros de borda (IP, login, limite, configuração, contadores).
 *
 * O ponto central dos testes é o que mais erra nesta base: distinguir
 * "não há registro" de "o objeto não existe no banco" e de "RLS não libera".
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const WS = '11111111-1111-1111-1111-111111111111';

const mocks = vi.hoisted(() => {
  const terminal = { data: null as unknown, error: null as unknown, count: null as number | null };
  const builder: Record<string, unknown> = {};
  const metodos = [
    'select',
    'eq',
    'is',
    'order',
    'limit',
    'update',
    'gte',
    'lte',
    'in',
    'not',
  ];
  for (const m of metodos) {
    builder[m] = vi.fn(() => builder);
  }
  (builder as { then: unknown }).then = (
    resolve: (v: unknown) => unknown,
  ) => Promise.resolve({ ...terminal }).then(resolve);
  const from = vi.fn(() => builder);
  return { from, builder, terminal, metodos };
});

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { from: mocks.from },
}));

vi.mock('@/hooks/use-data', () => ({
  useWorkspaceId: () => ({ data: WS, isLoading: false }),
}));

const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock('sonner', () => ({
  toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) },
}));

import {
  listarDlqSlack,
  listarEntregasWebhook,
  resolverItemDlq,
  situacaoEntrega,
  type EntregaWebhook,
} from '@/services/deliveryFailuresService';
import {
  diasEmAberto,
  listarSolicitacoesExclusao,
  situacaoExclusao,
  type SolicitacaoExclusao,
} from '@/services/dataDeletionRequestsService';
import {
  contarContadoresRateLimit,
  formatarJanela,
  listarBloqueiosIp,
  listarTentativasLogin,
} from '@/services/rateLimitInsightsService';
import { SlackDlqItemsPanel } from '@/components/integrations/SlackDlqItemsPanel';
import { DataDeletionRequestsPanel } from '@/components/lgpd/DataDeletionRequestsPanel';
import { WebhookDeliveriesPanel } from '@/components/webhooks/WebhookDeliveriesPanel';

function responder(data: unknown, error: unknown = null, count: number | null = null) {
  mocks.terminal.data = data;
  mocks.terminal.error = error;
  mocks.terminal.count = count;
}

function renderizar(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  vi.clearAllMocks();
  responder(null, null, null);
  for (const m of mocks.metodos) {
    (mocks.builder[m] as ReturnType<typeof vi.fn>).mockImplementation(() => mocks.builder);
  }
});

describe('deliveryFailuresService', () => {
  it('DLQ do Slack filtra por workspace e por pendente', async () => {
    responder([{ id: 'd1', attempts: 2, next_retry_at: '2026-12-17T03:00:00Z' }]);

    const r = await listarDlqSlack(WS);

    expect(mocks.from).toHaveBeenCalledWith('slack_dispatch_dlq');
    expect(mocks.builder.eq).toHaveBeenCalledWith('workspace_id', WS);
    expect(mocks.builder.is).toHaveBeenCalledWith('resolved_at', null);
    expect(r.disponibilidade).toBe('ok');
    expect(r.linhas).toHaveLength(1);
  });

  it('DLQ sem filtro de pendente não chama is()', async () => {
    responder([]);
    await listarDlqSlack(WS, false);
    expect(mocks.builder.is).not.toHaveBeenCalled();
  });

  it('tabela ausente vira disponibilidade, não lista vazia', async () => {
    responder(null, { code: '42P01' });
    const r = await listarDlqSlack(WS);
    expect(r).toEqual({ objeto: 'slack_dispatch_dlq', disponibilidade: 'ausente', linhas: [] });
  });

  it('RLS negando vira sem_permissao', async () => {
    responder(null, { code: '42501' });
    const r = await listarEntregasWebhook(WS);
    expect(r.disponibilidade).toBe('sem_permissao');
  });

  it('erro de infraestrutura sobe', async () => {
    const error = { code: '08006', message: 'connection failure' };
    responder(null, error);
    await expect(listarEntregasWebhook(WS)).rejects.toBe(error);
  });

  it('resolver item carimba resolved_at', async () => {
    responder(null);
    await resolverItemDlq('d1');
    expect(mocks.builder.update).toHaveBeenCalledWith(
      expect.objectContaining({ resolved_at: expect.any(String) }),
    );
    expect(mocks.builder.eq).toHaveBeenCalledWith('id', 'd1');
  });

  it('situacaoEntrega usa delivered_at, depois status_code, depois tentativas', () => {
    const base: EntregaWebhook = {
      id: 'e1',
      webhook_endpoint_id: null,
      event: 'agent.done',
      status: null,
      status_code: null,
      attempts: 1,
      duration_ms: null,
      error_message: null,
      delivered_at: null,
      created_at: null,
    };
    expect(situacaoEntrega({ ...base, delivered_at: '2026-12-17T00:00:00Z' })).toBe('entregue');
    expect(situacaoEntrega({ ...base, status_code: 204 })).toBe('entregue');
    expect(situacaoEntrega({ ...base, status_code: 500, attempts: 3 })).toBe('em_retentativa');
    expect(situacaoEntrega({ ...base, status_code: 500 })).toBe('falhou');
  });
});

describe('dataDeletionRequestsService', () => {
  const base: SolicitacaoExclusao = {
    id: 's1',
    scope: 'traces',
    status: 'pending',
    items_deleted: null,
    error: null,
    reason: null,
    requested_at: '2026-12-10T00:00:00Z',
    completed_at: null,
    created_at: '2026-12-10T00:00:00Z',
  };

  it('lista escopada por workspace, mais recente primeiro', async () => {
    responder([base]);
    const r = await listarSolicitacoesExclusao(WS);
    expect(mocks.from).toHaveBeenCalledWith('data_deletion_requests');
    expect(mocks.builder.order).toHaveBeenCalledWith('created_at', { ascending: false });
    expect(r.linhas).toHaveLength(1);
  });

  it('erro marca falha mesmo com status concluído', () => {
    expect(situacaoExclusao({ ...base, status: 'completed', error: 'boom' })).toBe('falhou');
  });

  it('completed_at marca conclusão', () => {
    expect(situacaoExclusao({ ...base, completed_at: '2026-12-11T00:00:00Z' })).toBe('concluida');
  });

  it('sem conclusão nem erro é em andamento', () => {
    expect(situacaoExclusao(base)).toBe('em_andamento');
  });

  it('diasEmAberto só conta pedido em aberto', () => {
    const agora = new Date('2026-12-17T00:00:00Z');
    expect(diasEmAberto(base, agora)).toBe(7);
    expect(diasEmAberto({ ...base, completed_at: '2026-12-11T00:00:00Z' }, agora)).toBeNull();
    expect(diasEmAberto({ ...base, requested_at: null, created_at: null }, agora)).toBeNull();
  });
});

describe('rateLimitInsightsService', () => {
  it('bloqueios de IP filtram por is_blocked quando pedido', async () => {
    responder([]);
    await listarBloqueiosIp(WS);
    expect(mocks.builder.eq).toHaveBeenCalledWith('workspace_id', WS);
    expect(mocks.builder.eq).toHaveBeenCalledWith('is_blocked', true);
  });

  it('tentativas de login filtram por success=false quando pedido', async () => {
    responder([]);
    await listarTentativasLogin(WS);
    expect(mocks.builder.eq).toHaveBeenCalledWith('success', false);
  });

  it('contador usa head+count e devolve zero quando o banco não informa', async () => {
    responder(null, null, null);
    const r = await contarContadoresRateLimit();
    expect(mocks.builder.select).toHaveBeenCalledWith('id', { count: 'exact', head: true });
    expect(r).toEqual({ objeto: 'rate_limit_entries', disponibilidade: 'ok', total: 0 });
  });

  it('contador reporta ausência do objeto', async () => {
    responder(null, { code: '42P01' }, null);
    const r = await contarContadoresRateLimit();
    expect(r).toEqual({
      objeto: 'rate_limit_entries',
      disponibilidade: 'ausente',
      total: null,
    });
  });

  it('formatarJanela escolhe a maior unidade exata', () => {
    expect(formatarJanela(3_600_000)).toBe('1 h');
    expect(formatarJanela(60_000)).toBe('1 min');
    expect(formatarJanela(1000)).toBe('1 s');
    expect(formatarJanela(1500)).toBe('1500 ms');
  });
});

describe('telas', () => {
  it('SlackDlqItemsPanel mostra o item parado com erro e tentativas', async () => {
    responder([
      {
        id: 'd1',
        alert_id: 'abcdef1234',
        attempts: 3,
        error: 'channel_not_found',
        next_retry_at: '2026-12-17T03:00:00Z',
        resolved_at: null,
        created_at: '2026-12-17T01:00:00Z',
      },
    ]);

    renderizar(<SlackDlqItemsPanel />);

    expect(await screen.findByText(/Alerta abcdef12/)).toBeInTheDocument();
    expect(screen.getByText(/channel_not_found/)).toBeInTheDocument();
    expect(screen.getByText('3 tentativas')).toBeInTheDocument();
  });

  it('SlackDlqItemsPanel diz quando a tabela não existe, em vez de "nenhum envio"', async () => {
    responder(null, { code: '42P01' });

    renderizar(<SlackDlqItemsPanel />);

    expect(await screen.findByText(/não existe no banco/)).toBeInTheDocument();
    expect(screen.getByText('slack_dispatch_dlq')).toBeInTheDocument();
    expect(screen.queryByText(/Nenhum envio pendente/)).not.toBeInTheDocument();
  });

  it('SlackDlqItemsPanel diz quando a RLS não libera', async () => {
    responder(null, { code: '42501' });

    renderizar(<SlackDlqItemsPanel />);

    expect(await screen.findByText(/a RLS ou o grant do papel atual não libera/)).toBeInTheDocument();
  });

  it('WebhookDeliveriesPanel conta as entregas sem sucesso', async () => {
    responder([
      {
        id: 'e1',
        webhook_endpoint_id: null,
        event: 'agent.done',
        status: 'failed',
        status_code: 500,
        attempts: 1,
        duration_ms: 120,
        error_message: 'upstream 500',
        delivered_at: null,
        created_at: '2026-12-17T01:00:00Z',
      },
      {
        id: 'e2',
        webhook_endpoint_id: null,
        event: 'agent.start',
        status: 'ok',
        status_code: 200,
        attempts: 1,
        duration_ms: 40,
        error_message: null,
        delivered_at: '2026-12-17T01:00:01Z',
        created_at: '2026-12-17T01:00:00Z',
      },
    ]);

    renderizar(<WebhookDeliveriesPanel />);

    expect(await screen.findByText('1 sem entrega')).toBeInTheDocument();
    expect(screen.getByText('falhou')).toBeInTheDocument();
    expect(screen.getByText('entregue')).toBeInTheDocument();
    expect(screen.getByText(/upstream 500/)).toBeInTheDocument();
  });

  it('DataDeletionRequestsPanel mostra pedido em aberto e o resultado', async () => {
    responder([
      {
        id: 's1',
        scope: 'all',
        status: 'completed',
        items_deleted: 42,
        error: null,
        reason: 'pedido do titular',
        requested_at: '2026-12-10T00:00:00Z',
        completed_at: '2026-12-11T00:00:00Z',
        created_at: '2026-12-10T00:00:00Z',
      },
    ]);

    renderizar(<DataDeletionRequestsPanel />);

    expect(await screen.findByText(/42 item\(ns\) removido\(s\)/)).toBeInTheDocument();
    expect(screen.getByText('concluída')).toBeInTheDocument();
  });

  it('DataDeletionRequestsPanel com tabela vazia explica o que apareceria ali', async () => {
    responder([]);

    renderizar(<DataDeletionRequestsPanel />);

    await waitFor(() =>
      expect(screen.getByText(/Nenhum pedido de exclusão registrado/)).toBeInTheDocument(),
    );
  });
});
