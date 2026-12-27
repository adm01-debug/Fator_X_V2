/**
 * llm-gateway: stream que sempre termina (A0697), blocos internos fora da tela (A0734), dado pessoal
 * mascarado de verdade (A0733) e telemetria gravada com dono e na trace certa (A0696, A0732, A0735,
 * A0765, A0766).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregar,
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
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({ timingSafeEqual: () => true })); // prettier-ignore
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e2-suporte')).modTelemetria); // prettier-ignore

const WS = '22222222-2222-4222-8222-222222222222';
const SESSAO = '33333333-3333-4333-8333-333333333333';
const corpo = (extra: object = {}) => ({
  model: 'gpt-4o',
  messages: [{ role: 'user', content: 'oi' }],
  workspace_id: WS,
  ...extra,
});

let gateway: Handler;

beforeAll(async () => {
  gateway = await carregarEdge('llm-gateway');
});

beforeEach(() => {
  limparEstado();
  estado.segredos.HF_API_TOKEN = '';
  estado.tabelas.workspace_members = [{ id: 'm1', user_id: 'u1', workspace_id: WS }];
  // Chave própria do workspace: a cadeia fica com OpenAI e, depois, o DeepSeek da plataforma.
  estado.rpc.workspace_secret_value = (a) => ({
    data: a.p_key_name === 'openai_api_key' ? 'chave-openai' : null,
    error: null,
  });
});

/** Corpo SSE que entrega `linhas` e depois cai. */
const streamQueCai = (linhas: string[]) => {
  let i = 0;
  return new Response(
    new ReadableStream({
      pull(c) {
        if (i < linhas.length) c.enqueue(new TextEncoder().encode(linhas[i++]));
        else c.error(new Error('conexão caiu'));
      },
    }),
  );
};
const token = (t: string) =>
  `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`;
const eventos = async (r: Response) =>
  (await r.text())
    .split('\n\n')
    .filter((l) => l.startsWith('data: {'))
    .map((l) => JSON.parse(l.slice(6)));

describe('stream', () => {
  it('queda no meio da resposta fecha o stream com erro e não recomeça em outro provedor', async () => {
    const chamadas = interceptarFetch((url) =>
      url.includes('openai.com') ? streamQueCai([token('Olá, ')]) : new Response(token('de novo')),
    );
    const vistos = await eventos(await gateway(pedido(corpo({ stream: true }))));
    expect(vistos.map((e) => e.token).filter(Boolean)).toEqual(['Olá, ']);
    expect(vistos[vistos.length - 1]).toEqual({ error: 'conexão caiu' });
    expect(chamadas).toHaveLength(1);
  });

  it('queda antes do primeiro texto passa para o próximo provedor', async () => {
    interceptarFetch((url) =>
      url.includes('openai.com') ? streamQueCai([]) : new Response(token('resposta')),
    );
    const vistos = await eventos(await gateway(pedido(corpo({ stream: true }))));
    expect(vistos[0].token).toBe('resposta');
    expect(vistos[vistos.length - 1]).toMatchObject({ done: true, provider: 'deepseek' });
  });

  it('continua depois do bloco interno do modelo', async () => {
    interceptarFetch(
      () => new Response(['Antes ', '<tool_call>', '{}', '</tool_', 'call>', 'depois'].map(token).join('')), // prettier-ignore
    );
    const vistos = await eventos(await gateway(pedido(corpo({ stream: true }))));
    expect(vistos.map((e) => e.token ?? '').join('')).toBe('Antes depois');
  });
});

describe('filtro de blocos', () => {
  it.each([
    [['a<', 'b'], 'a<b'],
    [['<think>x</think>', 'ok'], 'ok'],
    [['ok<thi', 'nk>x</thi', 'nk>!'], 'ok!'],
    [['ok<think>nunca fecha'], 'ok'],
    [['termina com <'], 'termina com <'],
  ])('%j vira %j', async (pedacos, esperado) => {
    const { criarFiltroDeBlocos } = await carregar('llm-gateway/utils.ts');
    const filtro = criarFiltroDeBlocos();
    expect(pedacos.map((p) => filtro.push(p)).join('') + filtro.fim()).toBe(esperado);
  });
});

