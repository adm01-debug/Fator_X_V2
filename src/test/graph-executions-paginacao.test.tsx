import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const state = {
  rows: [] as unknown[],
  count: 0,
  // Só a consulta que pede contagem recebe `count`, como no PostgREST.
  opcoes: [] as Array<Record<string, unknown> | undefined>,
  ranges: [] as Array<[number, number]>,
  orders: [] as string[],
  selects: [] as string[],
};

vi.mock('@/integrations/supabase/externalClient', () => {
  const builder = () => {
    const b: Record<string, unknown> = {};
    const self = () => b;
    let pediuContagem = false;
    const result = () => ({ data: state.rows, error: null, count: pediuContagem ? state.count : null });
    b.select = (cols: string, opcoes?: Record<string, unknown>) => {
      state.selects.push(cols);
      state.opcoes.push(opcoes);
      pediuContagem = opcoes?.count === 'exact';
      return b;
    };
    b.eq = self;
    b.order = (col: string) => {
      state.orders.push(col);
      return b;
    };
    b.range = (from: number, to: number) => {
      state.ranges.push([from, to]);
      return Promise.resolve(result());
    };
    b.then = (resolve: (value: unknown) => unknown) => resolve(result());
    return b;
  };
  return { supabaseExternal: { from: () => builder() } };
});

vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import GraphExecutionsPage from '@/pages/GraphExecutionsPage';

const execucao = (i: number) => ({
  id: `g${i}`,
  graph_id: 'graph-1',
  user_id: 'u1',
  workspace_id: null,
  input: `entrada ${i}`,
  status: i === 0 ? 'running' : 'completed',
  current_node_id: null,
  trace: [],
  final_output: null,
  total_cost_cents: 10,
  error_message: null,
  started_at: new Date().toISOString(),
  ended_at: new Date().toISOString(),
});

const renderPagina = () =>
  render(
    <MemoryRouter>
      <GraphExecutionsPage />
    </MemoryRouter>,
  );

describe('execuções de grafos — paginação real', () => {
  beforeEach(() => {
    state.rows = [];
    state.count = 0;
    state.ranges = [];
    state.orders = [];
    state.selects = [];
    state.opcoes = [];
  });

  it('pede 20 por página ordenado por started_at e mostra o total do banco', async () => {
    state.count = 480;
    state.rows = Array.from({ length: 20 }, (_, i) => execucao(i));

    renderPagina();

    await screen.findByText('entrada 0');
    expect(state.ranges[0]).toEqual([0, 19]);
    expect(state.orders).toContain('started_at');
    expect(state.opcoes).toContainEqual({ count: 'exact', head: true });
    expect(screen.getByText('480')).toBeTruthy();
    expect(screen.getByText('1–20 de 480')).toBeTruthy();
  });

  it('avançar de página alcança execuções antigas que o limit(200) escondia', async () => {
    state.count = 480;
    state.rows = Array.from({ length: 20 }, (_, i) => execucao(i));

    renderPagina();

    await screen.findByText('entrada 0');
    fireEvent.click(screen.getByLabelText('Próxima página'));

    await waitFor(() => expect(state.ranges[1]).toEqual([20, 39]));
  });

  it('não é uma janela fixa: a página 24 existe quando há 480 registros', async () => {
    state.count = 480;
    state.rows = Array.from({ length: 20 }, (_, i) => execucao(i));

    renderPagina();

    await screen.findByText('entrada 0');
    expect(screen.getByText('1/24')).toBeTruthy();
  });
});