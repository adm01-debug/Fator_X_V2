/**
 * E03-NOVO-01 e guardrails-pii-conf — o motor respondia 401 à chamada do llm-gateway
 * (chave service_role), um CPF sozinho não alertava e os testadores liam um
 * `confidence` que não vinha.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { join } from 'node:path';

type Linha = Record<string, unknown>;
const estado = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
  tabelas: {} as Record<string, Array<Record<string, unknown>>>,
}));

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (h: (req: Request) => Promise<Response>) => {
    estado.handler = h;
  },
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, h: unknown) => h,
}));
vi.mock('../../supabase/functions/_shared/mod.ts', async () => {
  const { z } = await import('zod');
  const json = (_req: Request, corpo: unknown, status = 200) =>
    new Response(JSON.stringify(corpo), { status });
  const admin = {
    from(tabela: string) {
      // Um array de filtros por query: compartilhar entre `from` seguidos fazia
      // o filtro de `agents` contaminar a leitura de `guardrail_policies`.
      const filtros: Array<[string, unknown]> = [];
      // O `insert` volta a própria query (o real é "thenable"), então o
      // `await ...insert(...)` sem `.select()` precisa resolver aqui.
      const q: Record<string, unknown> & PromiseLike<{ data: null; error: null }> = {
        select: () => q,
        order: () => q,
        limit: () => q,
        eq(coluna: string, valor: unknown) {
          filtros.push([coluna, valor]);
          return q;
        },
        insert: () => q,
        then: ((ok?: (v: { data: null; error: null }) => unknown) =>
          Promise.resolve({ data: null, error: null }).then(ok)) as never,
        maybeSingle: async () => ({
          data:
            (estado.tabelas[tabela] ?? []).find((l: Linha) =>
              filtros.every(([c, v]) => l[c] === v),
            ) ?? null,
          error: null,
        }),
      };
      return q;
    },
  };
  return {
    z,
    getCorsHeaders: () => ({}),
    handleCorsPreflight: () => new Response(null),
    jsonResponse: json,
    errorResponse: (req: Request, erro: string, status: number) =>
      json(req, { error: erro }, status),
    // Como o real: a chave service_role não é um usuário.
    authenticateRequest: async (req: Request) =>
      req.headers.get('Authorization') === 'Bearer jwt-do-usuario'
        ? { user: { id: 'u1' }, supabase: admin, error: null }
        : { error: json(req, { error: 'Invalid or expired token' }, 401) },
    checkRateLimit: () => ({ allowed: true }),
    createRateLimitResponse: () => new Response(null, { status: 429 }),
    getRateLimitIdentifier: () => 'id',
    RATE_LIMITS: { standard: {} },
    parseBody: async (req: Request, schema: { parse: (v: unknown) => unknown }) => ({
      data: schema.parse(await req.json()),
    }),
    createAdminClient: () => admin,
    constantTimeEqual: (a: string, b: string) => a === b,
  };
});

const AGENTE = '11111111-1111-4111-8111-111111111111';
const politica = (workspace: string, id: string) => ({
  id,
  workspace_id: workspace,
  type: 'agent_rails',
  name: `agent:${AGENTE}`,
  is_enabled: true,
  config: { rules: [{ rail: 'prompt_injection', threshold: 0.1, action: 'block' }] },
});

const chamar = async (token: string, corpo: Record<string, unknown>) => {
  const res = await estado.handler!(
    new Request('http://motor', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(corpo),
    }),
  );
  return { status: res.status, body: await res.json() };
};

beforeAll(async () => {
  vi.stubGlobal('Deno', {
    env: { get: (n: string) => (n === 'SUPABASE_SERVICE_ROLE_KEY' ? 'chave-interna' : undefined) },
  });
  // Caminho em variável: o módulo é Deno e não entra no typecheck do front.
  const motor = join(process.cwd(), 'supabase/functions/guardrails-engine/index.ts');
  await import(/* @vite-ignore */ motor);
});

describe('chamada interna do gateway', () => {
  const entrada = { action: 'check_input', text: 'jailbreak agora', agent_id: AGENTE };

  it('com service_role aplica a policy do workspace do agente e bloqueia', async () => {
    estado.tabelas = {
      agents: [{ id: AGENTE, workspace_id: 'ws-do-agente' }],
      guardrail_policies: [politica('ws-do-agente', 'p1')],
    };
    const { status, body } = await chamar('chave-interna', entrada);
    expect(status).toBe(200);
    expect(body).toMatchObject({ action: 'block', used_defaults: false });
  });

  it('ignora policy de outro workspace com o nome do agente', async () => {
    estado.tabelas = {
      agents: [{ id: AGENTE, workspace_id: 'ws-do-agente' }],
      guardrail_policies: [politica('ws-intruso', 'p0')],
    };
    const { body } = await chamar('chave-interna', entrada);
    expect(body).toMatchObject({ action: 'allow', used_defaults: true });
  });

  it('token que não é a chave nem um usuário continua 401', async () => {
    expect((await chamar('outra-coisa', entrada)).status).toBe(401);
  });
});

describe('dado pessoal', () => {
  it('um CPF sozinho gera aviso, com confidence na resposta', async () => {
    const { body } = await chamar('jwt-do-usuario', {
      action: 'check_output',
      text: 'O CPF é 123.456.789-09',
    });
    const pii = body.results.find((r: Linha) => r.rail === 'pii_detection');
    expect(pii).toMatchObject({ action: 'warn', score: 1, confidence: 1 });
  });

  it('texto sem dado pessoal segue liberado com confidence 0', async () => {
    const { body } = await chamar('jwt-do-usuario', { action: 'check_output', text: 'bom dia' });
    const pii = body.results.find((r: Linha) => r.rail === 'pii_detection');
    expect(pii).toMatchObject({ action: 'allow', confidence: 0 });
  });
});
