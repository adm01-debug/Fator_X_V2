import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  signInWithPassword: vi.fn(),
  role: vi.fn(),
  unsubscribe: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: mocks.unsubscribe } } }),
      getSession: () => Promise.resolve({ data: { session: null } }),
      signInWithPassword: mocks.signInWithPassword,
      signOut: vi.fn(),
    },
    rpc: mocks.rpc,
    from: (table: string) =>
      table === 'auth_attempts'
        ? { insert: vi.fn() }
        : { select: () => ({ eq: () => ({ maybeSingle: mocks.role }) }) },
  },
}));
vi.mock('@/integrations/supabase/externalClient', () => ({ syncExternalAuth: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn() } }));

import { AuthProvider, useAuth } from '@/contexts/AuthContext';

const EMAIL = 'admin@example.invalid';

// Respostas por nome de RPC: o mesmo mock atende o guard de login, o status de
// 2FA e a autoridade de papel.
function rpcFixture({ mfaValido }: { mfaValido: boolean | Error }) {
  mocks.rpc.mockImplementation((fn: string) => {
    if (fn === 'check_auth_security') {
      return Promise.resolve({ data: { allowed: true }, error: null });
    }
    if (fn === 'get_my_2fa_status')
      return Promise.resolve({ data: [{ enabled: false }], error: null });
    if (fn === 'is_mfa_valid_for_role') {
      return mfaValido instanceof Error
        ? Promise.resolve({ data: null, error: { message: mfaValido.message } })
        : Promise.resolve({ data: mfaValido, error: null });
    }
    return Promise.resolve({ data: 'id', error: null });
  });
}

async function signInAs(role: string) {
  mocks.role.mockResolvedValue({ data: { role_key: role } });
  const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(async () => {
    await result.current.signIn(EMAIL, 'fixture-password');
  });
  return result;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.signInWithPassword.mockResolvedValue({
    error: null,
    data: { user: { id: 'user-admin', email: EMAIL } },
  });
});

describe('admin sem segundo fator não entra (etapa 11§1.A L290)', () => {
  it('política reprovando mantém a tela de ativação pendente', async () => {
    rpcFixture({ mfaValido: false });
    const result = await signInAs('workspace_admin');
    expect(result.current.pendingMfaSetup).toEqual({ isAdmin: true, email: EMAIL });
  });

  it('falha ao consultar a política também bloqueia em vez de liberar', async () => {
    rpcFixture({ mfaValido: new Error('permission denied') });
    const result = await signInAs('workspace_admin');
    expect(result.current.pendingMfaSetup).toEqual({ isAdmin: true, email: EMAIL });
  });

  it('admin com o fator válido entra normalmente', async () => {
    rpcFixture({ mfaValido: true });
    const result = await signInAs('workspace_admin');
    expect(result.current.pendingMfaSetup).toBeNull();
  });

  it('membro comum não passa pela exigência de admin', async () => {
    rpcFixture({ mfaValido: false });
    const result = await signInAs('member');
    expect(result.current.pendingMfaSetup).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalledWith('is_mfa_valid_for_role');
  });

  it('o bloqueio é montado acima das rotas', () => {
    const app = readFileSync(resolve(__dirname, '../App.tsx'), 'utf8');
    expect(app).toContain('<SecondFactorRequiredGate />');
    const gate = readFileSync(
      resolve(__dirname, '../components/security/SecondFactorRequiredGate.tsx'),
      'utf8',
    );
    expect(gate).toContain('pendingMfaSetup');
    expect(gate).toContain('TwoFactorSetup');
  });
});
