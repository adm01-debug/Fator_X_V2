/**
 * use2FA — TOTP-based two-factor authentication hook.
 * Uses otpauth library for HMAC-SHA1 token generation per RFC 6238.
 * O status vem da RPC get_my_2fa_status: a linha de user_2fa não é lida direto pelo cliente.
 */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { logger } from '@/lib/logger';

const ISSUER = 'Fator X';
const BACKUP_CODE_COUNT = 8;
// Sem 0/O e 1/I/L: código de recuperação é digitado à mão.
const BACKUP_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
// 10 caracteres sobre 31 símbolos ≈ 49,5 bits por código, contra 39,6 com 8.
const BACKUP_CODE_LENGTH = 10;

interface TwoFAState {
  enabled: boolean;
  loading: boolean;
  hasRecord: boolean;
  lastVerifiedAt: string | null;
  configuredAt: string | null;
  /**
   * Não nulo quando a leitura do estado falhou. `hasRecord: false` por falha é
   * diferente de `hasRecord: false` por ausência de registro: só o segundo
   * autoriza oferecer a ativação (que sobrescreveria o segredo existente).
   */
  error: string | null;
}

const INACTIVE_STATE: TwoFAState = {
  enabled: false,
  loading: false,
  hasRecord: false,
  lastVerifiedAt: null,
  configuredAt: null,
  error: null,
};

export const UNKNOWN_2FA_STATE_MESSAGE =
  'Não foi possível confirmar o estado atual do 2FA. Tente novamente.';

/**
 * Códigos de recuperação via CSPRNG — Math.random não serve para segredos.
 *
 * O `byte % 31` anterior era enviesado: 256 não é múltiplo de 31, então os 8
 * primeiros símbolos do alfabeto saíam com probabilidade 9/256 e os outros 23
 * com 8/256. Aqui os bytes >= 248 (o maior múltiplo de 31 abaixo de 256) são
 * descartados, o que deixa a distribuição uniforme.
 */
export function generateBackupCodes(count = BACKUP_CODE_COUNT): string[] {
  const limite = Math.floor(256 / BACKUP_ALPHABET.length) * BACKUP_ALPHABET.length;
  const codigos: string[] = [];
  let buffer = new Uint8Array(0);
  let cursor = 0;

  const proximoByte = (): number => {
    if (cursor >= buffer.length) {
      // Lote folgado: com 8/256 de descarte (bytes 248..255), 64 bytes bastam
      // para 10 símbolos com margem larga, e o laço repõe se faltar.
      buffer = new Uint8Array(64);
      crypto.getRandomValues(buffer);
      cursor = 0;
    }
    return buffer[cursor++];
  };

  while (codigos.length < count) {
    let codigo = '';
    while (codigo.length < BACKUP_CODE_LENGTH) {
      const byte = proximoByte();
      if (byte >= limite) continue; // descarta para não enviesar
      codigo += BACKUP_ALPHABET[byte % BACKUP_ALPHABET.length];
    }
    codigos.push(codigo);
  }
  return codigos;
}

export function use2FA() {
  const { user } = useAuth();
  const [state, setState] = useState<TwoFAState>({ ...INACTIVE_STATE, loading: true });

  useEffect(() => {
    if (!user?.id) {
      setState({ ...INACTIVE_STATE });
      return;
    }
    let active = true;
    (async () => {
      const { data, error } = await supabase.rpc('get_my_2fa_status');
      if (!active) return;
      if (error) {
        // Sem ler o erro, "falhou" e "não tem registro" viravam o mesmo estado —
        // e a tela oferecia ativar o 2FA de quem já tinha, apagando o segredo.
        logger.error('[use2FA] falha ao ler o estado do 2FA', { code: error.code });
        setState({
          ...INACTIVE_STATE,
          error: error.message || UNKNOWN_2FA_STATE_MESSAGE,
        });
        return;
      }
      const status = data?.[0] ?? null;
      setState({
        enabled: Boolean(status?.enabled),
        loading: false,
        hasRecord: status !== null,
        lastVerifiedAt: status?.last_verified_at ?? null,
        configuredAt: status?.configured_at ?? null,
        error: null,
      });
    })();
    return () => {
      active = false;
    };
  }, [user?.id]);

  // O chunk do otpauth chega enquanto o usuário digita o código, não no clique
  // de "verificar": baixar 87 KB nesse instante é o pior momento do fluxo de 2FA.
  useEffect(() => {
    void import('otpauth');
  }, []);

  const generateSecret = useCallback(async () => {
    const { TOTP, Secret } = await import('otpauth');
    const secret = new Secret({ size: 20 });
    const totp = new TOTP({ issuer: ISSUER, label: user?.email ?? 'user', secret });
    return { secret: secret.base32, uri: totp.toString() };
  }, [user?.email]);

  const verifyToken = useCallback(
    async (secret: string, token: string): Promise<boolean> => {
      try {
        const { TOTP, Secret } = await import('otpauth');
        const totp = new TOTP({
          issuer: ISSUER,
          label: user?.email ?? 'user',
          secret: Secret.fromBase32(secret),
        });
        const delta = totp.validate({ token: token.replace(/\s/g, ''), window: 1 });
        return delta !== null;
      } catch {
        return false;
      }
    },
    [user?.email],
  );

  // O hardening revogou INSERT/UPDATE de (secret, backup_codes) para
  // `authenticated`; a gravação só passa pela RPC, que revalida o TOTP no banco.
  const enable = useCallback(
    async (secret: string, token: string) => {
      if (!user?.id) throw new Error('Not authenticated');
      // Com o estado desconhecido, ativar sobrescreveria o segredo de quem já
      // tem 2FA configurado e geraria códigos de recuperação novos.
      if (state.error) throw new Error(UNKNOWN_2FA_STATE_MESSAGE);
      const backupCodes = generateBackupCodes();
      const { data, error } = await supabase.rpc('enable_my_2fa', {
        _secret: secret,
        _token: token.replace(/\s/g, ''),
        _backup_codes: backupCodes,
      });
      if (error) throw new Error(error.message);
      if (!data) throw new Error('Código inválido');
      const verifiedAt = new Date().toISOString();
      setState((previous) => ({
        ...previous,
        enabled: true,
        hasRecord: true,
        loading: false,
        lastVerifiedAt: verifiedAt,
        configuredAt: previous.configuredAt ?? verifiedAt,
        error: null,
      }));
      return backupCodes;
    },
    [user?.id, state.error],
  );

  const disable = useCallback(async () => {
    if (!user?.id) throw new Error('Not authenticated');
    const { error } = await supabase.rpc('disable_my_2fa');
    if (error) throw new Error(error.message);
    setState({ ...INACTIVE_STATE });
  }, [user?.id]);

  return { ...state, generateSecret, verifyToken, enable, disable };
}
