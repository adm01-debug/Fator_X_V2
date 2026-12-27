/**
 * Portas de atendimento: agent-invoke divide o canário (B3b/D03) e usa a memória do agente (P45, N8);
 * a2a-server atende sistema com chave de API, guarda a tarefa e usa o cartão salvo (A1-011, L8-04,
 * N07, A2A-09, A2A-10); agent-conversational-builder registra o consumo (ACB-05).
 */
import { faixaDoUsuario as faixaDaTela } from '@/lib/canary/criterios';
import { faixaDoUsuario } from '../../supabase/functions/agent-invoke/canario.ts';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregarEdge,
  estado,
  gravado,
  interceptarFetch,
  limparEstado,
  pedido,
  type Handler,
} from './lote2-e1-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e1-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e1-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e1-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', async () => (await import('./lote2-e2-suporte')).modBase64); // prettier-ignore
vi.mock('https://deno.land/x/xhr@0.1.0/mod.ts', () => ({}));
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e1-suporte')).modTelemetria); // prettier-ignore

const WS = '22222222-2222-4222-8222-222222222222';
const OUTRO_WS = '33333333-3333-4333-8333-333333333333';
const ID = '11111111-1111-4111-8111-111111111111';
const AGENTE = '44444444-4444-4444-8444-444444444444';

/** Cada pedido usa uma pessoa nova: a cota por minuto não é o assunto daqui. */
let seq = 0;
const membro = (workspace = WS) => {
  const id = `u-e3-${seq++}`;
  (estado.tabelas.workspace_members ??= []).push({ id, user_id: id, workspace_id: workspace });
  return `Bearer usuario:${id}`;
};
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });

const edges = {} as Record<'invoke' | 'a2a' | 'builder', Handler>;

beforeAll(async () => {
  edges.invoke = await carregarEdge('agent-invoke');
  edges.a2a = await carregarEdge('a2a-server');
  edges.builder = await carregarEdge('agent-conversational-builder');
});

beforeEach(limparEstado);

describe('agent-invoke — canário', () => {
  it('a edge e a tela dão a mesma faixa para o mesmo usuário', () => {
    for (const pct of [0, 1, 25, 50, 99, 100]) {
      for (let i = 0; i < 200; i++) expect(faixaDoUsuario(`u${i}`, pct)).toBe(faixaDaTela(`u${i}`, pct));
      expect(faixaDoUsuario(null, pct)).toBe(faixaDaTela(null, pct));
    }
  });

  it('com 50% de tráfego, cada pessoa recebe o prompt da versão da faixa dela', async () => {
    estado.tabelas.agents = [
      { id: AGENTE, name: 'Vendas', status: 'production', workspace_id: WS, config: { system_prompt: 'atual', canary: { traffic: 50 } } }, // prettier-ignore
    ];
    estado.tabelas.agent_versions = [
      { agent_id: AGENTE, version: 1, environment: 'production', promoted_at: '2026-12-01', system_prompt: 'prompt estável' },
      { agent_id: AGENTE, version: 2, environment: null, promoted_at: null, system_prompt: 'prompt canário' },
    ]; // prettier-ignore
    const chamadas = interceptarFetch(() => json({ content: 'ok' }));
    const vistos = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const quem = membro();
      const id = quem.replace('Bearer usuario:', '');
      await edges.invoke(
        pedido({ agente: AGENTE, colaborador: `${id}@x.br`, sistema_origem: 'zapp-web', mensagem: 'oi' }, quem),
      );
      const prompt = JSON.parse(String(chamadas.at(-1)?.init.body)).messages[0].content as string;
      const canario = faixaDaTela(id, 50) === 'canary';
      expect(prompt).toContain(canario ? 'prompt canário' : 'prompt estável');
      expect(gravado('agent_traces', 'insert').at(-1)?.metadata).toMatchObject({ version: canario ? 2 : 1 });
      vistos.add(prompt);
    }
    expect(vistos.size).toBe(2);
  });
});

describe('agent-invoke — memória', () => {
  const atender = async (memory_types: string[], quem = membro()) => {
    const id = quem.replace('Bearer usuario:', '');
    estado.tabelas.agents = [
      { id: AGENTE, name: 'Vendas', status: 'production', workspace_id: WS, config: { memory_types } },
    ];
    const chamadas = interceptarFetch(() => json({ content: 'Prazo de 10 dias.' }));
    await edges.invoke(
      pedido({ agente: AGENTE, colaborador: `${id}@x.br`, sistema_origem: 'zapp-web', mensagem: 'qual o prazo da caneca?' }, quem), // prettier-ignore
    );
    return JSON.parse(String(chamadas[0].init.body)).messages[0].content as string;
  };

  it('lembra o que é do agente e o que é da pessoa, nunca a conversa de outra', async () => {
    const quem = membro();
    const eu = quem.replace('Bearer usuario:', '');
    const base = { workspace_id: WS, agent_id: AGENTE };
    estado.tabelas.agent_memories = [
      { ...base, memory_type: 'semantic', content: 'Caneca é o carro-chefe.', user_id: 'outra' },
      { ...base, memory_type: 'episodic', content: 'Eu pedi caneca azul.', user_id: eu },
      { ...base, memory_type: 'episodic', content: 'Outra pessoa negociou caneca com desconto.', user_id: 'outra' },
      { ...base, memory_type: 'episodic', content: 'Caneca antiga.', user_id: eu, expires_at: '2020-01-01' },
      { ...base, workspace_id: OUTRO_WS, memory_type: 'semantic', content: 'Caneca de outro cliente.' },
    ]; // prettier-ignore
    const prompt = await atender(['semantic', 'episodic'], quem);
    expect(prompt).toContain('carro-chefe');
    expect(prompt).toContain('caneca azul');
    for (const alheio of ['desconto', 'antiga', 'outro cliente']) expect(prompt).not.toContain(alheio);
  });

  it('guarda a conversa em nome da pessoa quando o agente tem memória episódica', async () => {
    const quem = membro();
    await atender(['episodic'], quem);
    expect(gravado('agent_memories', 'insert')[0]).toMatchObject({
      agent_id: AGENTE,
      workspace_id: WS,
      user_id: quem.replace('Bearer usuario:', ''),
      memory_type: 'episodic',
      content: expect.stringContaining('Prazo de 10 dias.'),
    });
  });

  it('agente sem memória ligada não lê nem grava', async () => {
    await atender([]);
    expect(gravado('agent_memories', 'insert')).toEqual([]);
  });
});

