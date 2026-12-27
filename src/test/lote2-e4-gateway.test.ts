/**
 * llm-gateway: chamada entre servidores (E04-GW-4), chave própria do cliente (E04-GW-17, RBAC-11),
 * conversa inteira redigida (GW-20), skills no prompt, canary e A/B aplicados, resposta conferida pela
 * política, ferramentas e trace com o desfecho certo (GW-13, GW-14).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregar,
  carregarEdge,
  CHAVE_DE_SERVICO,
  estado,
  gravado,
  interceptarFetch,
  json,
  limparEstado,
  pedido,
  type Handler,
  type Linha,
} from './lote2-e2-suporte';
import { faixaDoUsuario, separarVersoes as separarDaTela } from '../lib/canary/criterios';

vi.mock('https://deno.land/x/xhr@0.1.0/mod.ts', () => ({}));
vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e2-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e2-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e2-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e2-suporte')).modTelemetria); // prettier-ignore

const WS = '22222222-2222-4222-8222-222222222222';
const OUTRO_WS = '99999999-9999-4999-8999-999999999999';
const AGENTE = '11111111-1111-4111-8111-111111111111';
const PESSOA = '44444444-4444-4444-8444-444444444444';
const SESSAO = '33333333-3333-4333-8333-333333333333';
const SERVICO = `Bearer ${CHAVE_DE_SERVICO}`;

const corpo = (extra: object = {}) => ({
  model: 'gpt-4o',
  messages: [{ role: 'user', content: 'oi' }],
  ...extra,
});
const respostaDoModelo = (content = 'certo', extra: object = {}) =>
  json({
    choices: [{ message: { content, ...extra }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 1000, completion_tokens: 1000 },
  });

let gateway: Handler;
let usuario = 0;
/** Pessoa nova a cada teste: a cota local é por usuário e vale para o arquivo inteiro. */
const novoMembro = (ws = WS) => {
  const id = `u${++usuario}`;
  estado.tabelas.workspace_members = [{ id: `m-${id}`, user_id: id, workspace_id: ws }];
  return `Bearer usuario:${id}`;
};

beforeAll(async () => {
  gateway = await carregarEdge('llm-gateway');
});

beforeEach(() => {
  limparEstado();
  estado.segredos.HF_API_TOKEN = '';
  estado.tabelas.workspaces = [{ id: WS, owner_id: 'dono' }];
  estado.tabelas.workspace_members = [{ id: 'm-p', user_id: PESSOA, workspace_id: WS }];
});

