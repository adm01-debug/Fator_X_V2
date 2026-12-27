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
import {
  AI_API_KEY_ENV,
  OPENROUTER_API_KEY_ENV,
  OPENROUTER_BASE_URL,
} from '../_shared/ai-provider.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { checkProvider, overallStatus, type ProviderCheck } from './providers.ts';

// O banner consulta a cada 30s por usuário: o resultado dos provedores é reaproveitado por 60s.
const PROVIDER_TTL_MS = 60_000;
let providerCache: { at: number; checks: Record<string, ProviderCheck> } | null = null;

async function checkProviders(): Promise<Record<string, ProviderCheck>> {
  if (providerCache && Date.now() - providerCache.at < PROVIDER_TTL_MS) return providerCache.checks;
  const probe = (url: string, keyEnv: string) =>
    checkProvider(url, Deno.env.get(keyEnv), (u, init) =>
      fetchWithTimeout(u, { ...init, timeoutMs: 5_000 }),
    );
  const [llm, openrouter, huggingface] = await Promise.all([
    probe('https://api.deepseek.com/models', AI_API_KEY_ENV),
    probe(`${OPENROUTER_BASE_URL}/key`, OPENROUTER_API_KEY_ENV),
    probe('https://huggingface.co/api/whoami-v2', 'HF_API_TOKEN'),
  ]);
  // A chave do chat é obrigatória: sem ela o sistema não responde.
  const checks = {
    llm: llm.status === 'unknown' ? { ...llm, status: 'degraded' as const } : llm,
    openrouter,
    huggingface,
  };
  providerCache = { at: Date.now(), checks };
  return checks;
}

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

    // Armazenamento de arquivos: uma listagem de um item, com a sessão do próprio usuário.
    const storageStart = Date.now();
    const { error: storageError } = await auth.supabase.storage
      .from('knowledge-uploads')
      .list('', { limit: 1 });
    if (storageError) console.error('health-check storage failed', storageError.message);
    checks.storage = {
      status: storageError ? 'degraded' : 'healthy',
      latency_ms: Date.now() - storageStart,
      ...(storageError && { error: 'storage check failed' }),
    };

    // Responder já prova o runtime; não há latência medida para exibir.
    checks.runtime = { status: 'healthy' };
    Object.assign(checks, await checkProviders());

    const status = overallStatus(checks);

    return new Response(
      JSON.stringify({
        status,
        checks,
        uptime_ms: Date.now() - start,
        timestamp: new Date().toISOString(),
        version: '1.0.0',
      }),
      {
        status: status === 'down' ? 503 : 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      },
    );
  }),
);
