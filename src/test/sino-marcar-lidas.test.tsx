import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * D1-C04 do `docs/garimpo/PLANEJADO.csv`: "Marcar como lidas" no sino só
 * mudava o estado em memória. O alerta do banco voltava como não lido no
 * próximo carregamento e o contador reacendia sozinho.
 */
const estado = {
  traces: [] as Array<Record<string, unknown>>,
  atualizado: [] as Array<Record<string, unknown>>,
  erroUpdate: null as { message: string } | null,
};

const builder = () => {
  const b: Record<string, unknown> = {};
  b.select = () => b;
  b.in = (_col: string, valores: string[]) => {
    estado.atualizado.push({ ids: valores, ...(b._payload as object) });
    return Promise.resolve({ error: estado.erroUpdate });
  };
  b.update = (payload: Record<string, unknown>) => {
    b._payload = payload;
    return b;
  };
  b.is = () => b;
  const resp = { data: estado.traces, error: null };
  b.order = () => b;
  b.limit = () => Promise.resolve(resp);
  b.eq = () => b;
  return b;
};

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: () => builder(),
    channel: () => {
      const canal: Record<string, unknown> = {};
      canal.on = () => canal;
      canal.subscribe = () => canal;
      return canal;
    },
    removeChannel: () => {},
  },
}));
vi.mock('@/stores/notificationStore', () => ({
  useNotificationStore: (
    sel: (s: Record<string, unknown>) => unknown,
  ) =>
    sel({
      notifications: [],
      add: vi.fn(),
      markRead: vi.fn(),
      markAllRead: vi.fn(),
      unreadCount: 0,
    }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/notifications/preferencias', () => ({
  avisoPermitido: () => true,
  carregarNotificacoes: async () => ({}),
  notificarMudanca: () => () => {},
  observarNotificacoes: () => () => {},
}));

const { NotificationsDrawer } = await import('@/components/shared/NotificationsDrawer');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');

function desenhar() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <NotificationsDrawer />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  estado.traces = [];
  estado.atualizado = [];
  estado.erroUpdate = null;
});

describe('sino de notificações', () => {
  it('marca como lidas gravando acknowledged_at no trace exibido', async () => {
    estado.traces = [
      { id: 'tr-1', event: 'falha na tool', level: 'error', created_at: '2026-12-30T10:00:00Z', acknowledged_at: null },
    ];
    const user = userEvent.setup();
    desenhar();

    await user.click(await screen.findByRole('button', { name: /Notificações/ }));
    const botao = await screen.findByRole('button', { name: /Marcar como lidas/i });
    await user.click(botao);

    await waitFor(() => expect(estado.atualizado).toHaveLength(1));
    const envio = estado.atualizado[0];
    expect(envio.ids).toEqual(['tr-1']);
    expect(typeof (envio as { acknowledged_at?: string }).acknowledged_at).toBe('string');
  });

  it('trace com acknowledged_at já chega como lido', async () => {
    estado.traces = [
      {
        id: 'tr-2',
        event: 'erro antigo',
        level: 'error',
        created_at: '2026-12-30T10:00:00Z',
        acknowledged_at: '2026-12-30T11:00:00Z',
      },
    ];
    const user = userEvent.setup();
    desenhar();

    // O contador só conta erro não lido: com acknowledged_at preenchido, o
    // botão não deve exibir "(1)".
    const gatilho = await screen.findByRole('button', { name: /Notificações/ });
    expect(gatilho.getAttribute('aria-label')).toBe('Notificações');
    await user.click(gatilho);
    await screen.findByText(/Notificações/);
  });

  it('a migration que cria acknowledged_at existe e é declarativa', () => {
    const sql = readFileSync(
      resolve(__dirname, '../../supabase/migrations/20261229092000_agent_traces_acknowledged_at.sql'),
      'utf8',
    );
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS acknowledged_at timestamptz/);
    expect(sql).not.toMatch(/DROP TABLE/i);
  });
});