describe('chamada de serviço', () => {
  const chamar = (extra: object, chave = SERVICO, cabecalhos: Record<string, string> = {}) =>
    gateway(pedido(corpo(extra), chave, cabecalhos));

  it.each([
    ['sem workspace_id', {}, {}, 400],
    ['com origem de navegador', { workspace_id: WS }, { Origin: 'https://fatorx.app' }, 403],
    ['com workspace que não existe', { workspace_id: OUTRO_WS }, {}, 403],
    ['em nome de quem não é do workspace', { workspace_id: WS, on_behalf_of: AGENTE }, {}, 403],
    ['com agente de outro workspace', { workspace_id: WS, agent_id: AGENTE }, {}, 403],
  ])('%s é recusada antes de gastar', async (_caso, extra, cabecalhos, status) => {
    estado.tabelas.agents = [{ id: AGENTE, workspace_id: OUTRO_WS }];
    const chamadas = interceptarFetch(() => respostaDoModelo());
    const res = await chamar(extra, SERVICO, cabecalhos as Record<string, string>);
    expect(res.status).toBe(status);
    expect(chamadas).toHaveLength(0);
  });

  it('chave parecida não vale como serviço', async () => {
    interceptarFetch(() => respostaDoModelo());
    const res = await chamar({ workspace_id: WS }, `${SERVICO}x`);
    expect(res.status).toBe(401);
  });

  it('usuário comum não pode gastar em nome de outro', async () => {
    const eu = novoMembro();
    interceptarFetch(() => respostaDoModelo());
    expect((await chamar({ workspace_id: WS, on_behalf_of: PESSOA }, eu)).status).toBe(403);
  });

  it('uso e trace ficam no workspace dito, sem usuário', async () => {
    interceptarFetch(() => respostaDoModelo());
    const res = await chamar({ workspace_id: WS, session_id: SESSAO });
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(gravado('usage_records')).toHaveLength(1));
    await vi.waitFor(() => expect(gravado('agent_usage')).toHaveLength(1));
    const dono = { workspace_id: WS, user_id: null };
    expect(gravado('usage_records')[0]).toMatchObject(dono);
    expect(gravado('agent_usage')[0]).toMatchObject(dono);
    expect(gravado('agent_traces')[0]).toMatchObject(dono);
    expect(gravado('sessions')[0]).toMatchObject(dono);
  });

  it('trace e consumo são gravados pelo servidor mesmo quando quem chama é uma pessoa', async () => {
    interceptarFetch(() => respostaDoModelo());
    await gateway(pedido(corpo(), novoMembro()));
    await vi.waitFor(() => expect(gravado('usage_records')).toHaveLength(1));
    const chaves = estado.gravacoes
      .filter((g) => ['agent_traces', 'usage_records'].includes(g.tabela))
      .map((g) => g.chave);
    expect(new Set(chaves)).toEqual(new Set([CHAVE_DE_SERVICO]));
  });

  it('agente de outro workspace não recebe o registro', async () => {
    // A RLS real esconderia a linha; aqui o que se prova é a conferência antes de gravar.
    estado.tabelas.agents = [{ id: AGENTE, workspace_id: OUTRO_WS, config: {} }];
    interceptarFetch((url) =>
      url.includes('guardrails-engine') ? json({ used_defaults: true }) : respostaDoModelo(),
    );
    await gateway(pedido(corpo({ agent_id: AGENTE }), novoMembro()));
    await vi.waitFor(() => expect(gravado('usage_records')).toHaveLength(1));
    expect(gravado('usage_records')[0]).toMatchObject({ agent_id: null, workspace_id: WS });
    expect(gravado('agent_traces')[0]).toMatchObject({ agent_id: null });
  });

  it('on_behalf_of de membro sai no nome dele', async () => {
    interceptarFetch(() => respostaDoModelo());
    expect((await chamar({ workspace_id: WS, on_behalf_of: PESSOA })).status).toBe(200);
    await vi.waitFor(() => expect(gravado('usage_records')).toHaveLength(1));
    expect(gravado('usage_records')[0]).toMatchObject({ workspace_id: WS, user_id: PESSOA });
  });

  it('o orçamento e a cota são os do workspace', async () => {
    const consultados: Linha[] = [];
    estado.rpc.check_budget = (a) => {
      consultados.push(a);
      return { data: { configured: true, allowed: false, reason: 'monthly' }, error: null };
    };
    const cotas: Linha[] = [];
    estado.rpc.check_rate_limit_shared = (a) => {
      cotas.push(a);
      return { data: { allowed: true }, error: null };
    };
    interceptarFetch(() => respostaDoModelo());
    expect((await chamar({ workspace_id: WS })).status).toBe(402);
    expect(consultados).toEqual([{ p_workspace_id: WS }]);
    expect(cotas[0]).toMatchObject({ p_identifier: `workspace:${WS}` });
  });

  it('cota do workspace estourada recusa', async () => {
    estado.rpc.check_rate_limit_shared = () => ({ data: { allowed: false }, error: null });
    interceptarFetch(() => respostaDoModelo());
    expect((await chamar({ workspace_id: WS })).status).toBe(429);
  });

  it('o ajudante manda a chave, o workspace e nenhuma origem', async () => {
    const chamadas = interceptarFetch(() => json({}));
    const { chamarGatewayComoServico } = await carregar('_shared/gatewayServico.ts');
    await chamarGatewayComoServico({
      workspaceId: WS,
      caller: 'slack-events-webhook',
      corpo: { ...corpo(), workspace_id: OUTRO_WS },
    });
    const cabecalhos = new Headers(chamadas[0].init.headers);
    expect(cabecalhos.get('authorization')).toBe(SERVICO);
    expect(cabecalhos.has('origin')).toBe(false);
    expect(chamadas[0].corpo).toMatchObject({ workspace_id: WS });
    expect(chamadas[0].corpo).not.toHaveProperty('on_behalf_of');
  });
});

describe('workspace do corpo', () => {
  it('de que a pessoa não participa é recusado, sem cair no dela', async () => {
    const eu = novoMembro();
    const chamadas = interceptarFetch(() => respostaDoModelo());
    expect((await gateway(pedido(corpo({ workspace_id: OUTRO_WS }), eu))).status).toBe(403);
    expect(chamadas).toHaveLength(0);
  });

  it('o dono sem linha em workspace_members também participa', async () => {
    estado.tabelas.workspace_members = [];
    estado.tabelas.workspaces = [{ id: WS, owner_id: 'dono-sem-linha' }];
    interceptarFetch(() => respostaDoModelo());
    const res = await gateway(pedido(corpo({ workspace_id: WS }), 'Bearer usuario:dono-sem-linha'));
    expect(res.status).toBe(200);
  });
});

