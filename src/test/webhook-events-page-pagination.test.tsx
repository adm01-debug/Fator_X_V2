import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import WebhookEventsPage from '@/pages/WebhookEventsPage';

const rangeCalls: Array<{ table: string; from: number; to: number }> = [];
let eventsTotal = 120;
let eventsRows: Array<Record<string, unknown>> = [];

function builder(table: string, result: unknown) {
  const p = Promise.resolve(result);
  const o: Record<string, unknown> = { table };
  for (const m of ['eq', 'order', 'insert', 'update', 'delete']) o[m] = () => o;
  o.select = () => o;
  o.range = (from: number, to: number) => {
    rangeCalls.push({ table, from, to });
    return o;
  };
  o.limit = () => o;
  o.then = p.then.bind(p);
  return o;
}

vi.mock('@/hooks/use-data', () => ({
  useWorkspaceId: () => ({ data: 'ws-1' }),
}));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (table: string) => {
      if (table === 'webhook_events') {
        return builder(table, { data: eventsRows, error: null, count: eventsTotal });
      }
      return builder(table, { data: [], error: null, count: 0 });
    },
  },
}));

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/webhooks/events']}>
        <WebhookEventsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const evento = (id: string, code: number) => ({
  id,
  webhook_id: 'wh-12345678',
  method: 'POST',
  headers: null,
  query_params: null,
  body: null,
  source_ip: '1.2.3.4',
  response_code: code,
  status: 'delivered',
  created_at: new Date().toISOString(),
});

describe('WebhookEventsPage — paginação dos eventos', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rangeCalls.length = 0;
    eventsTotal = 120;
    eventsRows = [evento('e1', 200), evento('e2', 500)];
  });

  it('mostra a primeira página com o total real do banco', async () => {
    renderPage();
    expect(await screen.findByText('1–50 de 120')).toBeInTheDocument();
    expect(rangeCalls).toContainEqual({ table: 'webhook_events', from: 0, to: 49 });
  });

  it('avançar busca o offset seguinte em vez de cortar a lista', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('1–50 de 120');

    await user.click(screen.getByRole('button', { name: 'Próxima página' }));

    await waitFor(() =>
      expect(rangeCalls).toContainEqual({ table: 'webhook_events', from: 50, to: 99 }),
    );
    expect(await screen.findByText('51–100 de 120')).toBeInTheDocument();
  });

  it('o KPI de falhas conta só a página exibida e avisa disso', async () => {
    renderPage();
    expect(await screen.findByText('120 • 1 falha nesta página')).toBeInTheDocument();
  });
});
