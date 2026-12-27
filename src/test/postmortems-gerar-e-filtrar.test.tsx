import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const svc = vi.hoisted(() => ({
  incidentes: vi.fn(),
  gamedays: vi.fn(),
  gerar: vi.fn(),
}));
const PMS = [
  { id: 'pm-1', title: 'Queda do gateway', severity: 'SEV1', status: 'draft' },
  { id: 'pm-2', title: 'Lentidão na busca', severity: 'SEV3', status: 'published' },
].map((p) => ({
  ...p,
  incident_source: 'manual',
  summary: null,
  root_cause: null,
  lessons_learned: null,
  published_at: null,
  created_at: '2026-12-01T10:00:00.000Z',
}));

vi.mock('@/hooks/use-data', () => ({ useWorkspaceId: () => ({ data: 'ws-1' }) }));
vi.mock('@/services/postmortemService', () => ({
  listRecentIncidentRuns: svc.incidentes,
  listRecentGameDays: svc.gamedays,
  generateFromIncident: svc.gerar,
  generateFromGameday: vi.fn(),
}));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (tabela: string) => {
      const c: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'in', 'order']) c[m] = () => c;
      c.then = (ok: (v: unknown) => unknown) =>
        Promise.resolve({ data: tabela === 'postmortems' ? PMS : [], error: null }).then(ok);
      return c;
    },
  },
}));

import PostmortemsPage from '@/pages/PostmortemsPage';

const Rota = () => <p data-testid="rota">{useLocation().pathname}</p>;

function abrir() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/observability/postmortems']}>
        <Routes>
          <Route path="/observability/postmortems" element={<PostmortemsPage />} />
          <Route path="*" element={<Rota />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('postmortems: gerar e filtrar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    svc.incidentes.mockResolvedValue([
      { id: 'inc-1', started_at: null, status: 'succeeded', triggered_by: 'alerta de custo' },
    ]);
    svc.gamedays.mockResolvedValue([]);
    svc.gerar.mockResolvedValue('pm-9');
  });

  it('gera a partir do incidente e abre o editor', async () => {
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: /gerar de incidente/i }));
    fireEvent.click(await screen.findByRole('button', { name: /alerta de custo/i }));
    expect(await screen.findByTestId('rota')).toHaveTextContent('/observability/postmortems/pm-9');
    expect(svc.gerar).toHaveBeenCalledWith('inc-1');
  });

  it('mostra o erro quando não consegue ler as origens', async () => {
    svc.incidentes.mockRejectedValue(new Error('sem permissão'));
    abrir();
    fireEvent.click(await screen.findByRole('button', { name: /gerar de incidente/i }));
    expect(await screen.findByText(/não foi possível carregar incidentes/i)).toBeInTheDocument();
  });

  it('busca pelo título sem diferenciar maiúsculas', async () => {
    abrir();
    await screen.findByText('Queda do gateway');
    fireEvent.change(screen.getByLabelText('Buscar pelo título'), {
      target: { value: 'LENTIDÃO' },
    });
    await waitFor(() => expect(screen.queryByText('Queda do gateway')).not.toBeInTheDocument());
    expect(screen.getByText('Lentidão na busca')).toBeInTheDocument();
  });
});
