/**
 * Imagem: URL interna não é buscada (IA-5), há teto de gasto e de tamanho (IA-6), o tipo real vai ao
 * modelo (IA-7), o recorte e as máscaras do product-mockup chegam à tela (PMK-b, PMK-e, E-6).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregarEdge,
  estado,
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
import { posicoes } from '@/components/tools/mockup/compor';

const chamar = async (edge: string, corpo: Linha) => {
  const r = await (await carregarEdge(edge))(pedido(corpo, eu));
  return { status: r.status, corpo: (await r.json()) as Linha };
};
const base64 = (bytes: number[]) =>
  Buffer.concat([Buffer.from(bytes), Buffer.alloc(200)]).toString('base64');
const resposta = () => json({ choices: [{ message: { content: 'uma caneca' } }], usage: { total_tokens: 9 } }); // prettier-ignore

beforeEach(() => {
  limparEstado();
  estado.tabelas = { workspace_members: [{ id: 'm1', user_id: EU, workspace_id: WS }] };
  estado.rpc.check_rate_limit_shared = () => ({ data: { allowed: true }, error: null });
});

describe('image-analysis', () => {
  it.each(['http://127.0.0.1:8000/x.png', 'https://169.254.169.254/latest', 'http://metadata/x'])(
    'não busca endereço interno (%s)',
    async (image_url) => {
      const chamadas = interceptarFetch(resposta);
      expect((await chamar('image-analysis', { image_url })).status).toBe(400);
      expect(chamadas).toHaveLength(0);
    },
  );

  it('arquivo acima do teto não chega ao modelo', async () => {
    const grande = () => new Response('x', { headers: { 'content-length': '104857600' } });
    const chamadas = interceptarFetch(grande);
    const r = await chamar('image-analysis', { image_url: 'https://cdn.exemplo.com/a.png' });
    expect(r.status).toBe(413);
    expect(chamadas).toHaveLength(1);
  });

  it('orçamento esgotado recusa antes de pagar, e a chamada paga fica registrada', async () => {
    const image_base64 = base64([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const chamadas = interceptarFetch(resposta);
    estado.rpc.check_budget = () => ({ data: { configured: true, allowed: false }, error: null });
    expect((await chamar('image-analysis', { image_base64 })).status).toBe(402);
    expect(chamadas).toHaveLength(0);

    estado.rpc.check_budget = () => ({ data: { configured: true, allowed: true }, error: null });
    expect((await chamar('image-analysis', { image_base64 })).status).toBe(200);
    expect(estado.gravacoes.find((g) => g.tabela === 'usage_records')?.valores).toMatchObject({
      workspace_id: WS,
      user_id: EU,
      tokens: 9,
    });
    expect(String(chamadas[0].init.body)).toContain('data:image/png;base64,');
  });
});

describe('product-mockup', () => {
  it('remover fundo devolve o recorte, e recusa do modelo não vira sucesso', async () => {
    interceptarFetch(() => new Response(new Uint8Array([1, 2, 3])));
    const pronto = await chamar('product-mockup', { action: 'remove_background', image_base64: 'QUJD' }); // prettier-ignore
    expect(pronto).toMatchObject({ status: 200, corpo: { image_base64: 'AQID' } });
    interceptarFetch(() => new Response('', { status: 503 }));
    const falhou = await chamar('product-mockup', { action: 'remove_background', image_base64: 'QUJD' }); // prettier-ignore
    expect(falhou.status).toBe(502);
  });

  it('segmentar devolve a máscara de cada objeto', async () => {
    interceptarFetch(() => json([{ label: 'cup', score: 0.98765, mask: 'iVBOR' }]));
    const { corpo } = await chamar('product-mockup', { action: 'segment', image_base64: 'QUJD' });
    expect(corpo.segments).toEqual([{ label: 'cup', score: 0.988, mask: 'iVBOR' }]);
  });
});

describe('composição do mockup', () => {
  const tela = { w: 1000, h: 1000 };

  it('o produto cabe no cenário sem deformar e a logo fica dentro do produto', () => {
    const { produto, logo } = posicoes(tela, { w: 2000, h: 1000 }, { w: 500, h: 500 }, true);
    expect(produto.w / produto.h).toBeCloseTo(2);
    expect(produto.x).toBeGreaterThanOrEqual(0);
    expect(produto.y + produto.h).toBeCloseTo(900);
    expect(logo!.w).toBeCloseTo(logo!.h);
    expect(logo!.x).toBeGreaterThan(produto.x);
    expect(logo!.y + logo!.h).toBeLessThan(produto.y + produto.h);
  });

  it('sem cenário a imagem final é o próprio recorte', () => {
    expect(posicoes(tela, tela, null, false)).toEqual({ produto: { x: 0, y: 0, ...tela }, logo: null }); // prettier-ignore
  });
});
