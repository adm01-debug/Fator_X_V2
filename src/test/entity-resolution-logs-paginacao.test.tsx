/**
 * Etapa 258 (continuação) — a listagem de resolução de entidades cortava em
 * `limit(200)` e chamava de "Total" o que era o tamanho da página. O hook
 * `usePaginatedQuery` existia sem consumidor; esta tela passa a usá-lo.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

// A página herda o Breadcrumbs, que exige o contexto do roteador.
const renderPagina = () =>
  render(
    <MemoryRouter>
      <EntityResolutionLogsPage />
    </MemoryRouter>,
  );

const state = {
  rows: [] as unknown[],
  count: 0,
  // Só a consulta que pede contagem recebe `count`, como no PostgREST.
  opcoes: [] as Array<Record<string, unknown> | undefined>,
  ranges: [] as Array<[number, number]>,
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
    b.order = self;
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

import EntityResolutionLogsPage from '@/pages/EntityResolutionLogsPage';

const linha = (i: number) => ({
  id: `r${i}`,
  primary_entity_id: `pe${i}`,
  merged_entity_id: `me${i}`,
  resolution_method: 'exact_name',
  confidence: i === 0 ? 0.95 : 0.6,
  created_at: new Date().toISOString(),
  knowledge_entities: { name: `Entidade ${i}` },
});

describe('resolução de entidades — paginação real', () => {
  beforeEach(() => {
    state.rows = [];
    state.count = 0;
    state.ranges = [];
    state.selects = [];
    state.opcoes = [];
  });

  it('a primeira carga pede 20 registros e exibe o total do banco', async () => {
    state.count = 320;
    state.rows = Array.from({ length: 20 }, (_, i) => linha(i));

    renderPagina();

    await screen.findByText('Entidade 0');
    expect(state.ranges[0]).toEqual([0, 19]);
    expect(state.opcoes).toContainEqual({ count: 'exact', head: true });
    expect(screen.getByText('320')).toBeTruthy();
    expect(screen.getByText('1–20 de 320')).toBeTruthy();
  });

  it('avançar de página pede o intervalo seguinte ao banco', async () => {
    state.count = 320;
    state.rows = Array.from({ length: 20 }, (_, i) => linha(i));

    renderPagina();

    await screen.findByText('Entidade 0');
    fireEvent.click(screen.getByLabelText('Próxima página'));

    await waitFor(() => expect(state.ranges[1]).toEqual([20, 39]));
  });

  it('não perde o nome da entidade principal que vem do join', async () => {
    state.count = 1;
    state.rows = [linha(7)];

    renderPagina();

    await screen.findByText('Entidade 7');
    expect(state.selects.some((s) => s.includes('knowledge_entities'))).toBe(true);
  });

  it('o card de total só diz "Total" quando a listagem cabe em uma página', async () => {
    state.count = 3;
    state.rows = Array.from({ length: 3 }, (_, i) => linha(i));
    const { unmount } = renderPagina();

    await screen.findByText('Entidade 0');
    expect(screen.getByText('Total')).toBeTruthy();
    unmount();

    state.count = 320;
    state.rows = Array.from({ length: 20 }, (_, i) => linha(i));
    renderPagina();

    await screen.findByText('Entidade 0');
    expect(screen.getByText('Nesta página')).toBeTruthy();
  });
});