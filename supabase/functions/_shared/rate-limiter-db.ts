/**
 * Rate limit compartilhado entre isolates (etapa 116, achado RATE-01).
 *
 * O `checkRateLimit` de `rate-limiter.ts` conta em memória do isolate: o limite
 * efetivo é `maxRequests x número de isolates`, que cresce sob carga. Para os
 * endpoints que gastam dinheiro por chamada isso não é teto de custo nenhum.
 *
 * Este helper consulta a RPC `check_rate_limit_shared`, que conta e registra na
 * mesma instrução, no Postgres — um lugar só, para todos os isolates.
 *
 * Falha ABERTA, de propósito: se o banco não responder, o pedido segue e a
 * falha vai para o log. Um limitador que derruba o produto quando o banco oscila
 * é pior que um limitador frouxo; o que não se aceita é perder o limite em
 * silêncio, e para isso cada falha é registrada.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { getCorsHeaders } from './cors.ts';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  type RateLimitConfig,
} from './rate-limiter.ts';

export interface SharedRateLimitResult {
  allowed: boolean;
  /** true quando o banco não respondeu e o pedido passou sem limite real. */
  degraded: boolean;
}

/**
 * @param supabase cliente com o JWT do usuário (a RPC é liberada para `authenticated`).
 * @param identifier chave do limite — use `getRateLimitIdentifier(req, user.id)`.
 * @param config perfil de `RATE_LIMITS` (usa `windowMs`, `maxRequests` e `name`).
 */
export async function checkRateLimitShared(
  supabase: SupabaseClient,
  identifier: string,
  config: RateLimitConfig,
): Promise<SharedRateLimitResult> {
  const { data, error } = await supabase.rpc('check_rate_limit_shared', {
    p_identifier: identifier,
    p_bucket: config.name ?? 'default',
    p_window_ms: config.windowMs,
    p_max: config.maxRequests,
  });

  if (error) {
    console.error('[rate-limit-db] banco indisponível, permitindo sem limite compartilhado', {
      bucket: config.name,
      error: error.message,
    });
    return { allowed: true, degraded: true };
  }

  return { allowed: (data as { allowed?: boolean } | null)?.allowed === true, degraded: false };
}

/**
 * Portão global das edges que pagam provedor por chamada: devolve o 429 pronto,
 * ou `null` para o pedido seguir.
 *
 * O balde é o nome da edge, não o do perfil: `heavy` de uma não consome a cota
 * `heavy` de outra, e o teto por edge continua o mesmo de antes.
 */
export async function sharedRateLimitResponse(
  supabase: SupabaseClient,
  userId: string,
  edge: string,
  config: RateLimitConfig,
  corsHeaders: Record<string, string>,
): Promise<Response | null> {
  const check = await checkRateLimitShared(supabase, `user:${userId}`, { ...config, name: edge });
  if (check.allowed) return null;
  return recusaPorCota(config, corsHeaders);
}

function recusaPorCota(config: RateLimitConfig, corsHeaders: Record<string, string>): Response {
  return createRateLimitResponse(
    {
      allowed: false,
      remaining: 0,
      resetAt: Date.now() + config.windowMs,
      limit: config.maxRequests,
      retryAfterMs: config.windowMs,
    },
    corsHeaders,
  );
}

/**
 * Cota de endpoint pago em uma linha: o contador do isolate barra primeiro, sem ida ao banco, e o do
 * Postgres vale para todos os isolates. Devolve a resposta 429 pronta ou `null` para seguir.
 *
 *   const recusa = await exigirCota(req, supabase, { ...RATE_LIMITS.llm, name: 'minha-edge' }, user.id);
 *   if (recusa) return recusa;
 *
 * O balde é `config.name`: use o nome da edge, para uma não consumir a cota da outra.
 *
 * `identificador` troca a chave quando quem gasta não é uma pessoa (ex.: `workspace:<id>` numa
 * chamada entre servidores).
 */
export async function exigirCota(
  req: Request,
  supabase: SupabaseClient,
  config: RateLimitConfig,
  userId?: string | null,
  identificador: string = getRateLimitIdentifier(req, userId),
): Promise<Response | null> {
  // O nome do perfil entra na chave local: sem ele, dois perfis dividiriam o mesmo contador.
  const local = checkRateLimit(`${config.name ?? 'default'}:${identificador}`, config);
  if (!local.allowed) return createRateLimitResponse(local, getCorsHeaders(req));
  const global = await checkRateLimitShared(supabase, identificador, config);
  return global.allowed ? null : recusaPorCota(config, getCorsHeaders(req));
}

/** Perfil usado pelos endpoints convertidos: 3 pedidos por minuto, global. */
export const SHARED_ORACLE_LIMIT = RATE_LIMITS.oracle;