describe('a2a-server', () => {
  const CHAVE = { 'x-api-key': 'chave-do-parceiro' };
  const pedir = (metodo: string, caminho: string, cabecalhos: Record<string, string>, corpo?: unknown) =>
    edges.a2a(
      new Request(`https://edge.local/a2a-server${caminho}`, {
        method: metodo,
        headers: { 'Content-Type': 'application/json', ...cabecalhos },
        ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      }),
    );
  const tarefa = (skill_id?: string) => ({
    message: { parts: [{ type: 'text', text: 'oi' }] },
    ...(skill_id ? { skill_id } : {}),
  });
  const prenderChave = async (agent_id: string | null) => {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('chave-do-parceiro'));
    const key_hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    estado.tabelas.api_keys = [{ key_hash, is_active: true, workspace_id: WS, agent_id }];
  };

  beforeEach(async () => {
    await prenderChave(AGENTE);
    estado.tabelas.agents = [
      { id: AGENTE, name: 'Vendas', mission: 'Vende', status: 'production', workspace_id: WS, config: {} },
      { id: ID, name: 'Alheio', status: 'production', workspace_id: OUTRO_WS, config: {} },
    ];
  });

  it('sistema com chave de API é atendido como serviço do workspace da chave, e lê a tarefa depois', async () => {
    const chamadas = interceptarFetch(() => json({ content: 'Temos canecas.' }));
    const criada = await (await pedir('POST', '/tasks/send', CHAVE, tarefa())).json();
    expect(criada.result).toMatchObject({ status: 'completed' });
    expect(JSON.parse(String(chamadas[0].init.body))).toMatchObject({ workspace_id: WS, agent_id: AGENTE });

    const lida = await pedir('GET', `/tasks/${criada.id}`, CHAVE);
    expect(await lida.json()).toEqual({ id: criada.id, result: criada.result });
    // Pessoa do mesmo workspace não vê a tarefa que não mandou.
    expect((await pedir('GET', `/tasks/${criada.id}`, { Authorization: membro() })).status).toBe(404);
  });

  it('chave inválida é 401; chave de um agente não atende outro', async () => {
    const chamadas = interceptarFetch(() => json({ content: 'x' }));
    expect((await pedir('POST', '/tasks/send', { 'x-api-key': 'errada' }, tarefa())).status).toBe(401);
    expect((await pedir('POST', '/tasks/send', CHAVE, tarefa(ID))).status).toBe(403);
    expect(chamadas).toEqual([]);
  });

  it('chave sem agente preso não alcança agente de outro cliente', async () => {
    await prenderChave(null);
    const chamadas = interceptarFetch(() => json({ content: 'x' }));
    const { result } = await (await pedir('POST', '/tasks/send', CHAVE, tarefa(ID))).json();
    expect(result.status).toBe('failed');
    expect(chamadas).toEqual([]);
  });

  it('caminho genérico passa pelo gateway, e recusa de orçamento é tarefa com falha', async () => {
    const chamadas = interceptarFetch(() => json({ error: 'x' }, 402));
    const res = await pedir('POST', '/tasks/send', { Authorization: membro() }, tarefa());
    expect((await res.json()).result.status).toBe('failed');
    expect(chamadas.map((c) => c.url)).toEqual([expect.stringContaining('/llm-gateway')]);
  });

  it('serve o cartão salvo no nome novo do protocolo, sem dado interno nem endereço trocado', async () => {
    estado.tabelas.agents[0].config = {
      agent_card: { name: 'Vendas Promo', description: 'Do cadastro', url: 'https://outro', _nexus: { a: 1 } },
    };
    const cartao = await (
      await pedir('GET', `/.well-known/agent-card.json?agent_id=${AGENTE}`, { Authorization: membro() })
    ).json();
    expect(cartao).toMatchObject({ name: 'Vendas Promo', description: 'Do cadastro' });
    expect(cartao.url).toContain('/functions/v1/a2a-server');
    expect(cartao.skills[0].id).toBe(AGENTE);
    expect(cartao).not.toHaveProperty('_nexus');
  });
});

describe('agent-conversational-builder', () => {
  it('entrega o stream inteiro e registra o consumo do último quadro', async () => {
    const quadros =
      'data: {"choices":[{"delta":{"content":"Oi"}}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":50,"completion_tokens":5}}\n\ndata: [DONE]\n\n';
    const chamadas = interceptarFetch(() => new Response(quadros));
    const res = await edges.builder(pedido({ messages: [{ role: 'user', content: 'oi' }] }, membro()));
    expect(await res.text()).toBe(quadros);
    expect(JSON.parse(String(chamadas[0].init.body)).stream_options).toEqual({ include_usage: true });
    await vi.waitFor(() =>
      expect(gravado('usage_records', 'insert')[0]).toMatchObject({ workspace_id: WS, tokens: 55 }),
    );
  });
});
