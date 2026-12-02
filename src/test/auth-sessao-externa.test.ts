import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * `syncExternalAuth` só agia quando HAVIA sessão. No logout o `if` não tinha
 * `else`, e como o client externo usa `persistSession: false`, o token do
 * usuário anterior continuava em memória — o próximo usuário no mesmo
 * navegador consultava o banco com a credencial de quem saiu.
 */
const getSession = vi.fn();
const setSession = vi.fn();
const signOut = vi.fn();

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: () => getSession() } },
  isSupabaseConfigured: true,
}));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      setSession: (...a: unknown[]) => setSession(...a),
      signOut: (...a: unknown[]) => signOut(...a),
    },
  }),
}));

describe('syncExternalAuth', () => {
  beforeEach(() => {
    vi.resetModules();
    getSession.mockReset();
    setSession.mockReset();
    signOut.mockReset();
    setSession.mockResolvedValue({ error: null });
    signOut.mockResolvedValue({ error: null });
  });

  it('com sessão, repassa o access_token para o client externo', async () => {
    getSession.mockResolvedValue({
      data: { session: { access_token: 'at-1', refresh_token: 'rt-1' } },
    });
    const { syncExternalAuth } = await import('@/integrations/supabase/externalClient');
    await syncExternalAuth();
    expect(setSession).toHaveBeenCalledWith({ access_token: 'at-1', refresh_token: 'rt-1' });
    expect(signOut).not.toHaveBeenCalled();
  });

  it('sem sessão (logout), limpa a sessão do client externo', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    const { syncExternalAuth } = await import('@/integrations/supabase/externalClient');
    await syncExternalAuth();
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(setSession).not.toHaveBeenCalled();
  });

  it('falha ao ler a sessão não propaga erro para quem chama', async () => {
    getSession.mockRejectedValue(new Error('rede caiu'));
    const { syncExternalAuth } = await import('@/integrations/supabase/externalClient');
    await expect(syncExternalAuth()).resolves.toBeUndefined();
  });
});
