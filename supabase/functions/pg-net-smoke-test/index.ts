// Smoke test para pg_net: dispara net.http_post via RPC, aguarda resposta e mede latência.
// Uso: POST /pg-net-smoke-test  (opcional body: { "url": "https://httpbin.org/post", "timeout_ms": 8000 })
// Retorna: { ok, request_id, status_code, latency_ms, extension_schema, phase }
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  getCorsHeaders,
  handleCorsPreflight,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  parseBody,
} from '../_shared/mod.ts';
import { PgNetSmokeTestContracts } from '../_shared/contracts.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

Deno.serve(
  handlerComTelemetria('pg-net-smoke-test', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);
    const corsHeaders = getCorsHeaders(req);
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    const identifier = getRateLimitIdentifier(req);
    const rate = await checkRateLimit(identifier, RATE_LIMITS.light);
    if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);

    // Guard: somente admins podem executar smoke tests (função de diagnóstico).
    try {
      const authHeader = req.headers.get('Authorization') ?? '';
      if (!authHeader.startsWith('Bearer ')) return json({ error: 'unauthorized' }, 401);
      const userClient = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_ANON_KEY'), {
        global: { headers: { Authorization: authHeader } },
        auth: { persistSession: false },
      });
      const { data: userData } = await userClient.auth.getUser();
      if (!userData?.user) return json({ error: 'unauthorized' }, 401);
      // `has_role` não existe neste banco: a chamada anterior sempre retornava
      // erro, e o fail-closed abaixo transformava isto em 403 permanente para
      // todo mundo, inclusive admins. O guard real do projeto é is_workspace_admin.
      const { data: isAdmin, error: roleError } = await userClient.rpc('is_workspace_admin', {
        _user_id: userData.user.id,
      });
      if (roleError) return json({ error: 'auth_check_failed', details: roleError.message }, 500);
      if (!isAdmin)
        return json({ error: 'forbidden', message: 'acesso restrito a administradores' }, 403);
    } catch (e) {
      return json(
        { error: 'auth_check_failed', details: e instanceof Error ? e.message : String(e) },
        500,
      );
    }

    try {
      // Antes: 400 com `{ error: <fieldErrors do zod> }`; corpo ausente virava `{}`.
      // `allowEmptyBody` mantém o corpo vazio valendo `{}` (a edge é chamada sem corpo
      // e cai nos defaults abaixo); payload inválido agora é o 422 canônico.
      const { data: parsed, error: validationError } = await parseBody(
        req,
        PgNetSmokeTestContracts,
        {
          defaultVersion: 'v1',
          allowEmptyBody: true,
        },
      );
      if (validationError) return validationError;
      const targetUrl = parsed!.url ?? 'https://httpbin.org/post';
      const timeoutMs = parsed!.timeout_ms ?? 8000;

      const supabase = createClient(
        requireEnv('SUPABASE_URL'),
        requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
        { auth: { persistSession: false } },
      );

      // 1. Descobre em qual schema o pg_net está
      const { data: schemaRow, error: schemaErr } = await supabase.rpc('pg_net_schema');
      if (schemaErr)
        return json({ error: 'schema_lookup_failed', details: schemaErr.message }, 500);
      const extensionSchema = schemaRow as string;

      // 2. Dispara POST via pg_net
      const started = Date.now();
      const { data: reqIdData, error: postErr } = await supabase.rpc('pg_net_smoke_post', {
        _url: targetUrl,
        _body: { smoke_test: true, ts: new Date().toISOString() },
      });
      if (postErr) {
        return json(
          {
            ok: false,
            phase: 'dispatch',
            extension_schema: extensionSchema,
            error: postErr.message,
          },
          500,
        );
      }
      const requestId = reqIdData as number;

      // 3. Polling da resposta (net._http_response é preenchido async pelo worker)
      let statusCode: number | null = null;
      let errorMsg: string | null = null;
      const deadline = started + timeoutMs;
      while (Date.now() < deadline) {
        const { data: resp } = await supabase.rpc('pg_net_smoke_response', {
          _request_id: requestId,
        });
        const row = Array.isArray(resp) && resp.length > 0 ? resp[0] : null;
        if (row?.status_code != null || row?.error_msg != null) {
          statusCode = row.status_code ?? null;
          errorMsg = row.error_msg ?? null;
          break;
        }
        await new Promise((r) => setTimeout(r, 200));
      }

      const latencyMs = Date.now() - started;
      const ok = statusCode !== null && statusCode >= 200 && statusCode < 400;

      return json(
        {
          ok,
          phase: ok ? 'delivered' : statusCode === null ? 'timeout' : 'http_error',
          request_id: requestId,
          status_code: statusCode,
          error_msg: errorMsg,
          latency_ms: latencyMs,
          timeout_ms: timeoutMs,
          extension_schema: extensionSchema,
          target: targetUrl,
        },
        ok ? 200 : 502,
      );
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : String(err) }, 500);
    }
  }),
);
