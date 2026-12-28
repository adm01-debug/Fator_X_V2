import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SecurityMonitoringPanel } from '@/components/security/SecurityMonitoringPanel';
import '@testing-library/jest-dom';
import type { DbRow } from '@/types/dbRow';
import { supabaseExternal } from '@/integrations/supabase/externalClient';

// Mock Supabase client
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        order: vi.fn(() => {
          const q = {
            eq: vi.fn(() => q),
            limit: vi.fn(() => Promise.resolve({ data: [] as DbRow[], error: null })),
          };
          return q;
        }),
      })),
    })),
    channel: vi.fn(() => ({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn().mockReturnThis(),
    })),
    removeChannel: vi.fn(),
  },
}));

describe('SecurityMonitoringPanel', () => {
  it('should render the monitoring central header', () => {
    render(<SecurityMonitoringPanel />);
    expect(screen.getByText(/Central de Monitoramento/i)).toBeInTheDocument();
  });

  it('should show the loading state initially', () => {
    render(<SecurityMonitoringPanel />);
    expect(screen.getByText(/Sincronizando/i)).toBeInTheDocument();
  });

  it('recarrega com o filtro novo ao trocar de aba (sem closure obsoleta)', async () => {
    const eqCalls: unknown[][] = [];
    const queryResult = { data: [], error: null };
    vi.mocked(supabaseExternal.from).mockImplementation(
      () =>
        ({
          select: () => ({
            order: () => {
              const q = {
                eq: (...args: unknown[]) => {
                  eqCalls.push(args);
                  return q;
                },
                limit: () => Promise.resolve(queryResult),
              };
              return q;
            },
          }),
        }) as unknown as ReturnType<typeof supabaseExternal.from>,
    );

    const user = userEvent.setup();
    render(<SecurityMonitoringPanel />);
    // Carga inicial usa o filtro padrão "Pendentes" → aplica eq('is_resolved', false).
    await waitFor(() => expect(eqCalls).toHaveLength(1));
    const callsAntes = vi.mocked(supabaseExternal.from).mock.calls.length;

    // Trocar para "Todos" deve buscar SEM o filtro (antes buscava com o filtro antigo).
    await user.click(screen.getByRole('tab', { name: 'Todos' }));
    await waitFor(() =>
      expect(vi.mocked(supabaseExternal.from).mock.calls.length).toBeGreaterThan(callsAntes),
    );
    expect(eqCalls).toHaveLength(1);

    // Voltar para "Pendentes" deve aplicar o filtro de novo.
    await user.click(screen.getByRole('tab', { name: 'Pendentes' }));
    await waitFor(() => expect(eqCalls.length).toBeGreaterThanOrEqual(2));
    expect(eqCalls.every((c) => c[0] === 'is_resolved' && c[1] === false)).toBe(true);
  });
});
