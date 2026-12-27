import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { supabase, isSupabaseConfigured } from '@/integrations/supabase/client';
import { syncExternalAuth } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';
import { limparEstadoDoNavegador } from '@/lib/limparEstadoDoNavegador';
import type { User, Session } from '@supabase/supabase-js';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signUp: (email: string, password: string) => Promise<{ error: Error | null }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null; needs2fa?: boolean }>;
  pending2fa: boolean;
  clearPending2fa: () => Promise<void>;
  /** Desafio verificado sem recarregar a página (link de recuperação de senha). */
  completePending2fa: () => void;
  /**
   * Preenchido quando a politica de acesso recusa a sessao de um administrador
   * sem segundo fator (`is_mfa_valid_for_role()` reprovou). O gate mantem o app
   * coberto ate a ativacao terminar.
   */
  pendingMfaSetup: { isAdmin: true; email: string } | null;
  /** Chamado pelo gate quando o TOTP foi ativado: libera a sessao. */
  completePendingMfaSetup: () => void;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error: Error | null }>;
  updatePassword: (password: string) => Promise<{ error: Error | null }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/** Instante (em segundos) em que esta sessão autenticou, lido do claim `amr` do token. */
function autenticadoEm(accessToken: string | undefined): number {
  try {
    const corpo = String(accessToken).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { amr } = JSON.parse(atob(corpo)) as { amr?: Array<{ timestamp?: number }> };
    const instantes = (amr ?? []).map((m) => m.timestamp).filter((t) => typeof t === 'number');
    return instantes.length ? Math.min(...(instantes as number[])) : -Infinity;
  } catch {
    return -Infinity;
  }
}

/**
 * O que falta para a sessão valer: `desafio` (tem 2FA e não verificou desde `desde`)
 * ou `ativacao` (administrador sem 2FA). No login, `desde` é infinito: verificação
 * anterior nunca serve.
 */