describe('chave própria do cliente', () => {
  const emHexa = (texto: string) => `\\x${Buffer.from(texto).toString('hex')}`;

  it('membro usa a chave do workspace, lida com a service_role e convertida do hexadecimal', async () => {
    const leitores: string[] = [];
    estado.rpc.workspace_secret_value = (a, chave) => {
      leitores.push(chave);
      return { data: a.p_key_name === 'openai_api_key' ? emHexa('sk-cliente') : null, error: null };
    };
    const chamadas = interceptarFetch(() => respostaDoModelo());
    const res = await gateway(pedido(corpo(), novoMembro()));
    expect(await res.json()).toMatchObject({ provider: 'openai', model_replaced: false });
    expect(chamadas[0].url).toContain('api.openai.com');
    expect(new Headers(chamadas[0].init.headers).get('authorization')).toBe('Bearer sk-cliente');
    expect(new Set(leitores)).toEqual(new Set([CHAVE_DE_SERVICO]));
  });

  it('chave que já vem em texto continua valendo, e valor que não é texto não é usado', async () => {
    const { segredoEmTexto } = await carregar('_shared/workspaceSecrets.ts');
    expect(segredoEmTexto('sk-puro')).toBe('sk-puro');
    expect(segredoEmTexto(emHexa('sk-ção'))).toBe('sk-ção');
    expect(segredoEmTexto('\\xff00c3')).toBeNull();
  });

  it('sem chave própria responde o DeepSeek e a resposta diz que trocou', async () => {
    interceptarFetch(() => respostaDoModelo());
    const res = await gateway(pedido(corpo({ model: 'claude-opus-4-6' }), novoMembro()));
    expect(await res.json()).toMatchObject({
      model: 'deepseek-flash',
      requested_model: 'claude-opus-4-6',
      model_replaced: true,
    });
  });
});

describe('orçamento que não pôde ser conferido', () => {
  it('não libera a chamada', async () => {
    estado.rpc.check_budget = () => ({ data: null, error: { message: 'timeout' } });
    const chamadas = interceptarFetch(() => respostaDoModelo());
    expect((await gateway(pedido(corpo(), novoMembro()))).status).toBe(503);
    expect(chamadas).toHaveLength(0);
  });
});

describe('preço', () => {
  it('modelo sem preço grava o consumo marcado, sem nulo que apague o orçamento', async () => {
    estado.rpc.workspace_secret_value = (a) => ({
      data: a.p_key_name === 'openai_api_key' ? 'sk' : null,
      error: null,
    });
    interceptarFetch(() => respostaDoModelo());
    const res = await gateway(pedido(corpo({ model: 'gpt-inexistente' }), novoMembro()));
    expect((await res.json()).cost_usd).toBeNull();
    await vi.waitFor(() => expect(gravado('usage_records')).toHaveLength(1));
    expect(gravado('usage_records')[0]).toMatchObject({
      cost_usd: 0,
      metadata: { sem_preco: true, model: 'gpt-inexistente' },
    });
  });

  it('o cadastrado e em vigor no workspace vence a tabela do código', async () => {
    const ws = '55555555-5555-4555-8555-555555555555';
    const linha = { workspace_id: ws, model_pattern: 'deepseek-flash', output_cost_per_1k: 0 };
    estado.tabelas.model_pricing = [
      { ...linha, input_cost_per_1k: 2, effective_from: '2026-01-01T00:00:00Z' },
      { ...linha, input_cost_per_1k: 9, effective_from: '2999-01-01T00:00:00Z' },
    ];
    interceptarFetch(() => respostaDoModelo());
    const res = await gateway(pedido(corpo(), novoMembro(ws)));
    expect((await res.json()).cost_usd).toBe(2);
  });

  it.each([
    ['huggingface/Qwen/Qwen3-30B-A3B', 0.62],
    ['claude-sonnet-4-20250514', 18],
    ['anthropic/claude-haiku-4.5', 6],
    ['gpt-4o', 12.5],
  ])('%s tem custo conhecido', async (modelo, esperado) => {
    const { aiCostUsd } = await carregar('_shared/ai-provider.ts');
    expect(aiCostUsd(modelo, 1_000_000, 1_000_000)).toBeCloseTo(esperado);
  });
});

