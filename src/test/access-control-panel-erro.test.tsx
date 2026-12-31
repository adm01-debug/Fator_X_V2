/**
 * Falha nas consultas de países e do log de bloqueios não pode virar "vazio":
 * "nenhum país listado" significa "todos liberados", e "nenhum bloqueio" significa
 * que ninguém foi barrado.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@/hooks/use-data', () => ({
  useWorkspaceId: () => ({ data: 'ws-1', isLoading: false }),
}));
vi.mock('@/services/accessControlService', () => ({
  listIpWhitelist: vi.fn().mockResolvedValue([]),
  listAllowedCountries: vi.fn().mockRejectedValue(new Error('rls countries')),
  listAccessBlockedLog: vi.fn().mockRejectedValue(new Error('rls log')),
  addIpWhitelist: vi.fn(),
  toggleIpWhitelist: vi.fn(),
  deleteIpWhitelist: vi.fn(),
  addAllowedCountry: vi.fn(),
  deleteAllowedCountry: vi.fn(),
  validateAccess: vi.fn(),
}));

import { AccessControlPanel } from '@/components/security/AccessControlPanel';

const montar = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AccessControlPanel />
    </QueryClientProvider>,
  );

describe('AccessControlPanel — erro de consulta', () => {
  it('países: mostra o erro e não afirma que a lista está vazia', async () => {
    montar();
    await userEvent.click(screen.getByRole('tab', { name: 'Países Permitidos' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(/Nenhum país listado/)).not.toBeInTheDocument();
  });

  it('log: mostra o erro e não afirma que não houve bloqueio', async () => {
    montar();
    await userEvent.click(screen.getByRole('tab', { name: 'Bloqueios Recentes' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Nenhum bloqueio registrado.')).not.toBeInTheDocument();
  });
});