async function pendenciaDeSegundoFator(
  userId: string,
  desde: number,
): Promise<'desafio' | 'ativacao' | null> {
  // Uma linha por workspace: quem está em dois tem duas. Erro de leitura não
  // vira "não é admin" — a política do banco, abaixo, decide.
  const { data: roles, error: rolesError } = await supabase
    .from('user_roles')
    .select('role_key')
    .eq('user_id', userId);
  const podeSerAdmin =
    Boolean(rolesError) || (roles ?? []).some((r) => r.role_key === 'workspace_admin');

  // Espelha `is_mfa_valid_for_role()`: o segundo fator do produto é o TOTP
  // em `user_2fa`, não o AAL2 do Supabase Auth.
  const { data: status, error: statusError } = await supabase.rpc('get_my_2fa_status');
  if (statusError) logger.warn('get_my_2fa_status falhou', { error: statusError.message });
  const row = Array.isArray(status) ? status[0] : status;
  if (row?.enabled) {
    const verificadoEm = row.last_verified_at ? Date.parse(row.last_verified_at) / 1000 : NaN;
    return verificadoEm >= desde ? null : 'desafio';
  }

  if (podeSerAdmin) {
    // A autoridade e a politica do banco, nao o papel no cliente: perfil
    // pode ter sido alterado entre a leitura da role e a exigencia.
    const { data: mfaValido, error: mfaError } = await supabase.rpc('is_mfa_valid_for_role');
    // Falha ao consultar tambem bloqueia: liberar por erro seria bypass.
    if (mfaError || mfaValido !== true) {
      logger.warn('Admin sem segundo fator valido para o papel', {
        userId,
        motivo: mfaError?.message ?? 'politica reprovou',
      });
      return 'ativacao';
    }
  }
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);

  const [pending2fa, setPending2fa] = useState(false);
  const [pendingMfaSetup, setPendingMfaSetup] = useState<{ isAdmin: true; email: string } | null>(
    null,
  );
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    // Enquanto a sessao guardada nao passou pelo segundo fator, `loading` nao cai.
    let conferida = false;
    const liberar = () => {
      conferida = true;
      setLoading(false);
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      // TOKEN_REFRESHED entrega uma sessao nova a cada ~1h com o MESMO usuario:
      // trocar o objeto faz o efeito de todo consumidor com `[user]` remontar.
      setUser((prev) => (prev?.id === session?.user?.id ? prev : (session?.user ?? null)));
      // O callback do Supabase precisa seguir sincrono. `loading` so cai depois
      // que o client externo tem (ou perde) o token: antes, a tela liberava e as
      // primeiras consultas saiam sem JWT, voltando vazias ou 401.
      void syncExternalAuth().finally(() => {
        if (conferida) setLoading(false);
      });
    });

    supabase.auth
      .getSession()
      .then(async ({ data: { session } }) => {
        setSession(session);
        setUser((prev) => (prev?.id === session?.user?.id ? prev : (session?.user ?? null)));
        // Sync access token to external DB client on initial load
        await syncExternalAuth();
        // Recarregar a pagina nao dispensa o segundo fator pendente no login.
        if (session?.user) {
          const pendencia = await pendenciaDeSegundoFator(
            session.user.id,
            autenticadoEm(session.access_token),
          );
          if (pendencia === 'desafio') setPending2fa(true);
          if (pendencia === 'ativacao') {
            setPendingMfaSetup({ isAdmin: true, email: session.user.email ?? '' });
          }
        }
        liberar();
      })
      .catch(liberar);

    return () => subscription.unsubscribe();
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin },
    });
    return { error: error as Error | null };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    // Pré-JWT: roda como `anon`. A escrita em auth_attempts é feita pela RPC
    // SECURITY DEFINER `record_auth_attempt` — a policy de INSERT da tabela
    // exige user_id = auth.uid(), o que é impossível antes do login.
    const { data: gate, error: gateError } = await supabase.rpc('check_auth_security', {
      p_email: email,
      p_ip_address: undefined,
      p_action: 'login',
    });
    const decision = (gate ?? {}) as {
      allowed?: boolean;
      reason?: string;
      requires_captcha?: boolean;
    };
    if (gateError) {
      // Falha do guard não pode trancar o produto fora; segue o login.
      logger.warn('check_auth_security indisponível', { error: gateError.message });
    } else if (decision.allowed === false) {
      await supabase.rpc('record_auth_attempt', {
        p_email: email,
        p_success: false,
        p_ip_address: undefined,
        p_requires_captcha: false,
      });
      const message =
        decision.reason === 'permanent_lockout'
          ? 'Conta bloqueada. Procure o administrador.'
          : 'Muitas tentativas falhas. Sua conta está temporariamente bloqueada por 15 minutos.';
      return { error: new Error(message) };
    }

    const { error, data } = await supabase.auth.signInWithPassword({ email, password });

    // Registra a tentativa (sucesso ou falha). Best-effort: nunca bloqueia o login.
    const { error: recordError } = await supabase.rpc('record_auth_attempt', {
      p_email: email,
      p_success: !error,
      p_ip_address: undefined,
      p_requires_captcha: Boolean(decision.requires_captcha),
    });
    if (recordError) {
      logger.warn('record_auth_attempt falhou', { error: recordError.message });
    }

    if (error) return { error: error as Error | null };

    // Check if MFA is required for this user (Admin role)
    if (data.user) {
      const pendencia = await pendenciaDeSegundoFator(data.user.id, Infinity);
      if (pendencia === 'desafio') {
        // Ha 2FA ativo: a sessao so vale depois de `verify_my_2fa_or_backup`.
        setPending2fa(true);
        return { error: null, needs2fa: true };
      }
      if (pendencia === 'ativacao') {
        setPendingMfaSetup({ isAdmin: true, email: data.user.email ?? '' });
      }
    }

    return { error: null };
  }, []);

  const completePending2fa = useCallback(() => {
    setPending2fa(false);
  }, []);

  const completePendingMfaSetup = useCallback(() => {
    setPendingMfaSetup(null);
  }, []);

  const signOut = useCallback(async () => {
    setPending2fa(false);
    setPendingMfaSetup(null);
    await supabase.auth.signOut();
    limparEstadoDoNavegador();
  }, []);

  // Chamado quando o usuario desiste do desafio: encerra a sessao parcial.
  const clearPending2fa = useCallback(async () => {
    setPending2fa(false);
    await supabase.auth.signOut();
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    return { error: error as Error | null };
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password });
    return { error: error as Error | null };
  }, []);

  // Objeto literal aqui muda de identidade a cada render e propaga re-render
  // pelos 41 consumidores de useAuth. UseCallback nas acoes e o que torna o
  // useMemo abaixo util: com elas instaveis, ele recalcularia sempre.
  const value = useMemo(
    () => ({
      user,
      session,
      loading,
      signUp,
      signIn,
      signOut,
      resetPassword,
      updatePassword,
      pending2fa,
      clearPending2fa,
      completePending2fa,
      pendingMfaSetup,
      completePendingMfaSetup,
    }),
    [
      user,
      session,
      loading,
      signUp,
      signIn,
      signOut,
      resetPassword,
      updatePassword,
      pending2fa,
      clearPending2fa,
      completePending2fa,
      pendingMfaSetup,
      completePendingMfaSetup,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

const FALLBACK_AUTH: AuthContextType = {
  user: null,
  session: null,
  loading: true,
  signUp: async () => ({ error: new Error('AuthProvider not mounted') }),
  signIn: async () => ({ error: new Error('AuthProvider not mounted') }),
  pending2fa: false,
  clearPending2fa: async () => {},
  completePending2fa: () => {},
  pendingMfaSetup: null,
  completePendingMfaSetup: () => {},
  signOut: async () => {},
  resetPassword: async () => ({ error: new Error('AuthProvider not mounted') }),
  updatePassword: async () => ({ error: new Error('AuthProvider not mounted') }),
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  // Return a safe fallback instead of throwing — prevents blank screens
  // during HMR re-evaluation or when a consumer renders briefly before
  // AuthProvider mounts. Real auth-gated routes use the layout route
  // `AuthGuardLayout` (src/App.tsx, mounted as <Route element=...>), never a
  // per-route wrapper.
  return ctx ?? FALLBACK_AUTH;
}
