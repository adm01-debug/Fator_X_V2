/**
 * `whatsapp-webhook` é público (`verify_jwt = false`). Sem assinatura válida nada do
 * corpo vai para o banco, e só evento assinado conta para a deduplicação.
 * Roda o handler real; só as dependências do módulo Deno são trocadas.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
  assinaturaValida: false,
  inseridos: [] as Record<string, unknown>[],
  filtros: [] as [string, unknown][],
}));

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (handler: (req: Request) => Promise<Response>) => {
    h.handler = handler;
  },
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, handler: unknown) => handler,
}));
vi.mock('../../supabase/functions/_shared/webhookSignature.ts', () => ({
  verifyHmac: async () => h.assinaturaValida,
}));
vi.mock('../../supabase/functions/_shared/contracts.ts', () => ({ WhatsAppWebhookContracts: {} }));
vi.mock('../../supabase/functions/_shared/mod.ts', () => {
  const json = (_req: Request, corpo: unknown, status = 200) =>
    new Response(JSON.stringify(corpo), { status });
  const consulta = {
    select: () => consulta,
    eq: (coluna: string, valor: unknown) => {
      h.filtros.push([coluna, valor]);
      return consulta;
    },
    limit: () => consulta,
    maybeSingle: async () => ({ data: { id: 'ja-existe' }, error: null }),
    insert: async (linha: Record<string, unknown>) => {
      h.inseridos.push(linha);
      return { error: null };
    },
  };
  return {
    createAdminClient: () => ({ from: () => consulta }),
    parseBody: async (req: Request) => {
      const rawBody = await req.text();
      return { data: JSON.parse(rawBody), rawBody, error: null };
    },
    checkRateLimit: async () => ({ allowed: true }),
    getRateLimitIdentifier: () => 'teste',
    getCorsHeaders: () => ({}),
    jsonResponse: json,
    errorResponse: (req: Request, erro: string, status: number) => json(req, { erro }, status),
    RATE_LIMITS: { light: {} },
  };
});

const CORPO = {
  object: 'whatsapp_business_account',
  entry: [{ changes: [{ value: { messages: [{ id: 'wamid.1', from: '5511', type: 'text' }] } }] }],
};

const enviar = () =>
  h.handler!(
    new Request('https://x.test/whatsapp-webhook', {
      method: 'POST',
      headers: { 'x-hub-signature-256': 'sha256=abc' },
      body: JSON.stringify(CORPO),
    }),
  );

// Caminho em variável: o `tsc` do front não deve seguir o import para dentro do módulo Deno.
const MODULO = '../../supabase/functions/whatsapp-webhook/index';

beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: () => 'valor-de-teste' } });
  await import(/* @vite-ignore */ MODULO);
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  h.inseridos.length = 0;
  h.filtros.length = 0;
});

describe('whatsapp-webhook: assinatura', () => {
  it('recusa com 401 e grava só o registro da recusa', async () => {
    h.assinaturaValida = false;
    const res = await enviar();

    expect(res.status).toBe(401);
    expect(h.inseridos).toHaveLength(1);
    expect(h.inseridos[0]).toMatchObject({
      routing_status: 'invalid_signature',
      signature_valid: false,
      event_type: 'unknown',
      message_id: null,
      from_phone: null,
      to_phone: null,
      body_preview: null,
      raw_payload: {},
    });
  });

  it('deduplica só contra evento com assinatura válida', async () => {
    h.assinaturaValida = true;
    const res = await enviar();

    await expect(res.json()).resolves.toMatchObject({ deduped: true });
    expect(h.filtros).toContainEqual(['message_id', 'wamid.1']);
    expect(h.filtros).toContainEqual(['signature_valid', true]);
  });
});
