/**
 * Nexus Agents Studio - Shared CORS (HARDENED)
 * FIX P0-08: whitelist .lovable.app + x-workspace-id header + Vary: Origin
 * FIX CORS-01: adiciona *.vercel.app ao ALLOWED_ORIGIN_PATTERNS
 * Etapa 113 (SEC-08): os curingas de subdomínio saíram.
 */
/**
 * Etapa 114 do `docs/qa/04-PLANO.md` (SEC-09). O projeto oficial é
 * `qdlnzopxrlsoljcrcmzv`, não é segredo, e o repo inteiro já aponta só para ele.
 */
const PROJETO_DE_PRODUCAO = 'qdlnzopxrlsoljcrcmzv';
const ALLOWED_ORIGINS: string[] = [
  'https://nexus.promobrindes.com.br',
  'https://app.promobrindes.com.br',
  'https://promobrindes.com.br',
  'https://lovable.dev',
  'https://supabase.com',
  'https://fator-x-v2.vercel.app',
  // Produção real do front (medida no inventário, `01-INVENTARIO.md:136`). Ela
  // chegava aqui só pelo curinga `*.lovable.app`, que a etapa 113 removeu.
  'https://superagent-lab.lovable.app',
];
const ALLOWED_ORIGIN_PATTERNS: RegExp[] = [
  /^https?:\/\/localhost(:\d+)?$/,
  /^https?:\/\/127\.0\.0\.1(:\d+)?$/,
  /^https:\/\/.*\.promobrindes\.com\.br$/,
];

/**
 * Etapa 113 do `docs/qa/04-PLANO.md` (SEC-08). `lovable.app`, `lovable.dev`,
 * `supabase.co` e `vercel.app` são domínios em que **qualquer pessoa** publica
 * um subdomínio — um curinga ali aceita a origem de qualquer um deles. Como o
 * preview muda de host a cada build, as origens de desenvolvimento passam a vir
 * de `ALLOWED_DEV_ORIGINS` (vírgula), vazia em produção; regex sobre domínio
 * compartilhado não produz confiança.
 */
const ALLOWED_ORIGINS_DE_DESENVOLVIMENTO: string[] = (() => {
  try {
    return (Deno.env.get('ALLOWED_DEV_ORIGINS') ?? '')
      .split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter((o) => o.length > 0);
  } catch {
    return [];
  }
})();
const ALLOWED_HEADERS = [
  'authorization',
  'x-client-info',
  'apikey',
  'content-type',
  'x-api-key',
  'x-api-version',
  'x-request-id',
  'x-workspace-id',
  'traceparent',
  'tracestate',
  'x-supabase-client-platform',
  'x-supabase-client-platform-version',
  'x-supabase-client-runtime',
  'x-supabase-client-runtime-version',
  'x-openclaw-signature',
  'x-openclaw-timestamp',
  'x-hub-signature-256',
  'x-hub-signature',
  'x-signature',
  'x-twilio-signature',
].join(', ');
const ALLOWED_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
const MAX_AGE = '86400';
function isOriginAllowed(o: string | null): boolean {
  if (!o) return false;
  // Etapa 113 (SEC-08): o próprio projeto em `supabase.co` (o único que o
  // sistema precisa) e as origens de preview vêm por ambiente, não por curinga.
  if (o === `https://${PROJETO_DE_PRODUCAO}.supabase.co`) return true;
  if (ALLOWED_ORIGINS.includes(o)) return true;
  if (ALLOWED_ORIGINS_DE_DESENVOLVIMENTO.includes(o)) return true;
  return ALLOWED_ORIGIN_PATTERNS.some((p) => p.test(o));
}
/**
 * Etapa 114 do `docs/qa/04-PLANO.md` (SEC-09).
 * O projeto oficial é `qdlnzopxrlsoljcrcmzv` (`supabase/config.toml:1`,
 * `.env.example:10`) — não é segredo, e o repo inteiro já aponta só para ele.
 * (declarado no topo, junto das origens que a etapa 113 separa)
 */

function ehProjetoDeProducao(): boolean {
  try {
    return (Deno.env.get('SUPABASE_URL') ?? '').includes(PROJETO_DE_PRODUCAO);
  } catch {
    // Sem conseguir ler o ambiente, assume producao: a duvida tem de fechar a
    // porta, nunca abrir.
    return true;
  }
}

/**
 * Etapa 114 (SEC-09). Antes bastava `ENVIRONMENT=development` OU
 * `DENO_ENV=development` para desligar a lista de origens permitidas das ~89
 * functions e passar a ecoar QUALQUER origem. Nao havia nenhuma guarda ligando
 * isso ao projeto: uma variavel trocada por engano no painel abria CORS em
 * producao, de uma vez, para todas as edges.
 *
 * MEDIDO em 02/12/2026 (pg_net contra `slack-dlq-retry`, Origin de teste): a
 * resposta do handler veio 405 com `vary: Origin` e SEM
 * `access-control-allow-origin` — ou seja, o modo dev NAO esta ligado hoje em
 * producao. O defeito era a distancia de uma variavel, e e essa distancia que
 * esta guarda fecha.
 */
function isDevelopment(): boolean {
  try {
    if (ehProjetoDeProducao()) return false;
    return (
      Deno.env.get('ENVIRONMENT') === 'development' || Deno.env.get('DENO_ENV') === 'development'
    );
  } catch {
    return false;
  }
}
export function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin');
  // Etapa 114 do `docs/qa/04-PLANO.md` pede a remocao do curinga, e ele sai:
  // sem `Origin` nao existe pedido CORS, e o caminho final ja devolve os headers
  // certos sem `Access-Control-Allow-Origin`. Assim nenhum caminho deste arquivo
  // pode emitir `*` — nem se `isDevelopment()` for afrouxado um dia.
  if (isDevelopment() && origin) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': ALLOWED_HEADERS,
      'Access-Control-Allow-Methods': ALLOWED_METHODS,
      'Access-Control-Max-Age': MAX_AGE,
      Vary: 'Origin',
    };
  }
  if (origin && isOriginAllowed(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': ALLOWED_HEADERS,
      'Access-Control-Allow-Methods': ALLOWED_METHODS,
      'Access-Control-Max-Age': MAX_AGE,
      Vary: 'Origin',
    };
  }
  return {
    'Access-Control-Allow-Headers': ALLOWED_HEADERS,
    'Access-Control-Allow-Methods': ALLOWED_METHODS,
    Vary: 'Origin',
  };
}
export function handleCorsPreflight(req: Request): Response {
  return new Response(null, { status: 204, headers: getCorsHeaders(req) });
}
export function jsonResponse(req: Request, data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
  });
}
export function errorResponse(
  req: Request,
  message: string,
  status = 400,
  details?: Record<string, unknown>,
): Response {
  // Mensagem de erro capturada pode carregar caminho, SQL e trecho de stack. 5xx e
  // sempre generico; 4xx so repassa a mensagem onde ela ajuda o chamador (dev).
  // A decisao e pelo status, nunca pelo conteudo — o detalhe fica so no log.
  if (status >= 500 || (ehProjetoDeProducao() && status >= 400)) {
    console.error('[cors] erro do servidor:', status, message, details);
    return jsonResponse(req, erroGenerico(status), status);
  }
  return jsonResponse(req, { error: message, ...(details || {}) }, status);
}

// Objeto literal montado sem a mensagem original: nada do erro chega ao cliente.
function erroGenerico(status: number): Record<string, unknown> {
  return {
    error: status >= 500 ? 'Erro interno' : 'Erro na requisicao',
    code: 'INTERNAL_ERROR',
  };
}
