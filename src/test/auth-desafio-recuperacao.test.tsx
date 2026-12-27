// Com o desafio também na sessão restaurada, quem tem 2FA passa por ele no link de
// recuperação de senha: verificar não pode tirar a pessoa do formulário de nova senha.
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ completePending2fa: vi.fn(), replace: vi.fn() }));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    pending2fa: true,
    clearPending2fa: vi.fn(),
    completePending2fa: mocks.completePending2fa,
  }),
}));
vi.mock('@/components/security/TwoFactorChallenge', () => ({
  TwoFactorChallenge: ({ onVerified }: { onVerified: () => void }) => (
    <button onClick={onVerified}>verificar</button>
  ),
}));

import { TwoFactorChallengeGate } from '@/components/security/TwoFactorChallengeGate';

function verificarEm(pathname: string) {
  vi.stubGlobal('location', { pathname, replace: mocks.replace });
  render(
    <MemoryRouter>
      <TwoFactorChallengeGate />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByText('verificar'));
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe('desafio de segundo fator verificado', () => {
  it('no link de recuperação fecha o desafio sem sair da página', () => {
    verificarEm('/reset-password');
    expect(mocks.completePending2fa).toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it('nas demais telas segue recarregando o app', () => {
    verificarEm('/auth');
    expect(mocks.replace).toHaveBeenCalledWith('/');
    expect(mocks.completePending2fa).not.toHaveBeenCalled();
  });
});
