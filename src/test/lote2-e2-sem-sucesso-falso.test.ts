/**
 * Edges que diziam "deu certo" sem ter dado, ou que perdiam o motivo no caminho até a tela:
 * notificação (A0468, A0700–A0702), Hugging Face (A0692, A0729), imagem (A0682, A0730), voz (A0707,
 * A0750), conselho (A0739, A0771), envio de WhatsApp (A0751, A0755), teste rápido (A0741), acesso
 * (A0749, A0778), checks sintéticos (A0747) e rerank (A0773).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregarEdge,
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
const ID = '44444444-4444-4444-8444-444444444444';

// Um usuário por teste: a cota por minuto é por pessoa e o contador vive no módulo.
let eu = 'u0';
let proximo = 0;
const meu = (corpo: unknown, cabecalhos: Record<string, string> = {}) =>
  pedido(corpo, `Bearer usuario:${eu}`, cabecalhos);

beforeEach(() => {
  limparEstado();
  eu = `u${++proximo}`;
  estado.tabelas.workspace_members = [
    { id: 'm1', user_id: eu, email: `${eu}@x.br`, workspace_id: WS, role: 'member' },
    { id: 'm2', user_id: ID, email: 'colega@x.br', workspace_id: WS, role: 'member' },
  ];
});

describe('notification-sender', () => {
  let enviar: Handler;
  beforeAll(async () => {
    enviar = await carregarEdge('notification-sender');
  });

  it.each(['push', 'sms'])(
    '%s não tem provedor: não responde sucesso nem grava envio',
    async (channel) => {
      const res = await enviar(meu({ channel, recipient: '+5511999990000', message: 'oi' }));
      expect(res.status).toBe(422);
      expect(gravado('notifications')).toHaveLength(0);
    },
  );

  it('modelo sem assunto envia; modelo sem texto é recusado antes de enviar', async () => {
    estado.segredos.RESEND_API_KEY = 'r';
    const chamadas = interceptarFetch(() => json({}));
    estado.tabelas.notification_templates = [
      { id: ID, workspace_id: WS, subject_template: null, body_template: 'Olá {{nome}}' },
    ];
    const corpo = { channel: 'email', recipient: 'colega@x.br', template_id: ID, template_vars: { nome: 'Ana' } }; // prettier-ignore
    expect((await enviar(meu(corpo))).status).toBe(200);
    expect(chamadas[0].corpo.text).toBe('Olá Ana');

    estado.tabelas.notification_templates[0].body_template = null;
    expect((await enviar(meu(corpo))).status).toBe(422);
    expect(chamadas).toHaveLength(1);
  });

  it('aviso interno fica no nome de quem recebe, onde o sino procura', async () => {
    await enviar(meu({ channel: 'in_app', recipient: 'colega@x.br', message: 'oi' }));
    expect(gravado('notifications')[0]).toMatchObject({
      recipient_id: ID,
      user_id: ID,
      workspace_id: WS,
    });
  });
});

describe('hf-autotrain', () => {
  let hf: Handler;
  // Treino é só para administrador do workspace.
  beforeEach(() => {
    estado.rpc.is_workspace_admin = () => ({ data: true, error: null });
  });
  const treinar = () => hf(meu({ action: 'start_training', training_config: { repo_name: 'm' } }));
  const hub = (whoami: Response, create: Response) =>
    interceptarFetch((url) => (url.includes('whoami') ? whoami : create));
  beforeAll(async () => {
    hf = await carregarEdge('hf-autotrain');
  });

  it.each([
    ['token recusado', json({ error: 'Invalid token' }, 401), json({})],
    ['criação negada', json({ name: 'promo' }), json({ error: 'forbidden' }, 403)],
  ])('%s vira erro e não grava job', async (_caso, whoami, create) => {
    hub(whoami, create);
    expect((await treinar()).status).toBe(502);
    expect(gravado('agent_traces')).toHaveLength(0);
  });

  it('repositório criado grava o job sem agente como nulo', async () => {
    hub(json({ name: 'promo' }), json({}));
    expect(await (await treinar()).json()).toMatchObject({ status: 'repo_created', job_id: 'promo/m' }); // prettier-ignore
    expect(gravado('agent_traces')[0]).toMatchObject({ agent_id: null, workspace_id: WS });
  });

  it('prepare_dataset devolve o total no nome que a tela lê', async () => {
    estado.tabelas.agent_traces = [
      { agent_id: ID, event: 'llm_call', level: 'info', input: { user_message: 'a' }, output: { content: 'b' } }, // prettier-ignore
    ];
    const res = await hf(meu({ action: 'prepare_dataset', agent_id: ID }));
    expect(await res.json()).toMatchObject({ samples_count: 1, dataset_size: 1 });
  });
});

describe('imagem', () => {
  const foto = new Uint8Array(400_000).fill(7);

  it('product-mockup não devolve a foto original como mockup pronto', async () => {
    const mockup = await carregarEdge('product-mockup');
    const corpo = { action: 'generate_mockup', product_image_base64: btoa('foto') };
    interceptarFetch(() => json({}, 503));
    const falhou = await mockup(meu(corpo));
    expect(falhou.status).toBe(502);
    expect((await falhou.json()).product_clean).toBeUndefined();

    interceptarFetch(() => new Response(foto));
    const pronto = await (await mockup(meu(corpo))).json();
    expect(pronto.product_clean).toHaveLength(Math.ceil(foto.length / 3) * 4);
  });

  it('image-analysis aceita imagem grande por link', async () => {
    const analisar = await carregarEdge('image-analysis');
    const chamadas = interceptarFetch((url) =>
      url.includes('huggingface')
        ? json({ choices: [{ message: { content: 'uma caneca' } }] })
        : new Response(foto),
    );
    const res = await analisar(meu({ action: 'analyze', image_url: 'https://x.br/foto.jpg' }));
    expect(res.status).toBe(200);
    expect(JSON.stringify(chamadas[1].corpo)).toContain('data:image/jpeg;base64,Bwc');
  });
});

describe('voz', () => {
  it('text-to-speech devolve JSON quando pedem base64 e binário no resto', async () => {
    const falar = await carregarEdge('text-to-speech');
    interceptarFetch(() => new Response(new Uint8Array([1, 2, 3])));
    const emJson = await falar(meu({ text: 'oi', return_format: 'base64' }));
    expect(await emJson.json()).toEqual({ audio_base64: 'AQID', mime_type: 'audio/wav' });
    const binario = await falar(meu({ text: 'oi' }));
    expect(binario.headers.get('Content-Type')).toBe('application/octet-stream');
  });

  it('voice-session de colaborador convidado nasce no workspace dele', async () => {
    const sessao = await carregarEdge('voice-session');
    expect((await sessao(meu({ action: 'start' }))).status).toBe(200);
    expect(gravado('voice_sessions')[0]).toMatchObject({ workspace_id: WS, user_id: eu });
  });
});

describe('oracle-council', () => {
  let conselho: Handler;
  const membros = [{ model: 'modelo-a' }, { model: 'modelo-b' }];
  const perguntar = (cabecalhos = {}) =>
    conselho(
      meu({ query: 'vale a pena?', members: membros, enable_peer_review: false }, cabecalhos),
    );
  /** A síntese é a única chamada sem prompt de sistema (síncrono) ou com o do Chairman (stream). */
  const ehSintese = (init: RequestInit) => /Sintetize|Chairman/.test(String(init.body));
  beforeAll(async () => {
    conselho = await carregarEdge('oracle-council');
  });
  beforeEach(() => {
    estado.rpc.check_rate_limit_shared = () => ({ data: { allowed: true }, error: null });
  });

  it('sem quorum não paga a síntese e não devolve 200', async () => {
    const chamadas = interceptarFetch(() => json({ error: 'fora do ar' }, 500));
    expect((await perguntar()).status).toBe(502);
    expect(chamadas.filter((c) => ehSintese(c.init))).toHaveLength(0);
  });

  it('síntese que falha não vira veredito vazio', async () => {
    interceptarFetch((_url, init) =>
      ehSintese(init) ? json({ error: 'sem saldo' }, 402) : json({ content: 'opinião' }),
    );
    expect((await perguntar()).status).toBe(502);
    const eventos = await (await perguntar({ accept: 'text/event-stream' })).text();
    expect(eventos).toContain('"type":"error"');
    expect(eventos).not.toContain('"type":"final"');
  });
});

