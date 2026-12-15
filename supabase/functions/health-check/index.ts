import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  handleCorsPreflight,
  getCorsHeaders,
  getRateLimitIdentifier,
  checkRateLimit,
  RATE_LIMITS,
  createRateLimitResponse,
  authenticateRequest,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

serve(
  handlerComTelemetria('health-check', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);
    const corsHeaders = getCorsHeaders(req);

    const identifier = getRateLimitIdentifier(req);
    const rateCheck = checkRateLimit(identifier, RATE_LIMITS.standard);
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

    // Etapa 021 do docs/qa/04-PLANO.md: esta function expunha, sem login, o estado e a
    // latencia da infraestrutura — e usava a `service_role` (a chave que ignora toda a
    // RLS) so para provar que o banco responde, devolvendo `error.message` do Postgres
    // a um anonimo. O consumidor real e a tela de monitoramento da area logada, nao um
    // balanceador externo. Agora: exige usuario autenticado e usa o cliente dele.
    //
    // Etapa 096: excecao legitima. Esta edge mede a infraestrutura, nao dados de um
    // inquilino — nao ha workspace a conferir, e negar a quem ainda nao tem workspace
    // derrubaria o monitoramento justamente de quem acabou de entrar.
    const auth = await authenticateRequest(req, { allowNoWorkspace: true });
    if (auth.error) return auth.error;

    const start = Date.now();
    const checks: Record<string, { status: string; latency_ms?: number; error?: string }> = {};

    // Check database connectivity
    try {
      const dbStart = Date.now();
      {
        // Consulta sob a RLS do proprio usuario: provar que o banco responde nao
        // exige privilegio total.
        const { error } = await auth.supabase.from('workspaces').select('id').limit(1);
        checks.database = {
          status: error ? 'degraded' : 'healthy',
          latency_ms: Date.now() - dbStart,
          // Mensagem do Postgres nao volta para o cliente (fica no log do servidor).
          ...(error && { error: 'database query failed' }),
        };
        if (error) console.error('health-check database query failed', error.message);
      }
    } catch (e) {
      console.error(
        'health-check database check threw',
        e instanceof Error ? e.message : String(e),
      );
      checks.database = { status: 'down', error: 'database check failed' };
    }

    checks.runtime = { status: 'healthy', latency_ms: 0 };

    const allHealthy = Object.values(checks).every((c) => c.status === 'healthy');
    const anyDown = Object.values(checks).some((c) => c.status === 'down');
    const overallStatus = anyDown ? 'down' : allHealthy ? 'healthy' : 'degraded';

    return new Response(
      JSON.stringify({
        status: overallStatus,
        checks,
        uptime_ms: Date.now() - start,
        timestamp: new Date().toISOString(),
        version: '1.0.0',
      }),
      {
        status: overallStatus === 'down' ? 503 : 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    );
  }),
);
