/**
 * Entradas de fora: o webhook aciona o agente ou o workflow do endpoint (P11) e o bot do Slack responde
 * pela porta de serviço do gateway, com o workspace do time (I09).
 */
import { Buffer } from 'node:buffer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregarEdge,
  CHAVE_DE_SERVICO,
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
vi.mock('../../supabase/functions/_shared/slack.ts', () => ({
  verifySlackSignature: async (req: Request) => ({ isValid: true, body: await req.text() }),
  isDuplicateEvent: async () => false,
  slackApiCall: async (metodo: string, corpo: Linha) => {
    enviadas.push({ metodo, ...corpo });
    return { ok: true };
  },
}));

const enviadas: Linha[] = [];
const AGENTE = '55555555-5555-4555-8555-555555555555';
const SERVICO = `Bearer ${CHAVE_DE_SERVICO}`;
let chamadas: ReturnType<typeof interceptarFetch>;

const doGateway = () => chamadas.find((c) => c.url.endsWith('/llm-gateway'));
const autorizacao = (c: (typeof chamadas)[number]) =>
  new Headers(c.init.headers).get('Authorization');

beforeEach(() => {
  limparEstado();
  enviadas.length = 0;
  estado.tabelas = {
    agents: [{ id: AGENTE, name: 'Vendas', workspace_id: WS, config: { system_prompt: 'Venda.' } }],
  };
  chamadas = interceptarFetch(() => json({ content: 'tratado' }));
});

describe('webhook-receiver', () => {
  const endpoint = (resto: Linha) => {
    estado.tabelas.webhook_endpoints = [
      {
        id: 'wh1',
        path: 'pedidos',
        status: 'active',
        methods: ['POST'],
        auth_type: 'bearer',
        secret: 'segredo',
        workspace_id: WS,
        created_by: EU,
        ...resto,
      },
    ];
  };
  const receber = async () => {
    const receiver = await carregarEdge('webhook-receiver');
    const r = await receiver(
      pedido(
        { event_type: 'pedido.criado', payload: { pedido: 'P-1' } },
        'Bearer segredo',
        {},
        '?path=pedidos',
      ),
    );
    return (await r.json()) as Linha;
  };

  it('aciona o agente do endpoint, no workspace dele e em nome de quem o criou', async () => {
    endpoint({ target_type: 'agent', target_id: AGENTE });
    expect(await receber()).toMatchObject({ dispatched: true, status: 'processed' });
    expect(autorizacao(doGateway()!)).toBe(SERVICO);
    expect(doGateway()!.corpo).toMatchObject({ workspace_id: WS, on_behalf_of: EU, agent_id: AGENTE }); // prettier-ignore
    expect(JSON.stringify(doGateway()!.corpo.messages)).toContain('P-1');
    expect(gravado('webhook_events', 'update')).toEqual([
      expect.objectContaining({ status: 'processed', response_body: { answer: 'tratado' } }),
    ]);
  });

  it('agente que não respondeu deixa o evento como falha, com o motivo', async () => {
    endpoint({ target_type: 'agent', target_id: AGENTE });
    chamadas = interceptarFetch(() => json({ error: 'x' }, 402));
    expect(await receber()).toMatchObject({ status: 'failed', error: expect.stringMatching(/orçamento/) }); // prettier-ignore
  });

  it('agente de outro workspace não é acionado', async () => {
    endpoint({ target_type: 'agent', target_id: AGENTE, workspace_id: EU });
    expect(await receber()).toMatchObject({ status: 'failed' });
    expect(chamadas).toHaveLength(0);
  });

  it('workflow vai ao runner com o workspace do endpoint', async () => {
    endpoint({ target_type: 'workflow', target_id: 'wf1' });
    expect(await receber()).toMatchObject({ status: 'processed' });
    expect(chamadas[0].url).toContain('/agent-workflow-runner');
    expect(chamadas[0].corpo).toMatchObject({ workflow_id: 'wf1', workspace_id: WS });
  });

  it('alvo edge_function não recebe corpo de terceiro com a chave de serviço', async () => {
    endpoint({ target_type: 'edge_function', target_id: 'lgpd-manager' });
    expect(await receber()).toMatchObject({ dispatched: false, status: 'received' });
    expect(chamadas).toHaveLength(0);
  });
});

