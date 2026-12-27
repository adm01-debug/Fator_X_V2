/**
 * smolagent-runtime: usa o agente pedido (E01-N4), respeita a política de ferramentas dele (G1-G3),
 * grava a trace (A0745), manda a latência que a tela lê (A0746), não mistura CORS entre requisições
 * (A0777) e a ferramenta de voz recebe JSON (A0707).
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
  type Linha,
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
const AGENTE = '44444444-4444-4444-8444-444444444444';

let eu = 'u0';
let proximo = 0;
let rodar: Handler;
const meu = (corpo: Linha, cabecalhos: Record<string, string> = {}) =>
  pedido({ action: 'run', task: 'some 2 e 2', ...corpo }, `Bearer usuario:${eu}`, cabecalhos);

/** O gateway responde uma fala por passo, em SSE, com o consumo medido no fim. */
const falas = (...textos: string[]) => {
  let i = 0;
  return () => {
    const eventos = [
      { token: textos[Math.min(i++, textos.length - 1)] },
      { done: true, tokens: { total: 10 }, cost_usd: 0.5 },
    ];
    return new Response(eventos.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''));
  };
};
const FIM = 'Thought: pronto\nFinal Answer: 4';
const usar = (ferramenta: string, entrada: object = {}) =>
  `Thought: preciso\nAction: ${ferramenta}\nAction Input: ${JSON.stringify(entrada)}`;
const politica = (name: string, extra: Linha) => ({ agent_id: AGENTE, config: { name }, ...extra });

beforeAll(async () => {
  rodar = await carregarEdge('smolagent-runtime');
});

beforeEach(() => {
  limparEstado();
  eu = `u${++proximo}`;
  estado.tabelas.workspace_members = [{ id: 'm1', user_id: eu, workspace_id: WS }];
  estado.tabelas.agents = [
    {
      id: AGENTE,
      name: 'Vendedor',
      mission: null,
      model: 'gpt-4o',
      workspace_id: WS,
      config: { system_prompt: 'Você vende canecas.' },
    },
  ];
  estado.tabelas.agent_installed_skills = [{ agent_id: AGENTE, skill_id: 's1' }];
  estado.tabelas.skill_registry = [{ id: 's1', name: 'Negociação', description: 'fecha pedidos' }];
});

describe('agente da execução', () => {
  it('usa instruções, skills e modelo do agente, e cobra o workspace dele', async () => {
    const chamadas = interceptarFetch(falas(FIM));
    const res = await rodar(meu({ agent_id: AGENTE }));
    expect(await res.json()).toMatchObject({ answer: '4', model: 'gpt-4o', trace_saved: true });
    const { messages, model, agent_id, workspace_id } = chamadas[0].corpo;
    const sistema = (messages as Array<{ content: string }>)[0].content;
    expect(sistema).toContain('Você vende canecas.');
    expect(sistema).toContain('Negociação');
    expect(sistema).toContain('Final Answer:');
    expect({ model, agent_id, workspace_id }).toEqual({
      model: 'gpt-4o',
      agent_id: AGENTE,
      workspace_id: WS,
    });
    expect(gravado('agent_traces')[0]).toMatchObject({ agent_id: AGENTE, workspace_id: WS });
  });

  it('agente que o usuário não enxerga é 404, sem gastar IA', async () => {
    estado.tabelas.agents = [];
    const chamadas = interceptarFetch(falas(FIM));
    expect((await rodar(meu({ agent_id: AGENTE }))).status).toBe(404);
    expect(chamadas).toHaveLength(0);
  });

  it('sem agente grava a trace com nulo e devolve a latência no nome que a tela lê', async () => {
    interceptarFetch(falas(FIM));
    const corpo = await (await rodar(meu({}))).json();
    expect(gravado('agent_traces')[0]).toMatchObject({ agent_id: null });
    expect(corpo.total_latency_ms).toBe(corpo.latency_ms);
    expect(corpo).toMatchObject({ total_tokens: 10, total_cost_usd: 0.5 });
  });

  it('falha do gateway no meio do stream não vira resposta final', async () => {
    interceptarFetch(() => new Response('data: {"token":"Thought: vou"}\n\ndata: {"error":"caiu"}\n\n')); // prettier-ignore
    expect((await rodar(meu({}))).status).toBe(500);
  });
});

describe('política de ferramentas', () => {
  it.each([
    ['not_allowed', { is_allowed: false }],
    ['requires_approval', { is_allowed: true, requires_approval: true }],
  ])('%s: não é oferecida nem executada', async (motivo, regra) => {
    estado.tabelas.tool_policies = [politica('Web Search', regra)];
    const ia = falas(usar('web_search', { query: 'x' }), FIM);
    const chamadas = interceptarFetch((url) =>
      url.includes('duckduckgo') ? new Response('') : ia(),
    );
    const corpo = await (await rodar(meu({ agent_id: AGENTE }))).json();
    expect(corpo.tools_blocked).toEqual([{ name: 'web_search', reason: motivo }]);
    expect(chamadas.some((c) => c.url.includes('duckduckgo'))).toBe(false);
    expect(corpo.steps[0]).toMatchObject({ action: 'web_search', tool_success: false });
  });

  it('teto de chamadas por execução vale na execução e recomeça na seguinte', async () => {
    estado.tabelas.tool_policies = [politica('web_search', { max_calls_per_run: 1 })];
    const executar = async () => {
      const ia = falas(usar('web_search', { query: 'x' }), usar('web_search', { query: 'y' }), FIM);
      const chamadas = interceptarFetch((url) =>
        url.includes('duckduckgo') ? new Response('') : ia(),
      );
      await rodar(meu({ agent_id: AGENTE }));
      return chamadas.filter((c) => c.url.includes('duckduckgo')).length;
    };
    expect(await executar()).toBe(1);
    expect(await executar()).toBe(1);
  });

  it('política ilegível impede a execução em vez de liberar tudo', async () => {
    estado.erros['tool_policies:select'] = { message: 'permission denied' };
    const chamadas = interceptarFetch(falas(FIM));
    expect((await rodar(meu({ agent_id: AGENTE }))).status).toBe(500);
    expect(chamadas).toHaveLength(0);
  });
});

describe('resposta', () => {
  it('requisição sem Origin não tira o CORS da que ainda está rodando', async () => {
    const origin = 'https://fator-x-v2.vercel.app';
    let soltar = () => {};
    const espera = new Promise<void>((ok) => (soltar = ok));
    let primeira = true;
    interceptarFetch(async () => {
      if (primeira) {
        primeira = false;
        await espera;
      }
      return falas(FIM)();
    });
    const navegador = rodar(meu({}, { Origin: origin }));
    await vi.waitFor(() => expect(primeira).toBe(false));
    await rodar(meu({}));
    soltar();
    const permitida = (await rodar(meu({ action: 'list_tools' }, { Origin: origin }))).headers;
    expect(permitida.get('Access-Control-Allow-Origin')).toBe(origin);
    expect((await navegador).headers.get('Access-Control-Allow-Origin')).toBe(origin);
  });

  it('a ferramenta de voz lê o áudio em JSON', async () => {
    const ia = falas(usar('text_to_speech', { text: 'oi' }), FIM);
    const chamadas = interceptarFetch((url) =>
      url.includes('text-to-speech') ? json({ audio_base64: 'AQID' }) : ia(),
    );
    const corpo = await (await rodar(meu({}))).json();
    expect(chamadas.find((c) => c.url.includes('text-to-speech'))!.corpo.return_format).toBe('base64');
    expect(corpo.steps[0]).toMatchObject({ tool_success: true });
  });
});
