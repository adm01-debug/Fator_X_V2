/**
 * audio-transcribe e image-analysis baixam mídia por URL do usuário: destino privado
 * é recusado antes do fetch, há teto de tamanho e imagem comum vira base64 sem
 * estourar a pilha.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { join } from 'node:path';

type Handler = (req: Request) => Promise<Response>;

const estado = vi.hoisted(() => ({
  handlers: [] as Array<(req: Request) => Promise<Response>>,
}));

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (h: Handler) => estado.handlers.push(h),
}));
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', () => ({
  encode: (b: Uint8Array) => Buffer.from(b).toString('base64'),
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, h: unknown) => h,
}));
vi.mock('../../supabase/functions/_shared/rate-limiter-db.ts', () => ({
  sharedRateLimitResponse: async () => null,
}));
vi.mock('../../supabase/functions/_shared/ai-provider.ts', () => ({
  registrarConsumoLlm: async () => {},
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
      supabase: { rpc: async () => ({ data: null, error: null }) },
      supabaseAdmin: {},
      error: null,
    }),
    checkRateLimit: () => ({ allowed: true }),
    createRateLimitResponse: () => new Response(null, { status: 429 }),
    getRateLimitIdentifier: () => 'id',
    RATE_LIMITS: { standard: {}, heavy: {} },
    parseBody: async (req: Request, schema: { parse: (v: unknown) => unknown }) => ({
      data: schema.parse(await req.json()),
    }),
  };
});

let audio: Handler;
let imagem: Handler;

beforeAll(async () => {
  // Caminho montado em runtime: o `tsc` do app não entra nos imports Deno das edges.
  const funcoes = join(process.cwd(), 'supabase/functions');
  await import(/* @vite-ignore */ join(funcoes, 'audio-transcribe/index.ts'));
  await import(/* @vite-ignore */ join(funcoes, 'image-analysis/index.ts'));
  [audio, imagem] = estado.handlers;
});

afterEach(() => vi.unstubAllGlobals());

function ambiente(respostas: (url: string, init?: RequestInit) => Response) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => respostas(url, init));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('Deno', {
    env: { get: () => 'token' },
    resolveDns: async (_h: string, tipo: string) => {
      if (tipo === 'A') return ['93.184.216.34'];
      throw Object.assign(new Error('sem registro'), { name: 'NotFound' });
    },
  });
  return fetchMock;
}

const post = (handler: Handler, corpo: unknown) =>
  handler(new Request('http://edge', { method: 'POST', body: JSON.stringify(corpo) }));

describe('mídia por URL', () => {
  it.each([
    ['audio-transcribe', () => audio, { audio_url: 'http://169.254.169.254/latest' }],
    ['image-analysis', () => imagem, { image_url: 'http://127.0.0.1:8000/x.png' }],
  ])('%s recusa destino interno sem chamar fetch', async (_nome, handler, corpo) => {
    const fetchMock = ambiente(() => new Response('x'));
    const res = await post(handler(), corpo);
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['audio-transcribe', () => audio, { audio_url: 'https://cdn.exemplo.com/a.wav' }],
    ['image-analysis', () => imagem, { image_url: 'https://cdn.exemplo.com/a.png' }],
  ])('%s recusa arquivo acima do teto sem chamar o modelo', async (_nome, handler, corpo) => {
    const fetchMock = ambiente(
      () => new Response('x', { headers: { 'content-length': String(100 * 1024 * 1024) } }),
    );
    const res = await post(handler(), corpo);
    expect(res.status).toBe(413);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('image-analysis envia ao modelo uma imagem de 1 MiB baixada por URL', async () => {
    let enviado = '';
    ambiente((url, init) => {
      if (!url.includes('huggingface')) return new Response(new Uint8Array(1024 * 1024));
      enviado = String(init?.body);
      return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }));
    });
    const res = await post(imagem, { image_url: 'https://cdn.exemplo.com/a.png' });
    expect(res.status).toBe(200);
    expect(enviado.length).toBeGreaterThan(1024 * 1024);
  });

  it('image-analysis manda o MIME real da imagem ao modelo de visão', async () => {
    let enviado = '';
    ambiente((_url, init) => {
      enviado = String(init?.body);
      return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }));
    });
    const png = Buffer.alloc(200);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const res = await post(imagem, { image_base64: png.toString('base64') });
    expect(res.status).toBe(200);
    expect(enviado).toContain('data:image/png;base64,');

    // HEIC/AVIF têm `ftyp` no byte 4 (assinatura de mp4): nao podem sair como video
    // nem como JPEG. O rotulo fixo `image/jpeg` fazia o modelo recusar a imagem.
    const heic = Buffer.alloc(200);
    heic.write('ftypheic', 4);
    await post(imagem, { image_base64: heic.toString('base64') });
    expect(enviado).toContain('data:image/heic;base64,');

    const avif = Buffer.alloc(200);
    avif.write('ftypavif', 4);
    await post(imagem, { image_base64: avif.toString('base64') });
    expect(enviado).toContain('data:image/avif;base64,');
  });
});