describe('dado pessoal no histórico', () => {
  it('é redigido em toda a conversa, menos na instrução do sistema', async () => {
    const chamadas = interceptarFetch(() => respostaDoModelo());
    await gateway(
      pedido(
        corpo({
          messages: [
            { role: 'system', content: 'Fale com vendas@promo.com.br' },
            { role: 'user', content: 'meu email é ana@x.com.br' },
            { role: 'assistant', content: 'anotei ana@x.com.br' },
            { role: 'user', content: 'obrigada' },
          ],
        }),
        novoMembro(),
      ),
    );
    expect(chamadas[0].corpo.messages).toEqual([
      { role: 'system', content: 'Fale com vendas@promo.com.br' },
      { role: 'user', content: 'meu email é [EMAIL]' },
      { role: 'assistant', content: 'anotei [EMAIL]' },
      { role: 'user', content: 'obrigada' },
    ]);
  });
});

describe('contexto do agente', () => {
  const comAgente = (config: object = {}) => {
    estado.tabelas.agents = [{ id: AGENTE, workspace_id: WS, version: 4, model: 'gpt-4o', config }];
  };
  const conversa = (sistema: string) =>
    corpo({
      agent_id: AGENTE,
      messages: [
        { role: 'system', content: sistema },
        { role: 'user', content: 'preciso de um orçamento' },
      ],
    });
  const sistemaEnviado = (chamadas: ReturnType<typeof interceptarFetch>) => {
    const enviada = chamadas.find((c) => c.url.includes('deepseek'))!.corpo;
    return (enviada.messages as Array<{ content: string }>)[0].content;
  };
  const engine =
    (saida: object = {}) =>
    (url: string, init: RequestInit) => {
      if (!url.includes('guardrails-engine')) return respostaDoModelo('segredo sk-123');
      const { action } = JSON.parse(String(init.body));
      return json(action === 'check_output' ? saida : { action: 'allow', used_defaults: true });
    };

  it('skills instaladas e aprendidas entram uma vez só', async () => {
    comAgente();
    estado.tabelas.agent_installed_skills = [{ agent_id: AGENTE, skill_id: 's1' }];
    estado.tabelas.skill_registry = [{ id: 's1', name: 'Orçar brinde', description: 'monta' }];
    estado.rpc.read_skillbook = () => ({
      data: [{ skill_name: 'Confirmar prazo', pattern: 'sempre', confidence: 0.9 }],
      error: null,
    });
    const chamadas = interceptarFetch(engine());
    await gateway(pedido(conversa('Você é a Ana.'), novoMembro()));
    const sistema = sistemaEnviado(chamadas);
    expect(sistema).toMatch(/^Você é a Ana\./);
    expect(sistema).toContain('Orçar brinde');
    expect(sistema).toContain('Confirmar prazo');

    const denovo = interceptarFetch(engine());
    await gateway(pedido(conversa(sistema), novoMembro()));
    expect(sistemaEnviado(denovo)).toBe(sistema);
  });

  describe('canary', () => {
    const versao = (n: number, prompt: string, extra: object = {}) => ({
      agent_id: AGENTE,
      version: n,
      environment: null,
      promoted_at: null,
      created_at: `2026-12-0${n}`,
      config: { system_prompt: prompt },
      ...extra,
    });
    const preparar = (traffic: number) => {
      comAgente({ system_prompt: 'Prompt novo.', canary: { traffic } });
      estado.tabelas.agent_versions = [
        versao(4, 'Prompt novo.'),
        versao(3, 'Prompt estável.', { environment: 'production', promoted_at: '2026-12-03' }),
      ];
    };

    it.each([
      [0, 'Prompt estável.\n\nPersona: gentil', 3],
      [100, 'Prompt novo.\n\nPersona: gentil', 4],
    ])('com %i%% o prompt e a versão gravada são os da faixa', async (pct, prompt, n) => {
      preparar(pct);
      const chamadas = interceptarFetch(engine());
      await gateway(pedido(conversa('Prompt novo.\n\nPersona: gentil'), novoMembro()));
      expect(sistemaEnviado(chamadas)).toBe(prompt);
      await vi.waitFor(() => expect(gravado('agent_traces')).toHaveLength(1));
      expect(gravado('agent_traces')[0].metadata).toMatchObject({ version: n });
    });

    it('versão já escolhida por quem chama vale e não é sorteada de novo', async () => {
      preparar(0);
      const chamadas = interceptarFetch(engine());
      const corpoComVersao = { ...conversa('Prompt novo.'), agent_version: 4 };
      await gateway(pedido(corpoComVersao, novoMembro()));
      expect(sistemaEnviado(chamadas)).toBe('Prompt novo.');
      await vi.waitFor(() => expect(gravado('agent_traces')).toHaveLength(1));
      expect(gravado('agent_traces')[0].metadata).toMatchObject({ version: 4 });
    });

    it('prompt que não é o do agente não é trocado', async () => {
      preparar(0);
      const chamadas = interceptarFetch(engine());
      await gateway(pedido(conversa('Outro prompt.'), novoMembro()));
      expect(sistemaEnviado(chamadas)).toBe('Outro prompt.');
    });

    it('sorteia igual à tela de canary', async () => {
      const { caiNoCanary, separarVersoes } = await carregar('llm-gateway/variantes.ts');
      for (let i = 0; i < 200; i++) {
        const pct = i % 101;
        expect(caiNoCanary(`pessoa-${i}`, pct)).toBe(
          faixaDoUsuario(`pessoa-${i}`, pct) === 'canary',
        );
      }
      const base = { total: 0, erros: 0, p95_ms: null, csat: null };
      const versoes = [1, 2, 3, 4].map((n) => ({
        version: n,
        environment: n === 2 ? 'production' : null,
        promoted_at: n === 2 ? '2026-12-02' : null,
        created_at: `2026-12-0${n}`,
        ...base,
      }));
      const daEdge = separarVersoes(versoes);
      const daTela = separarDaTela(versoes);
      expect(daEdge.estavel.version).toBe(daTela.estavel?.version);
      expect(daEdge.canary.version).toBe(daTela.canary?.version);
    });
  });

  it('experimento A/B aplica o prompt sorteado e grava a execução medida', async () => {
    comAgente({ system_prompt: 'Prompt novo.' });
    estado.tabelas.prompt_experiments = [
      { id: 'exp', agent_id: AGENTE, workspace_id: WS, status: 'running', variant_a_version_id: 'pa', variant_b_version_id: 'pb' }, // prettier-ignore
    ];
    estado.tabelas.prompt_versions = [{ id: 'pb', agent_id: AGENTE, content: 'Prompt B: R$ $1' }];
    estado.rpc.assign_variant = () => ({ data: 'b', error: null });
    const chamadas = interceptarFetch(engine());
    await gateway(pedido({ ...conversa('Prompt novo.'), session_id: SESSAO }, novoMembro()));
    expect(sistemaEnviado(chamadas)).toBe('Prompt B: R$ $1');
    await vi.waitFor(() => expect(gravado('prompt_experiment_runs')).toHaveLength(1));
    expect(gravado('prompt_experiment_runs')[0]).toMatchObject({
      experiment_id: 'exp',
      variant: 'b',
      prompt_version_id: 'pb',
      session_key: SESSAO,
      success: true,
      origin: 'measured',
      tokens_input: 1000,
    });
  });

  it('política fora do ar não inventa bloqueio', async () => {
    comAgente();
    interceptarFetch((url) =>
      url.includes('guardrails-engine') ? json({}, 503) : respostaDoModelo(),
    );
    expect((await gateway(pedido(conversa('Você é a Ana.'), novoMembro()))).status).toBe(200);
  });

  describe('política de saída', () => {
    const bloqueia = { action: 'block', results: [{ rail: 'secret_leakage', action: 'block', score: 1 }] }; // prettier-ignore
    const comPolitica = (url: string, init: RequestInit) => {
      if (!url.includes('guardrails-engine')) {
        const { stream } = JSON.parse(String(init.body));
        return stream
          ? new Response('data: {"choices":[{"delta":{"content":"segredo sk-123"}}]}\n\n')
          : respostaDoModelo('segredo sk-123');
      }
      const { action } = JSON.parse(String(init.body));
      return json(action === 'check_output' ? bloqueia : { action: 'allow', used_defaults: false });
    };

    it('bloqueia a resposta, mas registra o que foi gasto', async () => {
      comAgente();
      interceptarFetch(comPolitica);
      const res = await gateway(pedido(conversa('Você é a Ana.'), novoMembro()));
      expect(res.status).toBe(403);
      expect(JSON.stringify(await res.json())).not.toContain('sk-123');
      await vi.waitFor(() => expect(gravado('usage_records')).toHaveLength(1));
      expect(gravado('agent_traces')[0]).toMatchObject({ event: 'guardrail_block' });
    });

    it('no stream o texto bloqueado nunca chega à tela', async () => {
      comAgente();
      interceptarFetch(comPolitica);
      const res = await gateway(
        pedido({ ...conversa('Você é a Ana.'), stream: true }, novoMembro()),
      );
      const tudo = await res.text();
      expect(tudo).not.toContain('sk-123');
      expect(tudo).toContain('bloqueada');
    });
  });
});

