import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const TOTAL = 450;
const limits: number[] = [];

const makeRows = (n: number) =>
  Array.from({ length: Math.min(n, TOTAL) }, (_, i) => ({
    id: `s${i}`,
    execution_id: 'exec-1',
    step_index: i,
    chain_hash: `h${i}`,
    previous_hash: i === 0 ? null : `h${i - 1}`,
    created_at: new Date(2026, 0, 1, 0, 0, i).toISOString(),
    metadata: null,
  }));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: () => ({
      select: () => ({
        order: () => ({
          limit: (n: number) => {
            limits.push(n);
            return Promise.resolve({ data: makeRows(n), error: null, count: TOTAL });
          },
        }),
      }),
    }),
  },
}));

import ForensicSnapshotsPage from '@/pages/ForensicSnapshotsPage';

const renderPage = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ForensicSnapshotsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('snapshots forenses - janela expansivel', () => {
  beforeEach(() => {
    limits.length = 0;
  });

  it('avisa quantos snapshots ficaram fora do calculo da cadeia', async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText(/250 snapshots mais antigos/)).toBeTruthy());
    expect(screen.getByText(/Carregar mais 200/)).toBeTruthy();
  });

  it('amplia a janela ao carregar mais e so esconde o aviso quando cobre o total', async () => {
    renderPage();
    fireEvent.click(await screen.findByText(/Carregar mais 200/));
    await waitFor(() => expect(limits).toContain(400));
    await waitFor(() => expect(screen.getByText(/50 snapshots mais antigos/)).toBeTruthy());

    fireEvent.click(screen.getByText(/Carregar mais 200/));
    await waitFor(() => expect(limits).toContain(450));
    await waitFor(() => expect(screen.queryByText(/Carregar mais 200/)).toBeNull());
  });
});
