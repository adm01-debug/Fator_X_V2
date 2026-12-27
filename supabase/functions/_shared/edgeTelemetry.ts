/**
 * Telemetria de invocacao de edge function -> `public.edge_invocations`.
 *
 * Motivo: `edge_function_slo` (taxa de erro e p95 por funcao) foi criada lendo
 * `edge_invocations`, mas nenhuma edge gravava nela - a view sempre devolvia vazio
 * e a tela de SLO exibia "em breve" para sempre.
 *
 * Uso: troque `serve(handler)` por `serveComTelemetria('nome-da-funcao', handler)`.
 * Best-effort: falha de telemetria nunca altera a resposta nem derruba a funcao.
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { identidadeDaRequisicao, type IdentidadeDaRequisicao } from './requestIdentity.ts';

function clienteDeServico() {
  const url = Deno.env.get('SUPABASE_URL');
  const chave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !chave) return null;
  try {
    return createClient(url, chave, { auth: { persistSession: false } });
  } catch {
    return null;
  }
}

/** Token já conferido neste isolate -> usuário. Evita uma ida ao Auth por invocação. */
const usuarioPorToken = new Map<string, { userId: string; expiraEm: number }>();
const VALIDADE_DO_TOKEN_MS = 5 * 60_000;
const MAX_TOKENS = 500;

/** Só token de pessoa tem dono; chave `anon`/`service_role` e segredo de job não têm. */
function ehTokenDeUsuario(token: string): boolean {
  try {
    const corpo = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(corpo)) as { sub?: unknown; role?: unknown };
    return typeof claims.sub === 'string' && claims.role === 'authenticated';
  } catch {
    return false;
  }
}

/**
 * Dono da invocação. A policy e a RPC do painel de SLO filtram por `user_id`: linha sem dono não
 * aparece para ninguém. O usuário vem do handler (quem já autenticou registrou) ou do Auth — nunca
 * do `sub` cru do token, que numa função pública qualquer um poderia forjar.
 */
async function donoDaInvocacao(
  req: Request,
  statusCode: number,
  supabase: NonNullable<ReturnType<typeof clienteDeServico>>,
): Promise<IdentidadeDaRequisicao | null> {
  const registrada = identidadeDaRequisicao(req);
  if (registrada) return registrada;
  if (statusCode === 401) return null;
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!token || !ehTokenDeUsuario(token)) return null;
  const agora = Date.now();
  const conhecido = usuarioPorToken.get(token);
  if (conhecido && conhecido.expiraEm > agora) return { userId: conhecido.userId };
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  if (usuarioPorToken.size >= MAX_TOKENS) usuarioPorToken.clear();
  usuarioPorToken.set(token, { userId: data.user.id, expiraEm: agora + VALIDADE_DO_TOKEN_MS });
  return { userId: data.user.id };
}

async function gravarInvocacao(
  req: Request,
  functionName: string,
  statusCode: number,
  latencyMs: number,
  errorMessage: string | null,
): Promise<void> {
  const supabase = clienteDeServico();
  if (!supabase) return;
  try {
    const dono = await donoDaInvocacao(req, statusCode, supabase);
    const { error } = await supabase.from('edge_invocations').insert({
      function_name: functionName,
      ok: statusCode < 400,
      status_code: statusCode,
      latency_ms: latencyMs,
      error_message: errorMessage ? errorMessage.substring(0, 500) : null,
      user_id: dono?.userId ?? null,
      workspace_id: dono?.workspaceId ?? null,
    });
    if (error) console.warn('[edgeTelemetry] falha ao gravar invocacao:', error.message);
  } catch (err) {
    console.warn(
      '[edgeTelemetry] excecao ao gravar invocacao:',
      err instanceof Error ? err.message : String(err),
    );
  }
}

/** Envolve um handler de edge medindo status e latencia. Serve para `serve` e `Deno.serve`. */
export function handlerComTelemetria(
  functionName: string,
  handler: (req: Request) => Promise<Response>,
): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    const inicio = Date.now();
    let statusCode = 500;
    let errorMessage: string | null = null;
    try {
      const resposta = await handler(req);
      statusCode = resposta.status;
      return resposta;
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : String(err);
      throw err;
    } finally {
      const gravacao = gravarInvocacao(
        req,
        functionName,
        statusCode,
        Date.now() - inicio,
        errorMessage,
      );
      const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } })
        .EdgeRuntime;
      if (runtime?.waitUntil) runtime.waitUntil(gravacao);
      else await gravacao;
    }
  };
}

/** Atalho para as edges que usam `serve` do std/http. */
export function serveComTelemetria(
  functionName: string,
  handler: (req: Request) => Promise<Response>,
): void {
  serve(handlerComTelemetria(functionName, handler));
}
