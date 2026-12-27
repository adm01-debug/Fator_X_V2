/**
 * audio-transcribe: sem tempos ou sem tradução é erro (não a transcrição com outro nome), manda ao
 * modelo o Content-Type do arquivo real e registra o consumo em `usage_records`.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { join } from 'node:path';

type Handler = (req: Request) => Promise<Response>;

const estado = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
  consumo: [] as Array<Record<string, unknown>>,
}));

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (h: Handler) => {
    estado.handler = h;
  },
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, h: unknown) => h,
}));
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', () => ({
  encode: (b: ArrayBuffer) => Buffer.from(b).toString('base64'),
}));
vi.mock('../../supabase/functions/_shared/mod.ts', async () => {
  const { z } = await import('zod');
  const json = (_req: Request, corpo: unknown, status = 200) =>
    new Response(JSON.stringify(corpo), { status });
  return {
    z,
    getCorsHeaders: () => ({}),
    handleCorsPreflight: () => new Response(null),
    jsonResponse: json,
    errorResponse: (req: Request, erro: string, status: number) =>
      json(req, { error: erro }, status),
    authenticateRequest: async () => ({
      user: { id: 'u1' },
      workspaceId: 'ws-1',
      supabase: {},
      supabaseAdmin: {
        rpc: async () => ({ data: null, error: null }),
        from: (tabela: string) => ({
          insert: async (linha: Record<string, unknown>) => {
            estado.consumo.push({ tabela, ...linha });
            return { error: null };
          },
        }),
      },
      error: null,
    }),
    exigirCota: async () => null,
    RATE_LIMITS: { heavy: {} },
    parseBody: async (req: Request, schema: { parse: (v: unknown) => unknown }) => ({
      data: schema.parse(await req.json()),
    }),
  };
});

beforeAll(async () => {
  // Caminho montado em runtime: o `tsc` do app não entra nos imports Deno das edges.
  const funcoes = join(process.cwd(), 'supabase/functions');
  await import(/* @vite-ignore */ join(funcoes, 'audio-transcribe/index.ts'));
});

afterEach(() => {
  estado.consumo.length = 0;
  vi.unstubAllGlobals();
});

function ambiente() {
  const fetchMock = vi.fn(
    async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ text: ' olá ' })),
  );
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('Deno', { env: { get: () => 'token' } });
  return fetchMock;
}

const audio = (inicio: string) =>
  Buffer.concat([Buffer.from(inicio, 'latin1'), Buffer.alloc(120)]).toString('base64');

const post = (corpo: unknown) =>
  estado.handler!(new Request('http://edge', { method: 'POST', body: JSON.stringify(corpo) }));

describe('audio-transcribe', () => {
  it.each([{ action: 'translate' }, { format: 'srt' }, { format: 'vtt' }])(
    '%o que o modelo não entregou é erro, não a transcrição comum',
    async (extra) => {
      ambiente();
      const res = await post({ audio_base64: audio('RIFF'), ...extra });
      expect(res.status).toBe(502);
      expect(await res.json()).not.toHaveProperty('text');
    },
  );

  it.each([
    ['RIFF', 'audio/wav'],
    ['ID3\x04', 'audio/mpeg'],
    ['\xff\xfb\x90\x00', 'audio/mpeg'],
    ['fLaC', 'audio/flac'],
    ['OggS', 'audio/ogg'],
  ])('arquivo que começa com %j vai como %s', async (inicio, tipo) => {
    const fetchMock = ambiente();
    const res = await post({ audio_base64: audio(inicio) });
    expect(res.status).toBe(200);
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe(tipo);
  });

  it('registra o consumo sem inventar preço nem anular o orçamento', async () => {
    ambiente();
    const res = await post({ audio_base64: audio('RIFF'), language: 'pt' });
    expect(await res.json()).toMatchObject({ text: 'olá' });
    expect(estado.consumo).toEqual([
      expect.objectContaining({
        tabela: 'usage_records',
        workspace_id: 'ws-1',
        user_id: 'u1',
        cost_usd: 0,
        metadata: expect.objectContaining({ caller: 'audio-transcribe', cost_unknown: true }),
      }),
    ]);
  });
});
