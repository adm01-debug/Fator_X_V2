import { describe, it, expect, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import { NotificationsDrawer } from '@/components/shared/NotificationsDrawer';

const mocks = vi.hoisted(() => ({
  canais: [] as string[],
  removeChannel: vi.fn(),
  aoInserirTrace: null as null | ((p: { new: Record<string, unknown> }) => void),
  lerPreferencias: vi.fn(() => Promise.resolve({ errors: false })),
}));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    channel: (nome: string) => {
      mocks.canais.push(nome);
      const canal = {
        on: (_tipo: string, _filtro: unknown, cb: typeof mocks.aoInserirTrace) => {
          if (nome === 'notifications-traces') mocks.aoInserirTrace = cb;
          return canal;
        },
        subscribe: () => canal,
      };
      return canal;
    },
    removeChannel: mocks.removeChannel,
  },
}));
vi.mock('@/services/userFilterPreferencesService', () => ({
  getUserFilters: mocks.lerPreferencias,
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

describe('NotificationsDrawer — realtime x preferências', () => {
  it('não recria os canais quando as preferências chegam, e respeita o que foi desligado', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <NotificationsDrawer />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(mocks.lerPreferencias).toHaveBeenCalled());
    await act(async () => {});

    expect(mocks.canais).toEqual([
      'notifications-traces',
      'notifications-agents',
      'notifications-evals',
    ]);
    expect(mocks.removeChannel).not.toHaveBeenCalled();

    act(() => mocks.aoInserirTrace?.({ new: { id: 't1', event: 'falha', level: 'error' } }));
    expect(toast.error).not.toHaveBeenCalled();
  });
});
