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
 *
 * `rate_limit_entries` **não** tem `workspace_id`: é global. As outras três são
 * escopadas e dependem de RLS.
 *
 * `security_config` ficou de fora: existe em produção sem nenhum `CREATE TABLE`
 * em `supabase/migrations/` (drift, `ESTADO-ATUAL.md` §3), e
 * `src/test/architecture-dynamic-tables.test.ts` proíbe `.from()` literal em
 * objeto sem DDL versionado. A saída é a migration que falta, que é DDL em
 * produção e precisa do dono.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { classificarErro, type DisponibilidadeObjeto } from '@/lib/postgrestAvailability';

export const PAGINA = 50;

export interface Leitura<T> {
  objeto: string;
  disponibilidade: DisponibilidadeObjeto;
  linhas: T[];
  /** Quantas linhas existem no banco; `linhas` traz só as `PAGINA` mais recentes. */
  total: number | null;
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

async function ler<T>(
  objeto: string,
  montar: () => PromiseLike<{ data: unknown; error: unknown; count?: number | null }>,
): Promise<Leitura<T>> {
  const { data, error, count } = await montar();
  const disponibilidade = classificarErro(error as { code?: string; message?: string } | null);
  if (disponibilidade === null) throw error;
  if (disponibilidade !== 'ok') return { objeto, disponibilidade, linhas: [], total: null };
  return { objeto, disponibilidade: 'ok', linhas: (data ?? []) as T[], total: count ?? null };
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
        { count: 'exact' },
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
      .select('id, email, ip_address, success, requires_captcha, created_at', { count: 'exact' })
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
        { count: 'exact' },
      )
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(PAGINA);
    if (apenasBloqueados) q = q.eq('was_blocked', true);
    return q;
  });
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
