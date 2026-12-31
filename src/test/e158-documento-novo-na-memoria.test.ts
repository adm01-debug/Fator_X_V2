/**
 * E158 - documento novo precisa entrar na memoria de busca da IA.
 *
 * Causa medida no codigo (31/12/2026):
 *  1. `rag-embed-backfill` so varria chunks no caminho global quando
 *     `pending.length === 0` (nao havia memoria vencida na fila). Com memoria
 *     antiga esperando, o documento recem-criado (doc-parse/doc-rechunk) nunca
 *     era vetorizado; `match_documents` exige `embedding IS NOT NULL`.
 *  2. `rag-ingest` no caminho sincrono (sem `Accept: text/event-stream`) gravava
 *     os chunks sem `embedding_status: 'pending'` e nao chamava o backfill:
 *     o documento era marcado `indexed` sem nenhum vetor e o filtro
 *     `embedding_status IN ('pending','failed')` nem o enxergava.
 *
 * O teste roda o handler REAL do backfill e o codigo do rag-ingest, com banco
 * e embedder simulados (sem rede).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({
  gravadosChunks: [] as Array<Record<string, unknown>>,
  consultas: [] as Array<{ tabela: string; filtros: string[] }>,
}));

function consultaFalsa(tabela: string) {
  const filtros: string[] = [];
  estado.consultas.push({ tabela, filtros });
  const c: Record<string, unknown> = {
    select: () => c,
    is: (col: string, v: unknown) => (filtros.push(`${col} IS ${v}`), c),
    in: (col: string, v: unknown[]) => (filtros.push(`${col} IN ${v.join(',')}`), c),
    lt: (col: string) => (filtros.push(`${col}<`), c),
    not: (col: string) => (filtros.push(`${col} NOT`), c),
    eq: (col: string) => (filtros.push(`${col}=`), c),
    order: () => c,
    limit: () => c,
    update: (valor: Record<string, unknown>) => {
      estado.gravadosChunks.push(valor);
      return c;
    },
    then: (ok: (r: unknown) => unknown) => {
      if (tabela === 'agent_memories_v2') {
        // memoria vencida na fila: e o cenario que antes bloqueava os chunks
        return ok({ data: [{ id: 'm1', content: 'memoria antiga aguardando vetor' }], error: null });
      }
      if (tabela === 'chunks') {
        return ok({ data: [{ id: 'c1', content: 'trecho do documento novo' }], error: null });
      }
      return ok({ data: [], error: null });
    },
  };
  return c;
}

const supabaseFalso = {
  createClient: () => ({
    rpc: async () => ({ data: true, error: null }),
    from: consultaFalsa,
  }),
};

const compartilhado = {
  getCorsHeaders: () => ({}),
  handleCorsPreflight: () => new Response(null),
  checkRateLimit: () => ({ allowed: true }),
  createRateLimitResponse: () => new Response(null, { status: 429 }),
  getRateLimitIdentifier: () => 'teste',
  RATE_LIMITS: { heavy: {}, standard: {} },
  requireEnv: (nome: string) =>
    nome === 'SUPABASE_ANON_KEY' ? 'chave-anon' : 'https://ref.supabase.co',
  parseBody: async () => ({ data: {}, error: null }),
};

let handlerBackfill: (req: Request) => Promise<Response>;

beforeEach(() => {
  estado.gravadosChunks = [];
  estado.consultas = [];
  vi.stubGlobal('fetch', async (url: string | URL) => {
    if (String(url).includes('rag-embed-v2')) {
      return new Response(
        JSON.stringify({
          embeddings: [[0.1, 0.2, 0.3]],
          model: 'text-embedding-3-large',
          degraded: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return new Response('{}', { status: 200 });
  });
});

describe('E158 - documento novo na memoria de busca', () => {
  it('backfill vetoriza chunks mesmo com memoria vencida na fila', async () => {
    if (!handlerBackfill) {
      const fonte = readFileSync(
        resolve(process.cwd(), 'supabase/functions/rag-embed-backfill/index.ts'),
        'utf-8',
      );
      const { default: ts } = await import('typescript');
      const js = ts.transpileModule(fonte, {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      }).outputText;
      const mods: Record<string, unknown> = {
        'npm:@supabase/supabase-js@2.49.4': supabaseFalso,
        'https://esm.sh/@supabase/supabase-js@2.49.4': supabaseFalso,
        '../_shared/mod.ts': compartilhado,
        '../_shared/auth.ts': { authenticateRequest: async () => ({ user: null, error: null }) },
        '../_shared/contracts.ts': { RagEmbedBackfillContracts: {} },
        '../_shared/callerIdentity.ts': {
          identifyCaller: async (_req: Request, _admin: unknown, opts: { jobName: string }) => ({
            kind: opts.jobName === 'rag-embed-backfill' ? 'cron' : 'denied',
            userId: null,
            workspaceId: null,
            error: new Response('negado', { status: 401 }),
          }),
        },
        '../_shared/edgeTelemetry.ts': {
          handlerComTelemetria: (_nome: string, h: (r: Request) => Promise<Response>) => h,
        },
      };
      const corpo = js.replace(
        /import\s+(?:\*\s+as\s+(\w+)|\{([^}]+)\}|(\w+))\s+from\s+['"]([^'"]+)['"];?/g,
        (_m, ns: string, named: string, def: string, spec: string) => {
          const mod = mods[spec];
          if (!mod) return '';
          if (ns) return `const ${ns} = globalThis.__e158Mods[${JSON.stringify(spec)}];`;
          if (def) return `const ${def} = globalThis.__e158Mods[${JSON.stringify(spec)}].default ?? globalThis.__e158Mods[${JSON.stringify(spec)}];`;
          return `const {${named.replace(/\s+as\s+/g, ': ')}} = globalThis.__e158Mods[${JSON.stringify(spec)}];`;
        },
      );
      (globalThis as Record<string, unknown>).__e158Mods = mods;
      // `Deno.env` nao existe no Vitest: o handler real le as chaves por ele.
      const envFalso = {
        SUPABASE_URL: 'https://ref.supabase.co',
        SUPABASE_ANON_KEY: 'chave-anon',
        SUPABASE_SERVICE_ROLE_KEY: 'chave-de-servico',
      };
      // deno-lint-ignore no-new-func
      let capturado: ((r: Request) => Promise<Response>) | null = null;
      new Function('Deno', corpo)({
        env: { get: (k: string) => envFalso[k] },
        serve: (h: (r: Request) => Promise<Response>) => {
          capturado = h;
        },
      });
      handlerBackfill = capturado!;
    }

    const resp = await handlerBackfill(new Request('https://ref.supabase.co/functions/v1/rag-embed-backfill', {
      method: 'POST',
      headers: { 'x-cron-secret': 'token-do-job', 'Content-Type': 'application/json' },
      body: '{}',
    }));
    const json = await resp.json();
    expect(resp.status).toBe(200);
    const consultaChunks = estado.consultas.find((q) => q.tabela === 'chunks');
    expect(consultaChunks, 'o backfill global precisa consultar chunks mesmo com memoria na fila').toBeTruthy();
    expect(consultaChunks!.filtros).toContain('embedding IS null');
    expect(consultaChunks!.filtros).toContain('embedding_status IN pending,failed');
    expect(json.chunk_candidates).toBe(1);
    expect(estado.gravadosChunks.some((g) => g.embedding_status === 'done')).toBe(true);
  });

  it('rag-ingest sincrono grava chunks como pending e dispara o backfill', async () => {
    const fonte = readFileSync(resolve(process.cwd(), 'supabase/functions/rag-ingest/index.ts'), 'utf-8');
    const ini = fonte.indexOf('// Sync fallback');
    const fim = fonte.indexOf('} catch (error: any)', ini);
    const bloco = fonte.slice(ini, fim);
    expect(bloco).toMatch(/embedding_status:\s*'pending'/);
    expect(bloco).toMatch(/rag-embed-backfill/);
    expect(bloco).toMatch(/document_id/);
    // o documento nao pode mais ser marcado indexed sem vetor: ou o bloco
    // dispara o backfill, ou grava o embedding na hora.
    expect(bloco).toMatch(/rag-embed-backfill|embedBatch|embedOne/);
  });
});
