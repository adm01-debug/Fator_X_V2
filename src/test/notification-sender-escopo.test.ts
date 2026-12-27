import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { z } from 'zod';

/**
 * E05-NS-g + N1: o `notification-sender` enviava para qualquer destino com a
 * credencial da plataforma, usava o modelo de qualquer workspace, respondia 422
 * depois de enviar e gravava a linha sem `user_id`/`workspace_id`.
 */
const h = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
  fetch: vi.fn(),
  autenticado: true,
  linhas: {} as Record<string, Array<Record<string, unknown>>>,
  gravadas: [] as Array<Record<string, unknown>>,
}));

const admin = {
  from: (table: string) => {
    const filtros: Array<(row: Record<string, unknown>) => boolean> = [];
    let inserida: Record<string, unknown> | null = null;
    const achadas = () => (h.linhas[table] ?? []).filter((row) => filtros.every((f) => f(row)));
    const builder = {
      select: () => builder,
      insert: (row: Record<string, unknown>) => {
        inserida = row;
        h.gravadas.push(row);
        return builder;
      },
      eq: (c: string, v: unknown) => (filtros.push((row) => row[c] === v), builder),
      in: (c: string, v: unknown[]) => (filtros.push((row) => v.includes(row[c])), builder),
      is: () => builder,
      limit: () => builder,
      single: async () => ({ data: inserida ? { id: 'n1' } : (achadas()[0] ?? null), error: null }),
      maybeSingle: async () => ({ data: achadas()[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown) => ok({ data: achadas(), error: null }),
    };
    return builder;
  },
};

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (fn: (req: Request) => Promise<Response>) => {
    h.handler = fn;
  },
}));
// Só o código antigo cria client por conta própria; o novo recebe o do helper de auth.
vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', () => ({
  createClient: () => ({
    ...admin,
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
  }),
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, fn: unknown) => fn,
}));
vi.mock('../../supabase/functions/_shared/retry.ts', () => ({
  withRetry: (fn: () => unknown) => fn(),
  fetchWithTimeout: h.fetch,
}));
// A entrega assinada tem teste próprio (`lote2-e5-notificacoes.test.ts`).
vi.mock('../../supabase/functions/_shared/webhookSender.ts', () => ({
  segredoDoWebhook: async () => 'segredo',
  deliverWebhook: async ({ url }: { url: string }) => {
    const resp = await h.fetch(url);
    return { success: resp.ok };
  },
}));
vi.mock('../../supabase/functions/_shared/mod.ts', () => ({
  z,
  handleCorsPreflight: () => new Response(null),
  getCorsHeaders: () => ({}),
  getRateLimitIdentifier: () => 'teste',
  checkRateLimit: () => ({ allowed: true }),
  createRateLimitResponse: () => new Response(null, { status: 429 }),
  RATE_LIMITS: { standard: {} },
  // A edge valida pelo contrato v1; aqui ele roda de verdade, sem o envelope 422.
  parseBody: async (req: Request, contratos: { v1: z.ZodType }) => ({
    data: contratos.v1.parse(await req.json()),
    error: null,
  }),
  authenticateRequest: async () =>
    h.autenticado
      ? {
          user: { id: 'u1', email: 'eu@a.com' },
          supabaseAdmin: admin,
          workspaceId: 'ws-a',
          error: null,
        }
      : { error: new Response(null, { status: 401 }) },
}));

const enviar = (body: Record<string, unknown>, token = 'jwt-do-usuario') =>
  h.handler!(
    new Request('http://edge', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ message: 'oi', ...body }),
    }),
  );

const MODELO_A = '11111111-1111-4111-8111-111111111111';
const MODELO_B = '22222222-2222-4222-8222-222222222222';

beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: () => 'segredo' } });
  // Caminho em variável: o tsc do app não deve seguir o código Deno da edge.
  const edge = '../../supabase/functions/notification-sender/index.ts';
  await import(/* @vite-ignore */ edge);
});

beforeEach(() => {
  h.autenticado = true;
  h.fetch.mockReset().mockImplementation(async () => new Response('{"ok":true}'));
  h.gravadas.length = 0;
  const modelo = { subject_template: 's', body_template: 'corpo {{nome}}' };
  h.linhas = {
    notification_templates: [
      { id: MODELO_A, workspace_id: 'ws-a', ...modelo },
      { id: MODELO_B, workspace_id: 'ws-b', ...modelo },
    ],
    workspace_members: [{ workspace_id: 'ws-a', user_id: 'u2', email: 'colega@a.com' }],
    crm_contacts: [
      { workspace_id: 'ws-a', email: 'cliente@x.com', phone: '5511999990000' },
      { workspace_id: 'ws-b', email: 'alheio@b.com', phone: '5511888880000' },
    ],
    slack_channel_routes: [{ workspace_id: 'ws-a', channel_id: 'C-A' }],
  };
});

describe('notification-sender — escopo do envio', () => {
  it.each([
    ['email', 'alheio@b.com'],
    ['email', 'qualquer@fora.com'],
    ['whatsapp', '5511888880000'],
    ['slack', 'C-OUTRO'],
    ['in_app', 'alheio@b.com'],
  ])('não envia %s para destino de fora do workspace (%s)', async (channel, recipient) => {
    expect((await enviar({ channel, recipient })).status).toBe(403);
    expect(h.fetch).not.toHaveBeenCalled();
    expect(h.gravadas).toHaveLength(0);
  });

  it.each([
    ['email', 'colega@a.com'],
    ['email', 'Cliente@X.com'],
    ['email', 'eu@a.com'],
    ['whatsapp', '5511999990000'],
    ['slack', 'C-A'],
  ])('envia %s para destino do workspace (%s) e grava com dono', async (channel, recipient) => {
    expect((await enviar({ channel, recipient })).status).toBe(200);
    expect(h.fetch).toHaveBeenCalledTimes(1);
    expect(h.gravadas[0]).toMatchObject({ user_id: 'u1', workspace_id: 'ws-a' });
  });

  it('não usa modelo de outro workspace', async () => {
    const res = await enviar({
      channel: 'email',
      recipient: 'colega@a.com',
      template_id: MODELO_B,
    });
    expect(res.status).toBe(404);
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it('usa o modelo do próprio workspace', async () => {
    await enviar({ channel: 'email', recipient: 'colega@a.com', template_id: MODELO_A });
    expect(h.gravadas[0]).toMatchObject({ body: 'corpo ' });
  });

  it('recusa o teto de tentativas antes de enviar', async () => {
    const res = await enviar({
      channel: 'email',
      recipient: 'colega@a.com',
      max_retries: 1,
      retry_count: 2,
    });
    expect(res.status).toBe(422);
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it('não aceita a service_role como atalho sem workspace', async () => {
    h.autenticado = false;
    const res = await enviar({ channel: 'email', recipient: 'qualquer@fora.com' }, 'segredo');
    expect(res.status).toBe(401);
    expect(h.fetch).not.toHaveBeenCalled();
  });
});