describe('dado pessoal achado pelo modelo de detecção', () => {
  it('sai mascarado para o provedor e a resposta só diz o tipo', async () => {
    estado.segredos.HF_API_TOKEN = 'chave-hf';
    const chamadas = interceptarFetch((url) => {
      if (url.includes('piiranha'))
        return json([{ entity_group: 'PERSON', score: 0.99, word: 'Maria Silva', start: 7, end: 18 }]); // prettier-ignore
      if (url.includes('huggingface')) return json({}, 503);
      return json({ choices: [{ message: { content: 'certo' } }], usage: {} });
    });
    const res = await gateway(
      pedido(corpo({ messages: [{ role: 'user', content: 'Fale a Maria Silva' }] })),
    );
    const enviado = chamadas.find((c) => c.url.includes('openai.com'))!.corpo;
    expect(enviado.messages).toEqual([{ role: 'user', content: 'Fale a [PERSON]' }]);
    const resposta = await res.json();
    expect(resposta.pii_detected).toEqual(['ML:PERSON']);
  });

  it('trechos sobrepostos ficam cobertos por inteiro', async () => {
    const { mascararPiiML } = await carregar('llm-gateway/utils.ts');
    const { redacted } = mascararPiiML('0123456789', [
      { entity_group: 'A', score: 0.9, start: 2, end: 8 },
      { entity_group: 'B', score: 0.9, start: 3, end: 5 },
    ]);
    expect(redacted).toBe('01[A]89');
  });
});

describe('telemetria', () => {
  const chamar = async (extra: object = {}) => {
    interceptarFetch(() =>
      json({
        choices: [{ message: { content: 'certo' } }],
        usage: { prompt_tokens: 3, completion_tokens: 2 },
      }),
    );
    const res = await gateway(pedido(corpo(extra)));
    await vi.waitFor(() => expect(gravado('usage_records')).toHaveLength(1));
    return res;
  };

  it('sessão, passo da sessão e consumo saem com workspace e usuário', async () => {
    await chamar({ session_id: SESSAO });
    await vi.waitFor(() => expect(gravado('session_traces')).toHaveLength(1));
    const dono = { workspace_id: WS, user_id: 'u1' };
    expect(gravado('sessions')[0]).toMatchObject({ id: SESSAO, ...dono });
    expect(gravado('session_traces')[0]).toMatchObject(dono);
    expect(gravado('usage_records')[0]).toMatchObject(dono);
  });

  it('chamada sem agente grava nulo, não um UUID que a FK recusa', async () => {
    await chamar();
    expect(gravado('agent_traces')[0]).toMatchObject({ agent_id: null, workspace_id: WS });
  });

  it('o aviso de orçamento chega no cabeçalho e no corpo', async () => {
    estado.rpc.check_budget = () => ({
      data: { configured: true, allowed: true, warning: true, monthly_pct: 85 },
      error: null,
    });
    const res = await chamar();
    expect(res.headers.get('X-Budget-Warning')).toBe('85% used');
    expect(res.headers.get('Access-Control-Expose-Headers')).toContain('X-Budget-Warning');
    expect(await res.json()).toMatchObject({ budget_warning_pct: 85 });
  });

  it('o enriquecimento soma ao que a trace já tinha', async () => {
    estado.segredos.HF_API_TOKEN = 'chave-hf';
    interceptarFetch((url) => {
      if (url.includes('xnli')) return json({ labels: ['comercial'], scores: [0.9] });
      if (url.includes('huggingface')) return json({}, 503);
      return json({ choices: [{ message: { content: 'certo' } }], usage: { prompt_tokens: 3 } });
    });
    await gateway(pedido(corpo()));
    await vi.waitFor(() => expect(gravado('agent_traces', 'update')).toHaveLength(1));
    expect(estado.tabelas.agent_traces[0].metadata).toMatchObject({
      prompt_tokens: 3,
      caller: 'external',
      auto_category: 'comercial',
    });
  });
});
