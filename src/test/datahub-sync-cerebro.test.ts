import { beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

/**
 * `sync_to_cerebro` passava o filtro em SQL para `.or()` do PostgREST (toda entidade filtrada
 * era gravada como falha) e cliente, fornecedor e transportadora dividiam a mesma chave
 * (source_db, source_table), um sobrescrevendo o outro.
 */
const h = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
  estado: new Map<string, Record<string, unknown>>(),
}));

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (fn: (req: Request) => Promise<Response>) => {
    h.handler = fn;
  },
}));
vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'admin' } } }) },
    rpc: async () => ({ data: true, error: null }),
    from: (tabela: string) => {
      const filtros: string[] = [];
      let erro: { message: string } | null = null;
      const builder = {
        select: () => builder,
        eq: (c: string, v: unknown) => (filtros.push(`${c}=${v}`), builder),
        neq: (c: string, v: unknown) => (filtros.push(`${c}!=${v}`), builder),
        not: (c: string, op: string, v: unknown) => (filtros.push(`${c} not ${op} ${v}`), builder),
        // Como o PostgREST: SQL solto não é uma árvore lógica válida.
        or: () => ((erro = { message: 'failed to parse logic tree' }), builder),
        then: (ok: (v: unknown) => unknown) =>
          ok({ count: filtros.includes(`is_supplier=true`) ? 7 : 100, error: erro }),
        upsert: async (linha: Record<string, unknown>) => {
          if (tabela === 'datahub_sync_state') {
            h.estado.set(`${linha.source_db}/${linha.source_table}`, linha);
          }
          return { error: null };
        },
      };
      return builder;
    },
  }),
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, fn: unknown) => fn,
}));
vi.mock('../../supabase/functions/_shared/mod.ts', () => ({
  z,
  getCorsHeaders: () => ({}),
  handleCorsPreflight: () => new Response(null),
  requireEnv: () => 'valor',
  checkRateLimit: async () => ({ allowed: true }),
  createRateLimitResponse: () => new Response(null, { status: 429 }),
  getRateLimitIdentifier: () => 'teste',
  RATE_LIMITS: { datahub: {}, heavy: {} },
  parseBody: async (req: Request) => ({ data: await req.json(), error: null }),
}));

let resposta: { com_erro: number; medidas: number };

beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: () => 'valor' } });
  // Caminho em variável: o tsc do app não deve seguir o código Deno da edge.
  const edge = '../../supabase/functions/datahub-query/index.ts';
  await import(/* @vite-ignore */ edge);
  const res = await h.handler!(
    new Request('http://edge/datahub-query', {
      method: 'POST',
      headers: { Authorization: 'Bearer admin' },
      body: JSON.stringify({ action: 'sync_to_cerebro' }),
    }),
  );
  resposta = await res.json();
});

describe('datahub-query sync_to_cerebro', () => {
  it('mede as entidades com filtro sem falhar', () => {
    expect(resposta.com_erro).toBe(0);
    expect([...h.estado.values()].map((l) => l.status)).not.toContain('failed');
  });

  it('grava uma linha por entidade, sem sobrescrever as que leem `companies`', () => {
    expect(h.estado.size).toBe(resposta.medidas);
    const chave = 'bancodadosclientes/companies';
    expect(h.estado.get(`${chave}:fornecedor`)?.records_total).toBe(7);
    expect(h.estado.get(`${chave}:cliente`)?.records_total).toBe(100);
    expect(h.estado.has(`${chave}:transportadora`)).toBe(true);
  });
});
