/**
 * O fallback textual da `semantic-search` conta ocorrências e passava de 1 (a tela
 * mostrava "Score: 300%"), e o upload grava em `documents.source_url` o caminho do
 * Storage, que o "Abrir origem" abria como link relativo e caía em 404.
 *
 * Roda o handler real com os imports do Deno e o banco simulados.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';

const estado = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
  chunks: [] as Array<{ id: string; document_id: string; content: string }>,
  documentos: [] as Array<{ id: string; title: string; source_url: string | null }>,
  usuario: 'u1',
}));

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (h: (req: Request) => Promise<Response>) => {
    estado.handler = h;
  },
}));

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: estado.usuario } } }) },
    from: (tabela: string) => {
      const consulta = {
        select: () => consulta,
        ilike: () => consulta,
        limit: () => consulta,
        in: () => consulta,
        then: (ok: (r: unknown) => unknown) =>
          ok({ data: tabela === 'chunks' ? estado.chunks : estado.documentos, error: null }),
      };
      return consulta;
    },
  }),
}));

vi.mock('../../supabase/functions/_shared/mod.ts', async () => ({
  z: (await vi.importActual<typeof import('zod')>('zod')).z,
  checkRateLimit: () => ({ allowed: true }),
  createRateLimitResponse: () => new Response(null, { status: 429 }),
  getRateLimitIdentifier: () => 'u1',
  RATE_LIMITS: { heavy: {} },
  requireEnv: () => 'https://ref.supabase.co',
  getCorsHeaders: () => ({}),
  // A edge valida pelo contrato v1; aqui ele roda de verdade, sem o envelope 422.
  parseBody: async (req: Request, contratos: { v1: { parse: (v: unknown) => unknown } }) => ({
    data: contratos.v1.parse(await req.json()),
    error: null,
  }),
}));

vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, h: unknown) => h,
}));

interface Resultado {
  chunk_id: string;
  similarity: number;
  source_url: string | null;
}

async function buscar(query: string): Promise<Resultado[]> {
  const res = await estado.handler!(
    new Request('https://edge.local/semantic-search', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt' },
      body: JSON.stringify({ query }),
    }),
  );
  return (await res.json()).results;
}

beforeAll(async () => {
  // Embedder indisponível: a busca cai no fallback textual.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 503 })),
  );
  // Caminho em variável: o tsc não segue o import para dentro do código Deno.
  const edge = '../../supabase/functions/semantic-search/index.ts';
  await import(/* @vite-ignore */ edge);
});

describe('semantic-search — score e origem', () => {
  it('limita o score a 1 sem perder a ordem', async () => {
    estado.chunks = [
      { id: 'menos', document_id: 'd1', content: 'multa '.repeat(12) },
      { id: 'mais', document_id: 'd1', content: 'multa '.repeat(30) },
    ];
    estado.documentos = [];
    const resultados = await buscar('multa');
    expect(resultados.map((r) => r.chunk_id)).toEqual(['mais', 'menos']);
    expect(resultados.map((r) => r.similarity)).toEqual([1, 1]);
  });

  it('só devolve source_url que abre como link', async () => {
    estado.chunks = [
      { id: 'a', document_id: 'upload', content: 'prazo' },
      { id: 'b', document_id: 'web', content: 'prazo' },
      { id: 'c', document_id: 'script', content: 'prazo' },
    ];
    estado.documentos = [
      { id: 'upload', title: 'contrato.pdf', source_url: 'u1/ing-1/contrato.pdf' },
      { id: 'web', title: 'Página', source_url: 'https://exemplo.com/pagina' },
      { id: 'script', title: 'x', source_url: 'javascript:alert(1)' },
    ];
    const resultados = await buscar('prazo');
    expect(Object.fromEntries(resultados.map((r) => [r.chunk_id, r.source_url]))).toEqual({
      a: null,
      b: 'https://exemplo.com/pagina',
      c: null,
    });
  });
});

describe('semantic-search — cache', () => {
  it('a mesma busca de outro usuário não recebe os trechos guardados do primeiro', async () => {
    estado.documentos = [];
    estado.usuario = 'u1';
    estado.chunks = [{ id: 'do-u1', document_id: 'd1', content: 'rescisão' }];
    expect((await buscar('rescisão')).map((r) => r.chunk_id)).toEqual(['do-u1']);

    // Para o segundo usuário a RLS devolve outra coisa; aqui, nada.
    estado.usuario = 'u2';
    estado.chunks = [];
    expect(await buscar('rescisão')).toEqual([]);
  });
});
