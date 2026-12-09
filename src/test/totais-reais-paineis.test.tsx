import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const JANELA = 100;
const TOTAL = 137;

const evento = (i: number) => ({
  id: `e${i}`,
  event_type: 'message',
  provider: 'evolution',
  message_id: `m${i}`,
  from_phone: '5511999999999',
  to_phone: '5511888888888',
  body_preview: `texto ${i}`,
  raw_payload: {},
  signature_valid: true,
  routed_agent_id: null,
  routing_status: 'routed',
  routing_error: null,
  trace_id: null,
  received_at: new Date(2026, 0, 1, 0, 0, i).toISOString(),
  processed_at: null,
});

// Builder de count: PostgREST com `head: true` devolve só o count.
// Builder de count: PostgREST com `head: true` devolve só o count.
// As factories de `vi.mock` são içadas para o topo do módulo, então o mock e os
// helpers precisam nascer dentro de `vi.hoisted`.
const { supabaseMock } = vi.hoisted(() => {
  const contador = (count: number): unknown => {
    const p = Promise.resolve({ data: null, error: null, count }) as unknown as Record<
      string,
      unknown
    >;
    p.eq = () => contador(count);
    p.in = () => contador(count);
    return p;
  };
  const statusCount = (status: string) =>
    status === 'routed' ? 90 : status === 'pending' ? 27 : 20;

  return {
    supabaseMock: {
      from: () => ({
        select: (_cols: string, opts?: { count?: string; head?: boolean }) => {
          if (opts?.head) {
            return {
              eq: (_col: string, val: string) => contador(statusCount(val)),
              in: () => contador(statusCount('failed')),
            };
          }
          return {
            order: () => ({
              limit: () =>
                Promise.resolve({
                  data: Array.from({ length: JANELA }, (_, i) => evento(i)),
                  error: null,
                  count: TOTAL,
                }),
            }),
          };
        },
      }),
    },
  };
});

// O painel agora consulta pelo `supabaseExternal` (ADR-006); o client de auth
// fica mockado vazio para que nenhuma chamada escape para a rede.
vi.mock('@/integrations/supabase/externalClient', () => ({ supabaseExternal: supabaseMock }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: supabaseMock }));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { WhatsAppInboxPanel } from '@/components/deployments/WhatsAppInboxPanel';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const renderPanel = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <WhatsAppInboxPanel />
    </QueryClientProvider>,
  );
};

describe('inbox de WhatsApp - totais reais', () => {
  beforeEach(() => {
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub;
  });

  it('mostra o total do banco nos KPIs, nao o tamanho da janela de 100', async () => {
    renderPanel();
    await waitFor(() => expect(screen.getByText(String(TOTAL))).toBeTruthy());
    expect(screen.queryByText(String(JANELA))).toBeNull();
  });

  it('declara que a lista e os filtros cobrem so a janela', async () => {
    renderPanel();
    await waitFor(() =>
      expect(screen.getByText(/Mostrando os 100 eventos mais recentes de 137/)).toBeTruthy(),
    );
  });
});
