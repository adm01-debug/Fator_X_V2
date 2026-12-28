import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ getSession: vi.fn(), listGameDays: vi.fn() }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: h.getSession,
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ updatePassword: vi.fn() }) }));
vi.mock('@/hooks/use-data', () => ({ useWorkspaceId: () => ({ data: 'ws1' }) }));
vi.mock('@/services/gameDayService', async (original) => ({
  ...(await original<object>()),
  listGameDays: h.listGameDays,
}));

import GameDaysPage from '@/pages/GameDaysPage';
import ResetPasswordPage from '@/pages/ResetPasswordPage';

const token = (metodo: string) => `x.${btoa(JSON.stringify({ amr: [{ method: metodo }] }))}.y`;
const abrir = (tela: React.ReactElement) => render(<MemoryRouter>{tela}</MemoryRouter>);

beforeEach(() => vi.clearAllMocks());

describe('redefinir senha', () => {
  it('abre o formulário quando a sessão veio do link, mesmo sem evento nem hash', async () => {
    h.getSession.mockResolvedValue({ data: { session: { access_token: token('otp') } } });
    abrir(<ResetPasswordPage />);
    await waitFor(() => expect(document.querySelector('input[type="password"]')).not.toBeNull());
  });

  it('sessão de quem entrou com senha não abre o formulário', async () => {
    h.getSession.mockResolvedValue({ data: { session: { access_token: token('password') } } });
    abrir(<ResetPasswordPage />);
    await waitFor(() => expect(h.getSession).toHaveBeenCalled());
    expect(document.querySelector('input[type="password"]')).toBeNull();
  });
});

describe('game days', () => {
  it('falha de leitura mostra o erro, não "Carregando" nem lista vazia', async () => {
    h.listGameDays.mockRejectedValue(new Error('banco fora'));
    abrir(<GameDaysPage />);
    expect(await screen.findByRole('button', { name: /tentar/i })).toBeInTheDocument();
    expect(screen.queryByText(/Nenhum Game Day agendado/)).toBeNull();
  });
});
