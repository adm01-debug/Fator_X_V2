/**
 * Portas de entrada de evento: teste do painel no webhook-receiver (A0315), openclaw-webhook
 * (A0681, A0738, A0770) e o caminho da resposta automática do WhatsApp (A0709, A0752, A0753).
 */
import { Buffer } from 'node:buffer';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregarEdge,
  CHAVE_DE_SERVICO,
  estado,
  gravado,
  interceptarFetch,
  json,
  limparEstado,
  pedido,
  type Handler,
} from './lote2-e2-suporte';

vi.mock('https://deno.land/x/xhr@0.1.0/mod.ts', () => ({}));
vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e2-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e2-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e2-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', async () => (await import('./lote2-e2-suporte')).modBase64); // prettier-ignore
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e2-suporte')).modTelemetria); // prettier-ignore

const WS = '22222222-2222-4222-8222-222222222222';
const OUTRO_WS = '33333333-3333-4333-8333-333333333333';
const SEGREDO = 'segredo-do-endpoint';

const hmac = async (segredo: string, texto: string) => {
  const enc = new TextEncoder();
  const chave = await crypto.subtle.importKey(
    'raw',
    enc.encode(segredo),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const bytes = await crypto.subtle.sign('HMAC', chave, enc.encode(texto));
  return Buffer.from(bytes).toString('hex');
};

beforeEach(() => limparEstado());

describe('webhook-receiver — "Testar agora"', () => {
  let receiver: Handler;
  const corpo = JSON.stringify({ event_type: 'pedido.criado', payload: {} });
  const testar = (autorizacao: string | null) =>
    receiver(pedido(corpo, autorizacao, {}, '?path=pedidos&teste=1'));

  beforeAll(async () => {
    receiver = await carregarEdge('webhook-receiver');
  });

  beforeEach(() => {
    estado.tabelas.webhook_endpoints = [
      {
        id: 'wh1',
        path: 'pedidos',
        status: 'active',
        methods: ['POST'],
        auth_type: 'hmac_sha256',
        secret: SEGREDO,
        workspace_id: WS,
        ip_whitelist: ['203.0.113.9'],
      },
    ];
    const admins = [
      ['admin', WS],
      ['admin-de-fora', OUTRO_WS],
    ];
    // Como no banco: só responde pela própria sessão; com a service_role a resposta é sempre "não".
    estado.rpc.is_workspace_admin = (a, chave) => ({
      data:
        chave === `usuario:${a._user_id}` &&
        admins.some(([u, w]) => u === a._user_id && w === a._workspace_id),
      error: null,
    });
  });

  it.each([
    ['sem JWT', null, 401],
    ['JWT inválido', 'Bearer qualquer-coisa', 401],
    ['membro sem ser admin', 'Bearer usuario:membro', 403],
    ['admin de outro workspace', 'Bearer usuario:admin-de-fora', 403],
  ])('%s é recusado e nada é gravado', async (_caso, autorizacao, status) => {
    expect((await testar(autorizacao)).status).toBe(status);
    expect(gravado('webhook_events')).toHaveLength(0);
  });

  it('admin do workspace do endpoint testa, e o evento fica marcado como teste', async () => {
    let contadas = 0;
    estado.rpc.increment_webhook_counter = () => ({ data: ++contadas, error: null });
    const res = await testar('Bearer usuario:admin');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, test: true });
    expect(gravado('webhook_events')).toEqual([
      expect.objectContaining({ workspace_id: WS, webhook_id: 'wh1', source: 'teste_manual' }),
    ]);
    expect(contadas).toBe(0);
    await testar('Bearer usuario:admin');
    const ids = gravado('webhook_events').map((e) => e.external_event_id);
    expect(new Set(ids).size).toBe(2);
  });

  describe('entrega real', () => {
    const ip = { 'x-forwarded-for': '203.0.113.9' };

    it('assinatura errada continua 401, mesmo com JWT de admin', async () => {
      const res = await receiver(
        pedido(corpo, 'Bearer usuario:admin', { ...ip, 'x-hub-signature-256': 'sha256=errada' }, '?path=pedidos'), // prettier-ignore
      );
      expect(res.status).toBe(401);
      expect(gravado('webhook_events')).toEqual([expect.objectContaining({ status: 'rejected' })]);
    });

    it('assinatura certa entra e não é marcada como teste', async () => {
      const assinatura = `sha256=${await hmac(SEGREDO, corpo)}`;
      const res = await receiver(
        pedido(corpo, null, { ...ip, 'x-hub-signature-256': assinatura }, '?path=pedidos'),
      );
      expect(res.status).toBe(200);
      expect(gravado('webhook_events')[0]).toMatchObject({ status: 'processed', source: null });
    });
  });
});

