import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Etapa 273 (UI-DEAD-01): o botao "marcar como lida" era um <Button> DENTRO de
// uma linha que ja e o controle (role="button"). O clique chamava markOneRead
// pelo botao e de novo por bubbling — duas chamadas para o mesmo id. Estes
// testes falham se o handler voltar para dentro da linha.

const mocks = vi.hoisted(() => ({
  markOneRead: vi.fn(() => Promise.resolve()),
  markAllAsRead: vi.fn(() => Promise.resolve()),
  notificacoes: [
    {
      id: 'n1',
      channel: 'whatsapp',
      subject: 'Teste',
      body: 'corpo',
      status: 'sent',
      created_at: new Date().toISOString(),
    },
  ],
}));

vi.mock('@/hooks/useNotifications', () => ({
  useNotifications: () => ({
    notifications: mocks.notificacoes,
    unreadCount: 1,
    loading: false,
    markOneRead: mocks.markOneRead,
    markAllAsRead: mocks.markAllAsRead,
  }),
}));

import { NotificationBell } from '@/components/shared/NotificationBell';

beforeEach(() => {
  mocks.markOneRead.mockClear();
  mocks.markAllAsRead.mockClear();
});

describe('NotificationBell — marcar uma como lida (etapa 273)', () => {
  it('um clique na linha chama markOneRead exatamente uma vez', () => {
    render(<NotificationBell />);
    fireEvent.click(screen.getByRole('button', { name: /Notificações/ }));

    fireEvent.click(screen.getByText('Teste'));

    expect(mocks.markOneRead).toHaveBeenCalledTimes(1);
    expect(mocks.markOneRead).toHaveBeenCalledWith('n1');
  });

  it('nao existe botao aninhado repetindo a acao da linha', () => {
    render(<NotificationBell />);
    fireEvent.click(screen.getByRole('button', { name: /Notificações/ }));

    const botoes = screen.getAllByRole('button');
    expect(
      botoes.some((b) => /marcar como lida/i.test(b.getAttribute('aria-label') ?? '')),
    ).toBe(false);

    // Clicar no proprio check tambem cai na linha, ainda uma unica vez.
    const linha = screen.getByText('Teste').closest('[role="button"]');
    const check = linha?.querySelector('svg');
    if (check) fireEvent.click(check);
    expect(mocks.markOneRead).toHaveBeenCalledTimes(1);
  });
});
