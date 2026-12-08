import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Estado das tabelas: cada uma devolve linhas + count exato, e registra os ranges pedidos.
const db = {
  counts: {} as Record<string, number>,
  ranges: {} as Record<string, Array<[number, number]>>,
  filtros: {} as Record<string, unknown[]>,
};

const builder = (tabela: string) => {
  const b: Record<string, unknown> = {};
  const total = db.counts[tabela] ?? 0;
  const iso = '2026-12-01T12:00:00.000Z';
  const linha = (i: number) => {
    const id = `${tabela}-${i}`;
    if (tabela === 'voice_sessions')
      return {
        id,
        status: 'completed',
        started_at: iso,
        ended_at: iso,
        duration_ms: 1000,
        audio_in_seconds: 1,
        audio_out_seconds: 1,
        cost_cents: 2,
        agent_id: null,
      };
    if (tabela === 'browser_sessions')
      return {
        id,
        status: 'success',
        goal: 'g',
        start_url: 'https://x',
        steps_count: 1,
        max_steps: 5,
        cost_cents: 3,
        final_result: null,
        error_message: null,
        started_at: iso,
        ended_at: iso,
        agent_id: null,
      };
    if (tabela === 'openclaw_whatsapp_messages')
      return {
        id,
        instance_id: null,
        remote_phone: '5511999999999',
        direction: 'inbound',
        body: 'oi',
        status: 'sent',
        created_at: iso,
      };
    if (tabela === 'budget_events')
      return {
        id,
        event_type: 'threshold',
        period: '2026-12',
        period_spend_usd: 5,
        period_limit_usd: 10,
        pct_used: 50,
        triggered_at: iso,
      };
    return { id };
  };
  const result = () => ({
    data: Array.from({ length: Math.min(total, 50) }, (_, i) => linha(i)),
    error: null,
    count: total,
  });
  b.select = () => b;
  b.eq = (col: string, val: unknown) => {
    (db.filtros[tabela] ??= []).push([col, val]);
    return b;
  };
  b.order = () => b;
  b.maybeSingle = () => Promise.resolve({ data: null, error: null });
  b.limit = () => Promise.resolve(result());
  b.range = (from: number, to: number) => {
    (db.ranges[tabela] ??= []).push([from, to]);
    return b;
  };
  b.then = (resolve: (v: unknown) => unknown) => resolve(result());
  return b;
};

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { from: (t: string) => builder(t) },
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (t: string) => builder(t),
    channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
    removeChannel: () => Promise.resolve(),
  },
}));
vi.mock('@/hooks/use-data', () => ({ useWorkspaceId: () => ({ data: 'ws1' }) }));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));
vi.mock('@/services/openclawDeployService', () => ({ sendWhatsappMessage: vi.fn() }));

// Radix (Slider/ScrollArea/Tabs) usa ResizeObserver, ausente no jsdom.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => {
  db.counts = {};
  db.ranges = {};
  db.filtros = {};
});

describe('orcamento e sessoes de agente com janela visivel', () => {
  it('historico de eventos pagina e diz quantos eventos existem', async () => {
    db.counts.budget_events = 137;
    const { default: BudgetsPage } = await import('@/pages/BudgetsPage');
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <BudgetsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => expect(db.ranges.budget_events?.length).toBeGreaterThan(0));
    expect(db.ranges.budget_events![0]).toEqual([0, 19]);
    await waitFor(() => expect(screen.getByRole('tab', { name: /Eventos \(137\)/ })).toBeTruthy());

    // Radix Tabs ativa a aba no mousedown, nao no click.
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Eventos/ }));
    await waitFor(() =>
      expect(
        screen.getByText(
          (_, el) => el?.tagName === 'P' && (el.textContent ?? '').includes('de 137'),
        ),
      ).toBeTruthy(),
    );
  });

  it('sessoes de voz avisam quando a janela nao cobre tudo e ampliam ao pedir mais', async () => {
    db.counts.voice_sessions = 431;
    db.counts.browser_sessions = 0;
    db.counts.openclaw_whatsapp_messages = 0;
    const { default: AgentSessionsPage } = await import('@/pages/AgentSessionsPage');
    render(
      <MemoryRouter>
        <AgentSessionsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(db.ranges.voice_sessions![0]).toEqual([0, 199]));
    const aviso = await screen.findByText(/Mostrando as 50 mais recentes de 431/);
    expect(aviso).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Voz \(431\)/ })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Carregar mais 200/ }));
    await waitFor(() => expect(db.ranges.voice_sessions).toContainEqual([0, 399]));
  });

  it('nao avisa nada quando a janela cobre todos os registros', async () => {
    db.counts.voice_sessions = 12;
    db.counts.browser_sessions = 3;
    db.counts.openclaw_whatsapp_messages = 5;
    const { default: AgentSessionsPage } = await import('@/pages/AgentSessionsPage');
    render(
      <MemoryRouter>
        <AgentSessionsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(db.ranges.voice_sessions?.length).toBeGreaterThan(0));
    expect(screen.queryByText(/Carregar mais/)).toBeNull();
  });
});