describe('openclaw-webhook', () => {
  let openclaw: Handler;
  const evento = {
    event_id: 'evt_1',
    type: 'message.inbound',
    workspace_id: WS,
    instance_name: 'loja',
    data: { from: '5511999990000', body: 'oi' },
  };
  const enviar = async (corpo: object, versao = 'v2') => {
    const cru = JSON.stringify(corpo);
    const ts = String(Date.now());
    return openclaw(
      pedido(cru, null, {
        'x-openclaw-timestamp': ts,
        'x-openclaw-signature': await hmac('segredo-openclaw', `${ts}.${cru}`),
        'x-api-version': versao,
      }),
    );
  };

  beforeAll(async () => {
    openclaw = await carregarEdge('openclaw-webhook', {
      OPENCLAW_WEBHOOK_SECRET: 'segredo-openclaw',
    });
  });

  beforeEach(() => {
    estado.segredos.OPENCLAW_WEBHOOK_SECRET = 'segredo-openclaw';
    estado.tabelas.openclaw_whatsapp_instances = [
      { id: 'i1', workspace_id: WS, instance_name: 'loja' },
    ];
  });

  it('grava a mensagem e fecha o evento como processado', async () => {
    expect((await enviar(evento)).status).toBe(200);
    expect(gravado('openclaw_whatsapp_messages')[0]).toMatchObject({
      body: 'oi',
      workspace_id: WS,
    });
    expect(estado.tabelas.webhook_events[0]).toMatchObject({
      workspace_id: WS,
      status: 'processed',
    });
  });

  it('instância desconhecida não responde 200: o evento fica como falha', async () => {
    const res = await enviar({ ...evento, instance_name: 'outra' });
    expect(res.status).toBe(404);
    expect(estado.tabelas.webhook_events[0]).toMatchObject({ status: 'failed' });
  });

  it('falha ao gravar a mensagem não responde 200, e a reentrega processa', async () => {
    estado.erros['openclaw_whatsapp_messages:insert'] = { message: 'banco fora' };
    expect((await enviar(evento)).status).toBe(500);

    estado.erros = { 'webhook_events:insert': { code: '23505', message: 'duplicate key' } };
    expect((await enviar(evento)).status).toBe(200);
    expect(estado.tabelas.openclaw_whatsapp_messages).toHaveLength(1);

    // Terceira entrega do mesmo evento, já processado: duplicata.
    expect(await (await enviar(evento)).json()).toMatchObject({ deduped: true });
    expect(estado.tabelas.openclaw_whatsapp_messages).toHaveLength(1);
  });

  it('v1 sem event_id ganha chave pelo conteúdo; sem workspace é 422', async () => {
    const { event_id: _, ...semId } = evento;
    await enviar(semId, 'v1');
    expect(gravado('webhook_events')[0].external_event_id).toMatch(/^sha256:[0-9a-f]{64}$/);
    const res = await enviar({ type: 'message.inbound', instance_name: 'loja' }, 'v1');
    expect(res.status).toBe(422);
  });
});

