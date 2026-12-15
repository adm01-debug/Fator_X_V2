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

async function gravarInvocacao(
  functionName: string,
  statusCode: number,
  latencyMs: number,
  errorMessage: string | null,
): Promise<void> {
  const supabase = clienteDeServico();
  if (!supabase) return;
  try {
    const { error } = await supabase.from('edge_invocations').insert({
      function_name: functionName,
      ok: statusCode < 400,
      status_code: statusCode,
      latency_ms: latencyMs,
      error_message: errorMessage ? errorMessage.substring(0, 500) : null,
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
      const gravacao = gravarInvocacao(functionName, statusCode, Date.now() - inicio, errorMessage);
      const runtime = (
        globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }
      ).EdgeRuntime;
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
