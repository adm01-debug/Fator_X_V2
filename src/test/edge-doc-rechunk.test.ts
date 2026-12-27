/** doc-rechunk: coleção sem knowledge_base, chunks com dono e troca de versão que não esvazia. */
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';

type Linha = Record<string, unknown> & { is_active: boolean; chunk_version: number };

const h = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
  chunks: [] as Array<Record<string, unknown> & { is_active: boolean; chunk_version: number }>,
  falharAoArquivar: false,
  auditoria: null as null | { message: string },
  documento: {} as Record<string, unknown>,
}));

const DOC = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Manual',
  chunk_size: 800,
  chunk_overlap: 100,
  chunk_strategy: 'fixed',
  chunk_version: 1,
  parsed_text: 'Texto do manual de gravação. '.repeat(60),
  collection_id: 'col-1',
  workspace_id: null,
  user_id: null,
  metadata: {},
  collections: { name: 'Notebook', workspace_id: 'ws-1', knowledge_base_id: null },
};

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (fn: (req: Request) => Promise<Response>) => {
    h.handler = fn;
  },
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, fn: unknown) => fn,
}));
vi.mock('../../supabase/functions/_shared/mod.ts', async () => {
  const { z } = await import('zod');
  const json = (_req: Request, corpo: unknown, status = 200) =>
    new Response(JSON.stringify(corpo), { status });
  return {
    z,
    jsonResponse: json,
    errorResponse: (req: Request, error: string, status: number) => json(req, { error }, status),
    handleCorsPreflight: () => new Response(null),
    getCorsHeaders: () => ({}),
    checkRateLimit: () => ({ allowed: true }),
    createRateLimitResponse: () => new Response(null, { status: 429 }),
    getRateLimitIdentifier: () => 'u',
    RATE_LIMITS: { heavy: {} },
    authenticateRequest: async () => ({ error: null, user: { id: 'u-1' } }),
    parseBody: async (req: Request) => ({ data: await req.json(), error: null }),
  };
});
vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', () => ({
  createClient: () => ({
    functions: { invoke: async () => ({ error: null }) },
    from: (tabela: string) => {
      const filtros: Array<(l: Linha) => boolean> = [];
      let acao: 'select' | 'update' | 'delete' = 'select';
      let patch: Record<string, unknown> = {};
      const executar = () => {
        if (tabela === 'audit_events') return { error: h.auditoria };
        if (tabela === 'documents' && acao === 'update') Object.assign(h.documento, patch);
        if (tabela !== 'chunks') return { data: null, error: null };
        const alvo = h.chunks.filter((l) => filtros.every((f) => f(l)));
        if (acao === 'update') {
          if (h.falharAoArquivar && patch.is_active === false) {
            h.falharAoArquivar = false;
            return { error: { message: 'x' } };
          }
          alvo.forEach((l) => Object.assign(l, patch));
        }
        if (acao === 'delete') h.chunks = h.chunks.filter((l) => !alvo.includes(l));
        return { data: alvo.map((l) => ({ ...l })), error: null };
      };
      const b = {
        select: () => b,
        order: () => b,
        limit: () => b,
        eq: (c: string, v: unknown) => (filtros.push((l) => l[c] === v || c === 'document_id'), b),
        neq: (c: string, v: unknown) => (filtros.push((l) => l[c] !== v), b),
        in: (c: string, v: unknown[]) => (filtros.push((l) => v.includes(l[c])), b),
        update: (p: Record<string, unknown>) => ((acao = 'update'), (patch = p), b),
        delete: () => ((acao = 'delete'), b),
        insert: (linhas: Linha | Linha[]) => {
          if (tabela === 'chunks') h.chunks.push(...(linhas as Linha[]));
          return b;
        },
        maybeSingle: async () => ({
          data: tabela === 'documents' ? DOC : { user_id: 'u-1' },
          error: null,
        }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve(executar()).then(ok),
      };
      return b;
    },
  }),
}));

const EDGE = '../../supabase/functions/doc-rechunk/index.ts';
const chamar = () =>
  h.handler!(
    new Request('http://edge/doc-rechunk', {
      method: 'POST',
      body: JSON.stringify({ document_id: DOC.id, chunk_size: 400 }),
    }),
  );
const ativos = () => h.chunks.filter((c) => c.is_active);

beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: () => 'x' } });
  await import(/* @vite-ignore */ EDGE);
});

beforeEach(() => {
  h.chunks = [{ id: 'antigo', is_active: true, chunk_version: 1 }];
  h.falharAoArquivar = false;
  h.auditoria = null;
  h.documento = {};
});

describe('doc-rechunk', () => {
  it('aceita coleção sem knowledge_base e grava o dono nos chunks', async () => {
    expect((await chamar()).status).toBe(200);
    expect(ativos().length).toBeGreaterThan(0);
    expect(ativos().every((c) => c.chunk_version === 2)).toBe(true);
    expect(ativos()[0]).toMatchObject({ workspace_id: 'ws-1', user_id: 'u-1' });
  });

  it('não deixa o documento preso em processing', async () => {
    expect((await chamar()).status).toBe(200);
    expect(h.documento).toMatchObject({ status: 'indexed', chunk_version: 2 });
  });

  it('falha ao arquivar mantém só a versão anterior', async () => {
    h.falharAoArquivar = true;
    vi.spyOn(console, 'error').mockImplementation(() => {});

    expect((await chamar()).status).toBe(500);
    // Nada é apagado: os novos ficam inativos e a próxima tentativa usa a versão seguinte.
    expect(ativos()).toEqual([{ id: 'antigo', is_active: true, chunk_version: 1 }]);
  });

  it('erro da auditoria deixa rastro', async () => {
    h.auditoria = { message: 'rls' };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect((await chamar()).status).toBe(200);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('rls'));
  });
});
