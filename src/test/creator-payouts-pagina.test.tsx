/**
 * Etapa 184 do `docs/qa/04-PLANO.md` (item D-01 do inventário de regras).
 *
 * O ANTES: a página tinha `isLoading` e nenhum ramo de erro, e com zero linhas os
 * quatro cartões mostravam R$ 0,00 e "0 ciclos" — indistinguível de "o relatório
 * não existe", que é o caso real (nenhum código do repositório escreve em
 * `creator_payouts`). O aviso dizia que os ciclos eram gerados automaticamente,
 * o que também não é verdade.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import CreatorPayoutsPage from '@/pages/CreatorPayoutsPage';

const select = vi.fn();

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: () => ({
      select: () => {
        const p = select() as Promise<{ data: unknown[] | null; error: unknown }>;
        const chain = {
          order: () => p,
        };
        return chain;
      },
    }),
  },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u-1' } }),
}));

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <CreatorPayoutsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CreatorPayoutsPage (etapa 184)', () => {
  beforeEach(() => select.mockReset());

  it('sem ciclos, explica que o cálculo de repasse não está ativo', async () => {
    select.mockReturnValue(Promise.resolve({ data: [], error: null }));
    renderPage();
    expect(await screen.findByText(/cálculo de repasse ainda não está ativo/i)).toBeTruthy();
    // O texto antigo afirmava geração automática, que não existe.
    expect(screen.queryByText(/gerados automaticamente/i)).toBeNull();
  });

  it('aponta para a tela que tem dado de venda', async () => {
    select.mockReturnValue(Promise.resolve({ data: [], error: null }));
    renderPage();
    const link = await screen.findByRole('link', { name: /Marketplace Monetizado/i });
    expect(link.getAttribute('href')).toBe('/marketplace-pro');
  });

  it('erro de consulta mostra o motivo e o botão de recarregar', async () => {
    select.mockReturnValue(Promise.resolve({ data: null, error: new Error('permission denied') }));
    renderPage();
    expect(await screen.findByText(/Não foi possível carregar os payouts/i)).toBeTruthy();
    expect(screen.getByText(/permission denied/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Recarregar/i })).toBeTruthy();
  });
});
