import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { WhatsAppLiveConsole } from '@/components/integrations/WhatsAppLiveConsole';

const evento = (over: Record<string, unknown> = {}) => ({
  id: 'ev-abcdef123456',
  provider: 'evolution',
  from_phone: '+5511999998888',
  event_type: 'message',
  routing_status: 'routed',
  body_preview: 'oi',
  received_at: '2026-12-05T10:00:00.000Z',
  trace_id: 'trace-abc',
  routed_agent_id: 'ag-1',
  ...over,
});

let linhas: unknown[] = [];

// Radix usa ResizeObserver, ausente no jsdom.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

vi.mock('@/services/whatsappWebhookService', () => ({
  listRecentWhatsAppEvents: async () => linhas,
}));

function Sonda() {
  const { pathname, search } = useLocation();
  return <p data-testid="rota">{pathname + search}</p>;
}

function renderConsole() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/tools']}>
        <Routes>
          <Route
            path="/tools"
            element={
              <>
                <WhatsAppLiveConsole />
                <Sonda />
              </>
            }
          />
          <Route path="*" element={<Sonda />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('WhatsAppLiveConsole — os botões da linha levam a algum lugar (etapa 279)', () => {
  beforeEach(() => {
    linhas = [evento()];
  });

  it('"Ver Trace" abre /traces filtrando pelo trace_id do evento', async () => {
    const user = userEvent.setup();
    renderConsole();
    await user.click(await screen.findByRole('button', { name: /ver trace do evento ev-abcde/i }));
    await waitFor(() =>
      expect(screen.getByTestId('rota')).toHaveTextContent('/traces?q=trace-abc'),
    );
  });

  it('"Agente" abre o agente que roteou o evento', async () => {
    const user = userEvent.setup();
    renderConsole();
    await user.click(
      await screen.findByRole('button', { name: /abrir agente do evento ev-abcde/i }),
    );
    await waitFor(() => expect(screen.getByTestId('rota')).toHaveTextContent('/agents/ag-1'));
  });

  it('evento sem trace nem agente: os botões ficam desabilitados em vez de navegar para lugar nenhum', async () => {
    linhas = [evento({ trace_id: null, routed_agent_id: null })];
    renderConsole();
    const trace = await screen.findByRole('button', { name: /ver trace do evento ev-abcde/i });
    const agente = screen.getByRole('button', { name: /abrir agente do evento ev-abcde/i });
    expect(trace).toBeDisabled();
    expect(agente).toBeDisabled();
  });
});
