import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Etapa 268 (PERF-05): o value do AuthProvider era um objeto literal e as seis
// acoes eram recriadas a cada render, entao todo consumidor de useAuth
// re-renderizava junto. Estes testes provam que a identidade agora e estavel —
// nao passariam antes da mudanca.

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  unsubscribe: vi.fn(),
  authListener: null as null | ((event: string, session: unknown) => void),
}));

vi.mock('@/integrations/supabase/client', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      onAuthStateChange: (cb: (event: string, session: unknown) => void) => {
        mocks.authListener = cb;
        return { data: { subscription: { unsubscribe: mocks.unsubscribe } } };
      },
      getSession: mocks.getSession,
      signOut: vi.fn(() => Promise.resolve({ error: null })),
    },
    rpc: vi.fn(() => Promise.resolve({ data: null, error: null })),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null }) }) }) }),
  },
}));
vi.mock('@/integrations/supabase/externalClient', () => ({
  syncExternalAuth: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn() } }));

import { AuthProvider, useAuth } from '@/contexts/AuthContext';

/** Renderiza, espera o loading cair, e devolve o value atual e o re-render. */
async function montar() {
  const identidades: unknown[] = [];
  const { result, rerender } = renderHook(
    () => {
      const ctx = useAuth();
      identidades.push(ctx);
      return ctx;
    },
    { wrapper: AuthProvider },
  );
  await waitFor(() => expect(result.current.loading).toBe(false));
  return { result, rerender, identidades };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ data: { session: null } });
});

describe('AuthContext — estabilidade de identidade do value', () => {
  it('re-render do provider sem mudar estado entrega o MESMO objeto', async () => {
    const { rerender, identidades } = await montar();
    const antes = identidades[identidades.length - 1];
    rerender();
    const depois = identidades[identidades.length - 1];
    // Referencia, nao igualdade profunda: useContext compara identidade.
    expect(depois).toBe(antes);
  });

  it('as acoes sao as mesmas referencias entre renders', async () => {
    const { rerender, identidades } = await montar();
    const antes = identidades[identidades.length - 1] as Record<string, unknown>;
    rerender();
    const depois = identidades[identidades.length - 1] as Record<string, unknown>;
    for (const acao of ['signUp', 'signIn', 'signOut', 'resetPassword', 'updatePassword', 'clearPending2fa']) {
      expect(depois[acao], acao).toBe(antes[acao]);
    }
  });

  it('o value MUDA quando o estado de auth muda — memoizar nao pode congelar', async () => {
    const { identidades } = await montar();
    const antes = identidades[identidades.length - 1];

    await act(async () => {
      mocks.authListener?.('SIGNED_IN', {
        user: { id: 'u1', email: 'a@b.invalid' },
        access_token: 't',
      });
    });

    await waitFor(() => {
      const ultimo = identidades[identidades.length - 1] as { user: unknown };
      expect(ultimo.user).not.toBeNull();
    });
    expect(identidades[identidades.length - 1]).not.toBe(antes);
  });
});
