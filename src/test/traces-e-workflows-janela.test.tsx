import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const estadoTraces = {
  rows: [] as unknown[],
  count: 0,
  ranges: [] as Array<[number, number]>,
  selects: [] as string[],
};

vi.mock('@/integrations/supabase/externalClient', () => {
  const builder = (tabela: string) => {
    const b: Record<string, unknown> = {};
    const self = () => b;
    const result = () => ({ data: estadoTraces.rows, error: null, count: estadoTraces.count });
    b.select = (cols: string) => {
      if (tabela === 'traces') estadoTraces.selects.push(cols);
      return b;
    };
    b.eq = self;
    b.in = self;
    b.order = self;
    b.range = (from: number, to: number) => {
      if (tabela !== 'traces') return Promise.resolve({ data: [], error: null, count: 0 });
      estadoTraces.ranges.push([from, to]);
      return Promise.resolve(result());
    };
    b.then = (resolve: (value: unknown) => unknown) => resolve(result());
    return b;
  };
  return { supabaseExternal: { from: (tabela: string) => builder(tabela) } };
});

const estadoDb = {
  workflows: [] as unknown[],
  runsPaginas: [] as unknown[][],
  runsRanges: [] as Array<[number, number]>,
  runsInvocacoes: 0,
};

vi.mock('@/integrations/supabase/client', () => {
  const builder = (tabela: string) => {
    const b: Record<string, unknown> = {};
    const self = () => b;
    b.select = self;
    b.eq = self;
    b.order = self;
    b.in = self;
    b.insert = self;
    b.delete = self;
    b.range = (from: number, to: number) => {
      estadoDb.runsRanges.push([from, to]);
      const idx = estadoDb.runsInvocacoes;
      estadoDb.runsInvocacoes += 1;
      return Promise.resolve({ data: estadoDb.runsPaginas[idx] ?? [], error: null });
    };
    b.then = (resolve: (value: unknown) => unknown) => {
      if (tabela === 'agent_workflows') return resolve({ data: estadoDb.workflows, error: null });
      return resolve({ data: [], error: null });
    };
    return b;
  };
  return {
    supabase: {
      from: (tabela: string) => builder(tabela),
      auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    },
  };
});

vi.mock('@/hooks/use-data', () => ({ useWorkspaceId: () => ({ data: 'ws1' }) }));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

// Radix (Slider/ScrollArea) usa ResizeObserver, ausente no jsdom.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import TracesTimelinePage from '@/pages/TracesTimelinePage';
import AgentWorkflowsPage from '@/pages/AgentWorkflowsPage';

const traceRow = (i: number) => ({
  id: `t${i}`,
  trace_id: `trace-${i}`,
  root_name: 'llm-gateway.handle',
  created_at: new Date().toISOString(),
  start_time: '2026-12-27T12:00:00.000Z',
  end_time: '2026-12-27T12:00:00.010Z',
  status: 'ok',
});

const runRow = (workflowId: string, i: number, status = 'completed') => ({
  id: `${workflowId}-r${i}`,
  workflow_id: workflowId,
  status,
  started_at: new Date(Date.now() - i * 1000).toISOString(),
  completed_at: null,
  error_message: null,
});

beforeEach(() => {
  estadoTraces.rows = [];
  estadoTraces.count = 0;
  estadoTraces.ranges = [];
  estadoTraces.selects = [];
  estadoDb.workflows = [];
  estadoDb.runsPaginas = [];
  estadoDb.runsRanges = [];
  estadoDb.runsInvocacoes = 0;
});

describe('TracesTimelinePage - janela expansível', () => {
  it('pede a contagem exata e avisa quando a janela é menor que o total', async () => {
    estadoTraces.count = 350;
    // 30 linhas bastam para provar a janela: 200 estouravam o testTimeout de 20s no CI
    // (Recharts + agregacoes sobre 200 traces levavam ~14s aqui e >20s no runner).
    estadoTraces.rows = Array.from({ length: 30 }, (_, i) => traceRow(i));

    render(
      <MemoryRouter>
        <TracesTimelinePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText(/Mostrando 30 de 350/)).toBeInTheDocument());
    expect(estadoTraces.selects[0]).toContain('trace_id'); // lê de `traces`, não de `trace_events`
    expect(estadoTraces.ranges[0]).toEqual([0, 199]);

    fireEvent.click(screen.getByRole('button', { name: /Carregar mais 200/i }));

    await waitFor(() => expect(estadoTraces.ranges).toContainEqual([0, 399]));
  });

  it('não mostra o aviso quando a janela cobre todo o histórico', async () => {
    estadoTraces.count = 12;
    estadoTraces.rows = Array.from({ length: 12 }, (_, i) => traceRow(i));

    render(
      <MemoryRouter>
        <TracesTimelinePage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('12')).toBeInTheDocument());
    expect(screen.queryByText(/Mostrando 12 de 12/)).toBeNull();
  });
});

describe('AgentWorkflowsPage - última execução por workflow', () => {
  it('continua buscando runs até cobrir todos os workflows', async () => {
    estadoDb.workflows = [
      { id: 'wf1', name: 'A', description: null, status: 'active', agent_id: null },
      { id: 'wf2', name: 'B', description: null, status: 'draft', agent_id: null },
      { id: 'wf3', name: 'C', description: null, status: 'active', agent_id: null },
    ];
    estadoDb.runsPaginas = [
      Array.from({ length: 200 }, (_, i) => runRow(i % 2 === 0 ? 'wf1' : 'wf2', i)),
      [runRow('wf3', 500)],
    ];

    render(
      <MemoryRouter>
        <AgentWorkflowsPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('C')).toBeInTheDocument());
    await waitFor(() => expect(estadoDb.runsRanges).toContainEqual([200, 399]));
    expect(estadoDb.runsRanges[0]).toEqual([0, 199]);
  });
});