describe('resposta automática do WhatsApp', () => {
  const MSG = '44444444-4444-4444-8444-444444444444';
  const AGENTE = '55555555-5555-4555-8555-555555555555';
  /** A CHECK de `openclaw_whatsapp_messages.status` em produção. */
  const STATUS_ACEITOS = ['received', 'sent', 'failed', 'human_takeover'];
  const statusGravados = () =>
    estado.gravacoes
      .filter((g) => g.tabela === 'openclaw_whatsapp_messages' && 'status' in g.valores)
      .map((g) => g.valores.status);

  beforeEach(() => {
    estado.tabelas = {
      openclaw_whatsapp_messages: [
        {
          id: MSG,
          workspace_id: WS,
          instance_id: 'i1',
          remote_phone: '5511999990000',
          direction: 'inbound',
          body: 'tem caneca?',
          created_at: new Date().toISOString(),
          handled_by: null,
        },
      ],
      openclaw_whatsapp_instances: [
        { id: 'i1', workspace_id: WS, instance_name: 'loja', agent_id: AGENTE, auto_reply: true },
      ],
    };
  });

  it('whatsapp-router responde sem WHATSAPP_ROUTER_TOKEN e grava só status que o banco aceita', async () => {
    const router = await carregarEdge('whatsapp-router');
    const chamadas = interceptarFetch((_url, init) =>
      json(
        String(init.body).includes('"chat"')
          ? { data: { reply: 'Temos sim!' } }
          : { data: { message_id: 'wa-1' } },
      ),
    );
    const res = await router(pedido({ message_id: MSG }, null));
    expect(res.status).toBe(200);
    expect(chamadas.map((c) => c.corpo.action)).toEqual(['chat', 'whatsapp.send']);
    for (const c of chamadas)
      expect(c.init.headers).toMatchObject({ 'x-workspace-id': WS, Authorization: `Bearer ${CHAVE_DE_SERVICO}` }); // prettier-ignore
    expect(gravado('openclaw_whatsapp_messages')[0]).toMatchObject({
      body: 'Temos sim!',
      status: 'sent',
      external_message_id: 'wa-1',
    });
    for (const s of statusGravados()) expect(STATUS_ACEITOS).toContain(s);

    // O mesmo gatilho de novo não responde duas vezes.
    expect(await (await router(pedido({ message_id: MSG }, null))).json()).toMatchObject({
      skipped: 'already_handled',
    });
  });

  it('com a secret configurada, token errado continua 401', async () => {
    const router = await carregarEdge('whatsapp-router');
    estado.segredos.WHATSAPP_ROUTER_TOKEN = 'certo';
    const res = await router(pedido({ message_id: MSG }, null, { 'x-router-token': 'errado' }));
    expect(res.status).toBe(401);
  });

  describe('openclaw-proxy chamado por outra edge', () => {
    let proxy: Handler;
    const servico = `Bearer ${CHAVE_DE_SERVICO}`;
    beforeAll(async () => {
      proxy = await carregarEdge('openclaw-proxy');
    });
    beforeEach(() => {
      Object.assign(estado.segredos, {
        OPENCLAW_URL: 'https://openclaw.teste',
        OPENCLAW_API_TOKEN: 'token',
      });
      interceptarFetch(() => json({ reply: 'ok' }));
    });

    it('service_role com o workspace conversa', async () => {
      const res = await proxy(pedido({ action: 'chat', payload: {} }, servico, { 'x-workspace-id': WS })); // prettier-ignore
      expect(res.status).toBe(200);
    });

    it('service_role sem o workspace (corpo repassado pelo cron) é 401', async () => {
      expect((await proxy(pedido({ action: 'chat', payload: {} }, servico))).status).toBe(401);
    });

    it('não apaga agente nem publica skill por essa porta', async () => {
      const res = await proxy(
        pedido({ action: 'agent.delete', payload: { agent_id: AGENTE } }, servico, {
          'x-workspace-id': WS,
        }),
      );
      expect(res.status).toBe(403);
    });
  });

  describe('whatsapp-webhook com Evolution', () => {
    let webhook: Handler;
    const mensagem = (extra: object = {}) => ({
      event: 'messages.upsert',
      instance: 'loja',
      data: {
        key: { id: `m-${Math.random()}`, remoteJid: '5511999990000@s.whatsapp.net', ...extra },
        message: { conversation: 'tem caneca?' },
      },
    });
    beforeAll(async () => {
      webhook = await carregarEdge('whatsapp-webhook');
    });
    beforeEach(() => {
      estado.segredos.WHATSAPP_EVOLUTION_TOKEN = 'token-evo';
      estado.tabelas.agent_routing_config = [
        { workspace_id: WS, source: 'whatsapp', event_type: 'message.text', is_enabled: true, agent_id: AGENTE }, // prettier-ignore
      ];
    });

    it('acha o workspace pela instância e responde; o evento é uma linha só', async () => {
      interceptarFetch(() => json({ data: { reply: 'Temos sim!' } }));
      const res = await webhook(pedido(mensagem(), 'Bearer token-evo'));
      expect(await res.json()).toMatchObject({ ok: true, replied: true });
      expect(estado.tabelas.whatsapp_webhook_events).toEqual([
        expect.objectContaining({ workspace_id: WS, routing_status: 'routed' }),
      ]);
    });

    it('falha na entrega troca o status da mesma linha', async () => {
      interceptarFetch(() => json({}, 500));
      await webhook(pedido(mensagem(), 'Bearer token-evo'));
      expect(estado.tabelas.whatsapp_webhook_events).toEqual([
        expect.objectContaining({ routing_status: 'failed' }),
      ]);
    });

    it('mensagem enviada pela própria instância não aciona o agente', async () => {
      const chamadas = interceptarFetch(() => json({}));
      await webhook(pedido(mensagem({ fromMe: true }), 'Bearer token-evo'));
      expect(chamadas).toHaveLength(0);
    });

    it('nome de instância repetido em dois workspaces não roteia para nenhum', async () => {
      estado.tabelas.openclaw_whatsapp_instances.push({
        id: 'i2',
        workspace_id: OUTRO_WS,
        instance_name: 'loja',
      });
      const chamadas = interceptarFetch(() => json({}));
      await webhook(pedido(mensagem(), 'Bearer token-evo'));
      expect(chamadas).toHaveLength(0);
      expect(estado.tabelas.whatsapp_webhook_events[0]).toMatchObject({ routing_status: 'no_route' }); // prettier-ignore
    });
  });
});