describe('ferramentas (contrato v2)', () => {
  const pedidoV2 = (extra: object = {}) => {
    const eu = novoMembro();
    estado.tabelas.agents = [{ id: AGENTE, workspace_id: WS, version: 1, config: {} }];
    return pedido(
      corpo({
        workspace_id: WS,
        agent_id: AGENTE,
        tools: [{ name: 'buscar_produto', parameters: { type: 'object' } }],
        tool_choice: 'required',
        ...extra,
      }),
      eu,
      { 'x-api-version': 'v2' },
    );
  };
  const semEngine = (outra: () => Response) => (url: string) =>
    url.includes('guardrails-engine') ? json({ action: 'allow', used_defaults: true }) : outra();
  const chamada = { id: 'c1', type: 'function', function: { name: 'buscar_produto', arguments: '{"q":"caneta"}' } }; // prettier-ignore

  it('vão para o provedor e a escolha do modelo volta em tool_calls', async () => {
    const chamadas = interceptarFetch(
      semEngine(() => respostaDoModelo('', { tool_calls: [chamada] })),
    );
    const res = await gateway(pedidoV2());
    expect((await res.json()).tool_calls).toEqual([chamada]);
    expect(chamadas.find((c) => c.url.includes('deepseek'))!.corpo).toMatchObject({
      tools: [{ type: 'function', function: { name: 'buscar_produto' } }],
      tool_choice: 'required',
    });
  });

  it('no stream os pedaços da chamada voltam juntos no resumo', async () => {
    const pedaco = (tc: object) =>
      `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [tc] } }] })}\n\n`;
    interceptarFetch(
      semEngine(
        () =>
          new Response(
            pedaco({
              index: 0,
              id: 'c1',
              function: { name: 'buscar_produto', arguments: '{"q":' },
            }) +
              pedaco({ index: 0, function: { arguments: '"caneta"}' } }) +
              'data: {"choices":[],"usage":{"prompt_tokens":5,"completion_tokens":2}}\n\n',
          ),
      ),
    );
    const texto = await (await gateway(pedidoV2({ stream: true }))).text();
    const resumo = texto.split('\n\n').find((l) => l.includes('"done":true'))!;
    expect(JSON.parse(resumo.slice(6))).toMatchObject({ tool_calls: [chamada], tokens: { total: 7 } }); // prettier-ignore
  });

  it('Anthropic recebe e devolve no formato dela', async () => {
    const { ferramentasAnthropic, chamadasDaAnthropic } = await carregar('llm-gateway/ferramentas.ts'); // prettier-ignore
    expect(ferramentasAnthropic({ tools: [{ name: 'x' }], tool_choice: 'required' })).toEqual({
      tools: [{ name: 'x', input_schema: { type: 'object', properties: {} } }],
      tool_choice: { type: 'any' },
    });
    expect(
      chamadasDaAnthropic([
        { type: 'text' },
        { type: 'tool_use', id: 'c1', name: 'buscar_produto', input: { q: 'caneta' } },
      ]),
    ).toEqual([chamada]);
  });
});

describe('desfecho da trace', () => {
  const statusDaTrace = async () => {
    await vi.waitFor(() => expect(gravado('traces')).toHaveLength(1));
    return gravado('traces')[0].status;
  };

  it('recusa por orçamento fecha como erro', async () => {
    estado.rpc.check_budget = () => ({
      data: { configured: true, allowed: false },
      error: null,
    });
    await gateway(pedido(corpo(), novoMembro()));
    expect(await statusDaTrace()).toBe('error');
  });

  it('stream que falha fecha como erro, e só no fim dele', async () => {
    interceptarFetch(() => json({ error: 'fora do ar' }, 500));
    const res = await gateway(pedido(corpo({ stream: true }), novoMembro()));
    await res.text();
    expect(await statusDaTrace()).toBe('error');
  });

  it('chamada atendida fecha como ok', async () => {
    interceptarFetch(() => respostaDoModelo());
    await gateway(pedido(corpo(), novoMembro()));
    expect(await statusDaTrace()).toBe('ok');
  });
});
