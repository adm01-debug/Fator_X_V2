/**
 * O insert do podcast leva o autor, como a RLS exige, e o pedido de voz usa `response_format`.
 *
 * Roda o handler real: o Vite não resolve `npm:` e `https:`, então o fonte é transpilado e os
 * imports, o banco e a rede entram simulados.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { beforeAll, describe, expect, it } from 'vitest';
import * as provedor from '../../supabase/functions/_shared/ai-provider';
import * as roteiro from '../../supabase/functions/notebook-podcast-generate/roteiro';
import * as duracao from '../../supabase/functions/notebook-podcast-generate/duracao';

const USER = '11111111-1111-4111-8111-111111111111';
const NOTEBOOK = '44444444-4444-4444-8444-444444444444';
const WS = '55555555-5555-4555-8555-555555555555';

const inseridos: Record<string, unknown> = {};
const chamadas: { url: string; corpo: Record<string, unknown> }[] = [];

const banco = {
  auth: { getUser: async () => ({ data: { user: { id: USER } } }) },
  rpc: async () => ({ data: null, error: null }),
  from: (tabela: string) => {
    const linha = () => {
      if (tabela === 'collections') return { id: NOTEBOOK, name: 'Vendas', workspace_id: WS };
      if (tabela === 'workspace_members') return { user_id: USER, workspace_id: WS };
      return { id: 'podcast-1' };
    };
    const consulta = {
      select: () => consulta,
      eq: () => consulta,
      in: () => consulta,
      gt: () => consulta,
      order: () => consulta,
      limit: () => consulta,
      update: () => consulta,
      insert: (valor: unknown) => {
        inseridos[tabela] = valor;
        return consulta;
      },
      maybeSingle: async () => ({ data: linha(), error: null }),
      single: async () => ({ data: linha(), error: null }),
      then: (ok: (r: unknown) => unknown) => ok({ data: null, error: null }),
    };
    return consulta;
  },
  storage: { from: () => ({ upload: async () => ({ error: null }) }) },
};

const modulos: Record<string, unknown> = {
  'https://deno.land/std@0.224.0/dotenv/load.ts': {},
  'https://esm.sh/@supabase/supabase-js@2.49.4': { createClient: () => banco },
  '../_shared/mod.ts': {
    RATE_LIMITS: { heavy: {} },
    getCorsHeaders: () => ({}),
    checkRateLimit: () => ({ allowed: true }),
    sharedRateLimitResponse: async () => null,
    getRateLimitIdentifier: () => USER,
    requireEnv: (nome: string) => nome,
    parseBody: async (req: Request) => ({ data: await req.json(), error: null }),
    fetchWithTimeout: async (url: string, init: { body: string }) => {
      chamadas.push({ url, corpo: JSON.parse(init.body) });
      return url.endsWith('/audio/speech')
        ? new Response(new Uint8Array(32000))
        : new Response(JSON.stringify({ choices: [{ message: { content: 'Olá.' } }] }));
    },
  },
  '../_shared/contracts.ts': { NotebookPodcastGenerateContracts: {} },
  '../_shared/ai-provider.ts': provedor,
  '../_shared/edgeTelemetry.ts': { handlerComTelemetria: (_nome: string, h: unknown) => h },
  './corpus.ts': { coletarCorpus: async () => 'Nota sobre vendas.' },
  './roteiro.ts': roteiro,
  './duracao.ts': duracao,
};

function carregarHandler(): (req: Request) => Promise<Response> {
  const fonte = readFileSync(
    resolve(process.cwd(), 'supabase/functions/notebook-podcast-generate/index.ts'),
    'utf-8',
  );
  const { outputText } = ts.transpileModule(fonte, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  let handler: ((req: Request) => Promise<Response>) | undefined;
  const Deno = {
    serve: (h: (req: Request) => Promise<Response>) => {
      handler = h;
    },
  };
  const importar = (nome: string) => {
    if (!(nome in modulos)) throw new Error(`import sem simulação: ${nome}`);
    return modulos[nome];
  };
  new Function('require', 'exports', 'Deno', outputText)(importar, {}, Deno);
  return handler!;
}

describe('notebook-podcast-generate', () => {
  beforeAll(async () => {
    const res = await carregarHandler()(
      new Request('https://edge.local', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt' },
        body: JSON.stringify({ notebook_id: NOTEBOOK, voice: 'alloy', force: true }),
      }),
    );
    expect(res.status).toBe(200);
  });

  it('grava o autor no insert, como a policy de insert exige', () => {
    expect(inseridos.notebook_podcasts).toMatchObject({
      user_id: USER,
      created_by: USER,
      workspace_id: WS,
    });
  });

  it('pede o áudio em MP3 pelo parâmetro documentado', () => {
    const tts = chamadas.find((c) => c.url.endsWith('/audio/speech'));
    expect(tts?.corpo.response_format).toBe('mp3');
    expect(tts?.corpo).not.toHaveProperty('format');
  });
});