describe('slack-events-webhook', () => {
  const mencionar = async () => {
    const bot = await carregarEdge('slack-events-webhook', { SLACK_SIGNING_SECRET: 's' });
    const event = { type: 'app_mention', channel: 'C1', user: 'U1', text: '<@B0T> oi', ts: '1.1' };
    return (await bot(pedido({ type: 'event_callback', team_id: 'T1', event_id: 'E1', event }))).json(); // prettier-ignore
  };

  beforeEach(() => {
    estado.tabelas.slack_workspace_config = [{ slack_team_id: 'T1', workspace_id: WS }];
    estado.tabelas.slack_bot_bindings = [
      { workspace_id: WS, enabled: true, default_agent_id: AGENTE },
    ];
  });

  it('responde pelo gateway como serviço, com o workspace do time', async () => {
    expect(await mencionar()).toMatchObject({ replied: true });
    expect(autorizacao(doGateway()!)).toBe(SERVICO);
    expect(doGateway()!.corpo).toMatchObject({ workspace_id: WS, agent_id: AGENTE });
    expect(doGateway()!.corpo.model).toBeTruthy();
    expect(enviadas[0]).toMatchObject({ channel: 'C1', text: 'tratado' });
  });

  it('sem agente ligado, ainda responde com o modelo padrão', async () => {
    estado.tabelas.slack_bot_bindings[0].default_agent_id = null;
    expect(await mencionar()).toMatchObject({ replied: true });
    expect(doGateway()!.corpo).toMatchObject({ workspace_id: WS, model: expect.any(String) });
  });
});

describe('openclaw-proxy', () => {
  const enviar = async (chave = 'k1') => {
    const proxy = await carregarEdge('openclaw-proxy', {
      OPENCLAW_URL: 'https://openclaw.exemplo.com',
      OPENCLAW_API_TOKEN: 't',
    });
    const corpo = { action: 'whatsapp.send', payload: { to: '5511', body: 'oi' } };
    const cabecalhos = { 'x-workspace-id': WS, 'Idempotency-Key': chave };
    return proxy(pedido(corpo, SERVICO, cabecalhos));
  };
  const aoProvedor = () => chamadas.filter((c) => c.url.includes('openclaw.exemplo.com')).length;

  it('duas entregas simultâneas do mesmo evento enviam uma mensagem só', async () => {
    let liberar = () => {};
    const espera = new Promise<void>((ok) => (liberar = ok));
    chamadas = interceptarFetch(async () => {
      await espera;
      return json({ message_id: 'm1' });
    });
    const primeira = enviar('simultanea');
    const segunda = await enviar('simultanea');
    expect(segunda.status).toBe(409);
    liberar();
    expect((await primeira).status).toBe(200);
    expect(aoProvedor()).toBe(1);
    // Depois de concluída, a repetição recebe a resposta guardada.
    const repetida = await enviar('simultanea');
    expect(repetida.status).toBe(200);
    expect(await repetida.json()).toMatchObject({ data: { message_id: 'm1' } });
    expect(aoProvedor()).toBe(1);
  });

  it('envio recusado devolve a reserva, e a nova tentativa roda', async () => {
    chamadas = interceptarFetch(() => json({}, 400));
    expect((await enviar('recusado')).status).toBe(400);
    chamadas = interceptarFetch(() => json({ message_id: 'm2' }));
    expect((await enviar('recusado')).status).toBe(200);
    expect(aoProvedor()).toBe(1);
  });

  it('demora do provedor é 504, com o evento de tempo esgotado', async () => {
    chamadas = interceptarFetch(() => {
      throw new DOMException('Signal timed out.', 'TimeoutError');
    });
    expect((await enviar('demorou')).status).toBe(504);
    expect(gravado('openclaw_events')).toContainEqual(
      expect.objectContaining({ kind: 'upstream_timeout' }),
    );
  });
});

describe('whatsapp-outbound', () => {
  it('lê a credencial que o banco devolve em hexadecimal', async () => {
    const hex = (t: string) => `\\x${Buffer.from(t).toString('hex')}`;
    const segredos: Record<string, string> = {
      whatsapp_outbound_active_provider: 'zapi',
      whatsapp_outbound_zapi_instance_id: 'inst',
      whatsapp_outbound_zapi_token: 'tok',
    };
    estado.tabelas.workspace_members = [{ id: 'm1', user_id: EU, workspace_id: WS }];
    estado.tabelas.workspace_secrets = Object.keys(segredos).map((key_name) => ({ key_name, workspace_id: WS })); // prettier-ignore
    estado.rpc.workspace_secret_value = (a) => ({ data: hex(segredos[String(a.p_key_name)]), error: null }); // prettier-ignore
    chamadas = interceptarFetch(() => json({ messageId: 'z1' }));
    const edge = await carregarEdge('whatsapp-outbound');
    const r = await edge(pedido({ to: '+5511999999999', text: 'oi' }, eu));
    expect(await r.json()).toMatchObject({ ok: true, provider: 'zapi', message_id: 'z1' });
    expect(chamadas[0].url).toContain('/instances/inst/token/tok/');
  });
});
