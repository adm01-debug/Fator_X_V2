/**
 * No bloqueio obrigatório de 2FA a tela some quando `onEnabled` dispara. Ela disparava junto com a
 * ativação e o administrador nunca via os códigos de recuperação, que só aparecem uma vez.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const enable = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/use2FA', () => ({
  use2FA: () => ({
    enabled: false,
    loading: false,
    error: null,
    generateSecret: () => Promise.resolve({ secret: 'ABC', uri: 'otpauth://x', qrDataUrl: '' }),
    enable,
    disable: vi.fn(),
  }),
}));

import { TwoFactorSetup } from '@/components/security/TwoFactorSetup';

async function ativar(onEnabled: () => void) {
  render(<TwoFactorSetup onEnabled={onEnabled} />);
  fireEvent.click(screen.getByRole('button', { name: /ativar 2fa/i }));
  const campo = await screen.findByRole('textbox');
  fireEvent.change(campo, { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: /confirmar|verificar|ativar/i }));
  await waitFor(() => expect(enable).toHaveBeenCalled());
}

describe('códigos de recuperação no 2FA obrigatório', () => {
  beforeEach(() => enable.mockReset());

  it('mostra os códigos e só libera depois da confirmação', async () => {
    enable.mockResolvedValue(['cod-1', 'cod-2']);
    const onEnabled = vi.fn();
    await ativar(onEnabled);
    expect(await screen.findByText(/cod-1/)).toBeInTheDocument();
    expect(onEnabled).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /guardei os códigos/i }));
    expect(onEnabled).toHaveBeenCalledTimes(1);
  });

  it('sem códigos para mostrar, libera direto', async () => {
    enable.mockResolvedValue([]);
    const onEnabled = vi.fn();
    await ativar(onEnabled);
    await waitFor(() => expect(onEnabled).toHaveBeenCalledTimes(1));
  });
});
