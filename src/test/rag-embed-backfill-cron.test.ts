/**
 * O job `rag-embed-backfill` manda só `x-cron-secret` e corpo `{}`. A edge precisa
 * tratá-lo como chamada interna (varredura global); como usuário, ele recebe 400 em
 * toda execução e nenhuma pendência é reprocessada.
 *
 * Roda o handler e o portão `identifyCaller` reais, com banco e embedder simulados. O
 * Vite não resolve `npm:`, então o handler é transpilado e recebe os módulos daqui.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
  gravados: [] as Array<{ tabela: string; valor: Record<string, unknown> }>,
}));

const supabaseFalso = {
  createClient: () => ({
    rpc: async (_nome: string, args: { _token: string }) => ({
      data: args._token === 'token-do-job',
      error: null,
    }),
    from: (tabela: string) => {
      const consulta = {
        select: () => consulta,
        is: () => consulta,
        in: () => consulta,
        lt: () => consulta,
        not: () => consulta,
        eq: () => consulta,
        order: () => consulta,
        limit: () => consulta,
        update: (valor: Record<string, unknown>) => {
          estado.gravados.push({ tabela, valor });
          return consulta;
        },
        then: (ok: (r: unknown) => unknown) =>
          ok({
            data: tabela === 'chunks' ? [{ id: 'c1', content: 'trecho pendente de vetor' }] : [],
            error: null,
          }),
      };
      return consulta;
    },
  }),
};

const compartilhado = {
  getCorsHeaders: () => ({}),
  handleCorsPreflight: () => new Response(null),
  checkRateLimit: () => ({ allowed: true }),
  createRateLimitResponse: () => new Response(null, { status: 429 }),
  getRateLimitIdentifier: () => 'teste',
  RATE_LIMITS: { heavy: {} },
  requireEnv: (nome: string) =>
    nome === 'SUPABASE_URL' ? 'https://ref.supabase.co' : 'chave-de-servico',
  // O contrato em si é coberto por `contract-schemas_test.ts`.
  parseBody: async (req: Request) => ({ data: await req.json(), error: null }),
};

vi.mock('../../supabase/functions/_shared/auth.ts', () => ({
  authenticateRequest: async () => ({ user: null, error: new Response(null, { status: 401 }) }),
}));

const chamar = (token: string) =>
  estado.handler!(
    new Request('https://edge.local/rag-embed-backfill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-cron-secret': token },
      body: '{}',
    }),
  );

beforeAll(async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({ embeddings: [new Array(1536).fill(0.1)], model: 'modelo-teste' }),
    ),
  );
  const auth = '../../supabase/functions/_shared/auth.ts';
  const portao = '../../supabase/functions/_shared/callerIdentity.ts';
  const modulos: Record<string, unknown> = {
    'npm:@supabase/supabase-js@2.49.4': supabaseFalso,
    '../_shared/mod.ts': compartilhado,
    '../_shared/contracts.ts': {},
    '../_shared/auth.ts': await vi.importMock(auth),
    '../_shared/callerIdentity.ts': await vi.importActual(portao),
    '../_shared/edgeTelemetry.ts': { handlerComTelemetria: (_n: string, h: unknown) => h },
  };
  const fonte = readFileSync(
    resolve(process.cwd(), 'supabase/functions/rag-embed-backfill/index.ts'),
    'utf-8',
  );
  const { outputText } = ts.transpileModule(fonte, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  new Function('require', 'exports', 'Deno', outputText)(
    (nome: string) => modulos[nome],
    {},
    {
      serve: (h: (req: Request) => Promise<Response>) => {
        estado.handler = h;
      },
    },
  );
});

beforeEach(() => {
  estado.gravados = [];
});

describe('rag-embed-backfill — chamada do job agendado', () => {
  it('responde 200 e grava o vetor do chunk pendente', async () => {
    const res = await chamar('token-do-job');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, processed: 1, failed: 0 });
    expect(estado.gravados).toHaveLength(1);
    expect(estado.gravados[0]).toMatchObject({
      tabela: 'chunks',
      valor: { embedding_status: 'done', embedding_model: 'modelo-teste' },
    });
  });

  it('token errado continua sem acesso', async () => {
    expect((await chamar('outro')).status).toBe(401);
    expect(estado.gravados).toEqual([]);
  });
});
