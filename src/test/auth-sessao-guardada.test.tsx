// O segundo fator só era exigido dentro do signIn (recarregar a página contornava), e o
// logout deixava rascunhos e históricos para o próximo usuário do navegador.
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), getSession: vi.fn(), role: vi.fn() }));

vi.mock('@/integrations/supabase/client', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
      getSession: mocks.getSession,
      signOut: vi.fn(() => Promise.resolve({ error: null })),
    },
    rpc: mocks.rpc,
    from: () => ({ select: () => ({ eq: mocks.role }) }),
  },
}));
vi.mock('@/integrations/supabase/externalClient', () => ({
  syncExternalAuth: vi.fn(() => Promise.resolve()),
}));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn() } }));

import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { CHAVES_DO_USUARIO } from '@/lib/limparEstadoDoNavegador';
import { DRAFTS_KEY, LEGACY_DRAFT_KEY } from '@/components/agents/wizard/draftStore';
import { PROMPT_HISTORY_KEY } from '@/components/agents/wizard/promptHistoryStore';

const LOGIN_EM = 1_700_000_000;
const token = `x.${btoa(JSON.stringify({ amr: [{ method: 'password', timestamp: LOGIN_EM }] }))}.y`;

function sessaoGuardada(
  dois: { enabled: boolean; last_verified_at?: string | null },
  papel: string,
) {
  mocks.getSession.mockResolvedValue({
    data: { session: { access_token: token, user: { id: 'u1', email: 'a@b.invalid' } } },
  });
  // Uma linha por workspace: em dois, o papel de administrador pode vir na segunda.
  mocks.role.mockResolvedValue({
    data: [{ role_key: 'viewer' }, { role_key: papel }],
    error: null,
  });
  mocks.rpc.mockImplementation((fn: string) =>
    Promise.resolve(
      fn === 'get_my_2fa_status' ? { data: [dois], error: null } : { data: false, error: null },
    ),
  );
}

async function montar() {
  const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => expect(result.current.loading).toBe(false));
  return result;
}

const iso = (segundos: number) => new Date(segundos * 1000).toISOString();

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('sessão guardada também passa pelo segundo fator', () => {
  it('2FA não verificado desde o login volta ao desafio', async () => {
    sessaoGuardada({ enabled: true, last_verified_at: iso(LOGIN_EM - 60) }, 'member');
    const result = await montar();
    expect(result.current.pending2fa).toBe(true);
  });

  it('2FA verificado depois do login não pede de novo', async () => {
    sessaoGuardada({ enabled: true, last_verified_at: iso(LOGIN_EM + 30) }, 'member');
    const result = await montar();
    expect(result.current.pending2fa).toBe(false);
  });

  it('administrador sem 2FA continua bloqueado após recarregar', async () => {
    sessaoGuardada({ enabled: false }, 'workspace_admin');
    const result = await montar();
    expect(result.current.pendingMfaSetup).toEqual({ isAdmin: true, email: 'a@b.invalid' });
  });
});

describe('logout limpa o que é do usuário', () => {
  it('a lista cobre as chaves de rascunho e histórico de prompt', () => {
    for (const chave of [DRAFTS_KEY, LEGACY_DRAFT_KEY, PROMPT_HISTORY_KEY]) {
      expect(CHAVES_DO_USUARIO).toContain(chave);
    }
  });

  it('apaga rascunhos, históricos e sessionStorage, e mantém preferências', async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } });
    const result = await montar();
    localStorage.setItem(DRAFTS_KEY, '{}');
    localStorage.setItem('nexus.savedTestRuns.v1.agente', '[]');
    localStorage.setItem('nexus-locale', 'pt-BR');
    sessionStorage.setItem('nexus.e2ee.pass:1', 'x');

    await act(async () => {
      await result.current.signOut();
    });

    expect(localStorage.getItem(DRAFTS_KEY)).toBeNull();
    expect(localStorage.getItem('nexus.savedTestRuns.v1.agente')).toBeNull();
    expect(localStorage.getItem('nexus-locale')).toBe('pt-BR');
    expect(sessionStorage.length).toBe(0);
  });
});
