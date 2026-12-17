/**
 * Limites e tentativas — as cinco tabelas de defesa de borda que o schema
 * declara e que nenhuma página lia (medido em 17/12/2026).
 *
 * `/security` tinha painel de rate limiting que mostrava a *configuração*, não o
 * que de fato aconteceu. Sem estas leituras, bloqueio por IP, pico de tentativa
 * de login e estouro de limite por endpoint ficavam invisíveis:
 *
 * - `ip_rate_limits`     — IP com tentativa acumulada e bloqueio ativo;
 * - `auth_attempts`      — tentativas de login, com acerto/erro e exigência de captcha;
 * - `rate_limit_logs`    — estouros por endpoint, com janela e teto aplicados;
 * - `rate_limit_entries` — contadores vivos (só volume, usado para dizer se a limpeza está em dia);
 * - `security_config`    — chaves de configuração que governam os limites.
 *
 * `rate_limit_entries` e `security_config` **não** têm `workspace_id`: são
 * globais. As outras três são escopadas e dependem de RLS.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import {
  classificarErro,
  type DisponibilidadeObjeto,
} from '@/lib/postgrestAvailability';

export const PAGINA = 50;

export interface Leitura<T> {
  objeto: string;
  disponibilidade: DisponibilidadeObjeto;
  linhas: T[];
}

export interface BloqueioIp {
  id: string;
  ip_address: string | null;
  action: string | null;
  attempt_count: number;
  is_blocked: boolean;
  blocked_until: string | null;
  first_attempt_at: string;
  last_attempt_at: string | null;
}

export interface TentativaLogin {
  id: string;
  email: string;
  ip_address: string | null;
  success: boolean | null;
  requires_captcha: boolean;
  created_at: string | null;
}

export interface EstouroLimite {
  id: string;
  endpoint: string;
  limit_name: string;
  identifier: string;
  request_count: number | null;
  max_requests: number;
  window_ms: number;
  was_blocked: boolean | null;
  ip_address: string | null;
  created_at: string | null;
}

export interface ChaveSeguranca {
  config_key: string;
  config_value: unknown;
  updated_at: string;
}

async function ler<T>(
  objeto: string,
  montar: () => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<Leitura<T>> {
  const { data, error } = await montar();
  const disponibilidade = classificarErro(error as { code?: string; message?: string } | null);
  if (disponibilidade === null) throw error;
  if (disponibilidade !== 'ok') return { objeto, disponibilidade, linhas: [] };
  return { objeto, disponibilidade: 'ok', linhas: (data ?? []) as T[] };
}

export function listarBloqueiosIp(
  workspaceId: string,
  apenasBloqueados = true,
): Promise<Leitura<BloqueioIp>> {
  return ler<BloqueioIp>('ip_rate_limits', () => {
    let q = supabaseExternal
      .from('ip_rate_limits')
      .select(
        'id, ip_address, action, attempt_count, is_blocked, blocked_until, first_attempt_at, last_attempt_at',
      )
      .eq('workspace_id', workspaceId)
      .order('last_attempt_at', { ascending: false })
      .limit(PAGINA);
    if (apenasBloqueados) q = q.eq('is_blocked', true);
    return q;
  });
}

export function listarTentativasLogin(
  workspaceId: string,
  apenasFalhas = true,
): Promise<Leitura<TentativaLogin>> {
  return ler<TentativaLogin>('auth_attempts', () => {
    let q = supabaseExternal
      .from('auth_attempts')
      .select('id, email, ip_address, success, requires_captcha, created_at')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(PAGINA);
    if (apenasFalhas) q = q.eq('success', false);
    return q;
  });
}

export function listarEstourosLimite(
  workspaceId: string,
  apenasBloqueados = true,
): Promise<Leitura<EstouroLimite>> {
  return ler<EstouroLimite>('rate_limit_logs', () => {
    let q = supabaseExternal
      .from('rate_limit_logs')
      .select(
        'id, endpoint, limit_name, identifier, request_count, max_requests, window_ms, was_blocked, ip_address, created_at',
      )
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(PAGINA);
    if (apenasBloqueados) q = q.eq('was_blocked', true);
    return q;
  });
}

/**
 * Chaves de configuração que governam os limites. Tabela global, sem
 * `workspace_id`: a leitura depende de grant/RLS no papel do usuário.
 */
export function listarConfigSeguranca(): Promise<Leitura<ChaveSeguranca>> {
  return ler<ChaveSeguranca>('security_config', () =>
    supabaseExternal
      .from('security_config')
      .select('config_key, config_value, updated_at')
      .order('config_key', { ascending: true })
      .limit(PAGINA),
  );
}

export interface VolumeContadores {
  objeto: string;
  disponibilidade: DisponibilidadeObjeto;
  /** Quantidade de contadores vivos; `null` quando não deu para contar. */
  total: number | null;
}

/**
 * Volume de `rate_limit_entries`. Só o total interessa: a tabela é contador
 * efêmero e serve para responder "a rotina `cleanup_rate_limit_entries` está
 * rodando?" — quantidade alta é sinal de limpeza parada.
 */
export async function contarContadoresRateLimit(): Promise<VolumeContadores> {
  const objeto = 'rate_limit_entries';
  const { count, error } = await supabaseExternal
    .from(objeto)
    .select('id', { count: 'exact', head: true });

  const disponibilidade = classificarErro(error);
  if (disponibilidade === null) throw error;
  if (disponibilidade !== 'ok') return { objeto, disponibilidade, total: null };
  return { objeto, disponibilidade: 'ok', total: count ?? 0 };
}

/** Janela em milissegundos escrita de forma legível. */
export function formatarJanela(ms: number): string {
  if (ms % 3_600_000 === 0) return `${ms / 3_600_000} h`;
  if (ms % 60_000 === 0) return `${ms / 60_000} min`;
  if (ms % 1000 === 0) return `${ms / 1000} s`;
  return `${ms} ms`;
}