describe('o motivo da recusa chega à tela', () => {
  it('whatsapp-outbound devolve provedor e motivo, e recusa mensagem vazia', async () => {
    const enviar = await carregarEdge('whatsapp-outbound');
    const segredos: Record<string, string> = {
      whatsapp_outbound_active_provider: 'zapi',
      whatsapp_outbound_zapi_instance_id: 'i',
      whatsapp_outbound_zapi_token: 't',
    };
    estado.rpc.workspace_secret_value = (a) => ({
      data: segredos[String(a.p_key_name)],
      error: null,
    });
    estado.tabelas.workspace_secrets = Object.keys(segredos).map((key_name) => ({ workspace_id: WS, key_name })); // prettier-ignore
    const chamadas = interceptarFetch(() => json({ error: 'número inválido' }, 400));
    const res = await enviar(meu({ to: '+5511999999999', text: 'oi' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      ok: false,
      provider: 'zapi',
      error: 'número inválido',
    });

    expect((await enviar(meu({ to: '+5511999999999' }))).status).toBe(422);
    expect(chamadas).toHaveLength(1);
  });

  it.each([
    [429, /Limite de requisições/],
    [402, /Orçamento do workspace/],
    [403, /injeção/],
  ])('quick-agent-test: gateway %i chega como texto legível', async (status, motivo) => {
    const testar = await carregarEdge('quick-agent-test');
    interceptarFetch(() => json({ error: 'injeção de prompt' }, status));
    const res = await testar(meu({ system_prompt: 'Você é um assistente.', user_message: 'oi' }));
    expect(res.status).toBe(200);
    expect((await res.json()).error).toMatch(motivo);
  });

  it('validate-access devolve o veredito do bloqueio', async () => {
    const validar = await carregarEdge('validate-access');
    estado.tabelas.ip_whitelist = [{ workspace_id: WS, is_active: true, ip_address: '10.0.0.1' }];
    const res = await validar(meu({ workspace_id: WS }, { 'x-forwarded-for': '8.8.8.8' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ allowed: false, reason: 'ip_not_whitelisted' });
    expect(gravado('access_blocked_log')).toHaveLength(1);
  });
});

describe('synthetic-runner', () => {
  it('check de outro workspace é 404 e nenhum check alheio roda', async () => {
    const rodar = await carregarEdge('synthetic-runner');
    const check = { id: ID, workspace_id: OUTRO_WS, enabled: true, interval_minutes: 5, consecutive_failures: 0 }; // prettier-ignore
    estado.tabelas.synthetic_checks = [check];
    expect((await rodar(meu({ check_id: ID }))).status).toBe(404);
    // Sem check_id, a varredura do usuário também não sai do workspace dele.
    expect(await (await rodar(meu({}))).json()).toMatchObject({ ran: 0 });
    expect(gravado('synthetic_results')).toHaveLength(0);
    expect(gravado('synthetic_checks', 'update')).toHaveLength(0);
  });
});

describe('rag-rerank', () => {
  it('resposta vazia da Cohere cai na ordem original, não em lista vazia', async () => {
    const reordenar = await carregarEdge('rag-rerank');
    estado.segredos.HF_API_TOKEN = '';
    estado.rpc.workspace_secret_value = () => ({ data: 'chave-cohere', error: null });
    interceptarFetch(() => json({ results: [] }));
    const res = await reordenar(meu({ query: 'q', chunks: [{ content: 'a' }, { content: 'b' }] }));
    expect(await res.json()).toMatchObject({
      method: 'original_order',
      reranked: [{ chunk: { content: 'a' } }, { chunk: { content: 'b' } }],
    });
  });
});
