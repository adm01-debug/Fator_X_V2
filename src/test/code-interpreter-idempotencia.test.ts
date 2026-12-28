/**
 * code-interpreter-execute com `Idempotency-Key`: repetir o pedido devolve a resposta guardada. A
 * tabela de chaves só aceita o client de serviço.
 */
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

type Handler = (req: Request) => Promise<Response>;

const banco = vi.hoisted(() => ({
  chaves: new Map<string, Record<string, unknown>>(),
  execucoes: 0,
}));

/** `servico` ignora a RLS; o client do usuário não insere nem lê a linha sem dono. */
const cliente = vi.hoisted(() => (servico: boolean) => ({
  rpc: async () => ({ data: null, error: null }),
  from(tabela: string) {
    let chave = '';
    const q = {
      select: () => q,
      eq: (_coluna: string, valor: string) => {
        chave = valor;
        return q;
      },
      insert(linha: Record<string, unknown>) {
        if (tabela === 'code_executions') {
          banco.execucoes++;
          return q;
        }
        if (tabela !== 'idempotency_keys') return Promise.resolve({ error: null });
        if (!servico) return Promise.resolve({ error: { code: '42501' } });
        banco.chaves.set(String(linha.key), linha);
        return Promise.resolve({ error: null });
      },
      single: async () => {
        if (tabela === 'code_executions') return { data: { id: 'exec-1' }, error: null };
        const linha = servico ? banco.chaves.get(chave) : undefined;
        return { data: linha ?? null, error: linha ? null : { code: 'PGRST116' } };
      },
    };
    return q;
  },
}));

const estado = vi.hoisted(() => ({ handler: null as unknown }));

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', () => ({
  createClient: () => cliente(false),
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, h: unknown) => h,
}));
vi.mock('../../supabase/functions/_shared/contracts.ts', () => ({
  CodeInterpreterExecuteContracts: {},
}));
vi.mock('../../supabase/functions/_shared/mod.ts', () => ({
  authenticateRequest: async () => ({
    user: { id: 'u1' },
    workspaceId: 'ws1',
    supabase: cliente(false),
    supabaseAdmin: cliente(true),
    error: null,
  }),
  exigirCota: async () => null,
  validateWorkspaceMembership: async () => true,
  parseBody: async (req: Request) => ({ data: await req.json() }),
  getCorsHeaders: () => ({}),
  RATE_LIMITS: {},
  fetchWithTimeout: async () =>
    Response.json({ choices: [{ message: { content: '{"stdout":"2","exit_code":0}' } }] }),
}));

const chamar = () =>
  (estado.handler as Handler)(
    new Request('http://edge', {
      method: 'POST',
      headers: { Authorization: 'Bearer jwt', 'Idempotency-Key': 'pedido-1' },
      body: JSON.stringify({ runtime: 'node', code: 'console.log(1+1)' }),
    }),
  );

beforeAll(async () => {
  vi.stubGlobal('Deno', {
    env: { get: () => 'valor' },
    serve: (h: unknown) => {
      estado.handler = h;
    },
  });
  // Caminho em variável: o módulo é Deno e não entra no typecheck do front.
  const caminho = join(process.cwd(), 'supabase/functions/code-interpreter-execute/index.ts');
  await import(/* @vite-ignore */ caminho);
});

describe('code-interpreter-execute com Idempotency-Key', () => {
  it('o replay devolve a resposta guardada sem executar de novo', async () => {
    expect((await chamar()).status).toBe(200);
    const replay = await chamar();
    expect(replay.headers.get('X-Idempotency-Cache')).toBe('HIT');
    expect(await replay.json()).toEqual({ id: 'exec-1' });
    expect(banco.execucoes).toBe(1);
  });
});
