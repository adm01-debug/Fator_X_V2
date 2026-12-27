/**
 * Podcast do notebook: dono da linha (NPG-a, NPG-f), notebook antigo sem workspace (ACH-9), uma geração
 * por vez (NPG-e), consumo e orçamento (NPG-d), cancelamento entre blocos e duração medida (NPG-g).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregarEdge,
  estado,
  gravado,
  interceptarFetch,
  json,
  limparEstado,
  pedido,
  type Linha,
} from './lote2-e2-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e2-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e2-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e2-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', async () => (await import('./lote2-e2-suporte')).modBase64); // prettier-ignore
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e2-suporte')).modTelemetria); // prettier-ignore
// Cota por minuto não é o assunto destes testes.
vi.mock('../../supabase/functions/_shared/rate-limiter.ts', async (original) => ({
  ...(await original<object>()),
  checkRateLimit: () => ({ allowed: true, remaining: 1, resetMs: 0 }),
}));

const WS = '22222222-2222-4222-8222-222222222222';
const EU = '44444444-4444-4444-8444-444444444444';
const eu = `Bearer usuario:${EU}`;
import { duracaoDoMp3 } from '../../supabase/functions/notebook-podcast-generate/duracao';

vi.mock('https://deno.land/std@0.224.0/dotenv/load.ts', () => ({}));

const NB = '55555555-5555-4555-8555-555555555555';

/** Quadros MPEG-1 Layer III de 128 kbps e 44,1 kHz: 417 bytes e 26,12 ms cada. */
const mp3 = (quadros: number) => {
  const bytes = new Uint8Array(417 * quadros);
  for (let i = 0; i < quadros; i++) bytes.set([0xff, 0xfb, 0x90, 0x00], 417 * i);
  return bytes;
};

let chamadas: ReturnType<typeof interceptarFetch>;
let roteiro = 'Olá, este é o podcast.';
let aoNarrar = () => {};
const vozes = () => chamadas.filter((c) => c.url.endsWith('/audio/speech')).length;

const gerar = async () => {
  const edge = await carregarEdge('notebook-podcast-generate', { OPENROUTER_API_KEY: 'or' });
  const r = await edge(pedido({ notebook_id: NB }, eu));
  return { status: r.status, corpo: (await r.json()) as Linha };
};

beforeEach(() => {
  limparEstado();
  roteiro = 'Olá, este é o podcast.';
  aoNarrar = () => {};
  estado.tabelas = {
    workspace_members: [{ id: 'm1', user_id: EU, workspace_id: WS }],
    collections: [{ id: NB, name: 'Canecas', workspace_id: WS, user_id: EU }],
    notebook_notes: [{ title: 'N', body_md: 'texto', collection_id: NB }],
  };
  chamadas = interceptarFetch((url) => {
    if (!url.endsWith('/audio/speech')) {
      return json({ choices: [{ message: { content: roteiro } }], usage: { total_tokens: 50 } });
    }
    aoNarrar();
    return new Response(mp3(100));
  });
});

describe('notebook-podcast-generate', () => {
  it('a linha nasce de quem gerou, o gasto fica registrado e a duração é a do áudio', async () => {
    const { status } = await gerar();
    expect(status).toBe(200);
    expect(gravado('notebook_podcasts')[0]).toMatchObject({ user_id: EU, workspace_id: WS });
    expect(gravado('notebook_podcasts', 'update').at(-1)).toMatchObject({
      status: 'ready',
      duration_seconds: 3,
    });
    const consumo = gravado('usage_records');
    expect(consumo).toHaveLength(2);
    expect(consumo[0]).toMatchObject({ tokens: 50, workspace_id: WS, user_id: EU });
    expect(consumo[1]).toMatchObject({ metadata: { input_chars: roteiro.length } });
  });

  it('orçamento esgotado e geração em andamento recusam antes de pagar', async () => {
    estado.rpc.check_budget = () => ({ data: { configured: true, allowed: false }, error: null });
    expect((await gerar()).status).toBe(402);
    delete estado.rpc.check_budget;
    estado.tabelas.notebook_podcasts = [
      { id: 'p0', notebook_id: NB, user_id: EU, status: 'generating', created_at: new Date().toISOString() }, // prettier-ignore
    ];
    expect((await gerar()).status).toBe(409);
    expect(chamadas).toHaveLength(0);
  });

  it('notebook antigo sem workspace funciona para o dono, e só para ele', async () => {
    estado.tabelas.collections = [{ id: NB, name: 'Antigo', workspace_id: null, user_id: EU }];
    expect((await gerar()).status).toBe(200);
    expect(gravado('notebook_podcasts')[0]).toMatchObject({ workspace_id: WS });
    estado.tabelas.collections[0].user_id = 'outra-pessoa';
    expect((await gerar()).status).toBe(403);
  });

  it('cancelar no meio da narração para nos blocos seguintes', async () => {
    roteiro = Array.from({ length: 8 }, () => 'a'.repeat(3_900)).join('\n\n');
    aoNarrar = () => {
      estado.tabelas.notebook_podcasts[0].cancel_requested = true;
    };
    const { corpo } = await gerar();
    expect(corpo.podcast).toMatchObject({ status: 'canceled' });
    expect(vozes()).toBe(3);
    // O que já foi narrado foi pago.
    expect(gravado('usage_records').at(-1)).toMatchObject({ metadata: { input_chars: 11_700 } });
  });
});

describe('duração do MP3', () => {
  it('soma os quadros, pula o cabeçalho ID3 e não chuta quando não é MP3', () => {
    expect(duracaoDoMp3(mp3(383))).toBe(10);
    const id3 = [0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 5, 1, 2, 3, 4, 5];
    expect(duracaoDoMp3(new Uint8Array([...id3, ...mp3(383)]))).toBe(10);
    expect(duracaoDoMp3(new Uint8Array(500))).toBeNull();
  });
});
