/**
 * smolagent-runtime: sandbox do agente aplicado (§2.E-4), ferramentas que os modelos de agente já
 * declaravam (BI, Strategist, SecOps, Observability), 16 eventos AG-UI, bloco a2ui e custo honesto.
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
  type Linha,
} from './lote2-e2-suporte';
import { AGUI_EVENT_TYPES } from '../lib/ag-ui/protocol';
import { parseWidgets } from '../lib/a2ui';

vi.mock('https://deno.land/x/xhr@0.1.0/mod.ts', () => ({}));
vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e2-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e2-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e2-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', async () => (await import('./lote2-e2-suporte')).modBase64); // prettier-ignore
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({ timingSafeEqual: () => true })); // prettier-ignore
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e2-suporte')).modTelemetria); // prettier-ignore

const WS = '22222222-2222-4222-8222-222222222222';
const AGENTE = '44444444-4444-4444-8444-444444444444';
const FIM = 'Thought: pronto\nFinal Answer: feito';
const usar = (ferramenta: string, entrada: object = {}) =>
  `Thought: preciso\nAction: ${ferramenta}\nAction Input: ${JSON.stringify(entrada)}`;

let eu = 'v0';
let proximo = 0;
let rodar: Handler;
const meu = (corpo: Linha) =>
  pedido({ action: 'run', task: 'some 2 e 2', ...corpo }, `Bearer usuario:${eu}`);

/** O gateway fala uma vez por passo; o resto das URLs vai para `outras`. */
const conversa = (
  textos: string[],
  outras: (url: string, corpo: Linha) => Response = () => new Response(''),
  custo: number | null = 0.5,
) => {
  let i = 0;
  return interceptarFetch((url, init) => {
    if (!url.includes('llm-gateway')) return outras(url, JSON.parse(String(init.body ?? '{}')));
    const eventos = [
      { token: textos[Math.min(i++, textos.length - 1)] },
      { done: true, tokens: { total: 10 }, cost_usd: custo },
    ];
    return new Response(eventos.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''));
  });
};
const passo = async (
  ferramenta: string,
  entrada: object = {},
  outras?: Parameters<typeof conversa>[1],
) => {
  conversa([usar(ferramenta, entrada), FIM], outras);
  const corpo = await (await rodar(meu({}))).json();
  return corpo.steps[0] as { tool_success: boolean; observation: string };
};
const lido = (p: { observation: string }) => JSON.parse(p.observation);

beforeAll(async () => {
  rodar = await carregarEdge('smolagent-runtime');
});

beforeEach(() => {
  limparEstado();
  eu = `v${++proximo}`;
  estado.tabelas.workspace_members = [{ id: 'm1', user_id: eu, workspace_id: WS }];
  estado.tabelas.agents = [{ id: AGENTE, name: 'Vendedor', workspace_id: WS, config: {} }];
});

describe('sandbox do agente', () => {
  const comSandbox = (config: object) => {
    estado.tabelas.agent_sandbox_configs = [{ agent_id: AGENTE, config }];
  };
  const pesquisar = async () => {
    const chamadas = conversa([usar('web_search', { query: 'x' }), FIM]);
    const corpo = await (await rodar(meu({ agent_id: AGENTE }))).json();
    return { corpo, saiu: chamadas.some((c) => c.url.includes('duckduckgo')) };
  };

  it('sem configuração salva nada muda', async () => {
    expect((await pesquisar()).saiu).toBe(true);
  });

  it('rede fechada tira as ferramentas que saem para a internet', async () => {
    comSandbox({ networkEnabled: false });
    const { corpo, saiu } = await pesquisar();
    expect(saiu).toBe(false);
    expect(corpo.tools_blocked).toContainEqual({ name: 'web_search', reason: 'sandbox' });
  });

  it('lista de domínios vale para a URL que o modelo escolheu', async () => {
    comSandbox({ networkEnabled: true, allowedDomains: ['promo.com.br'] });
    const olhar = async (image_url: string) => {
      const chamadas = conversa([usar('analyze_image', { image_url }), FIM], () => json({ ok: 1 }));
      await rodar(meu({ agent_id: AGENTE }));
      return chamadas.some((c) => c.url.includes('image-analysis'));
    };
    expect(await olhar('https://cdn.promo.com.br/a.png')).toBe(true);
    expect(await olhar('https://promo.com.br.golpe.com/a.png')).toBe(false);
  });

  it('o tempo limite corta a ferramenta lenta', async () => {
    const { aplicarSandbox } = await carregar('smolagent-runtime/agente.ts');
    const lenta = { name: 'translate', execute: () => new Promise<string>(() => {}) };
    const { permitidas } = aplicarSandbox([lenta], { rede: true, dominios: [], tempoMs: 20 });
    await expect(permitidas[0].execute({}, {})).rejects.toThrow('tempo limite');
  });

  it('configuração ilegível impede a execução', async () => {
    estado.erros['agent_sandbox_configs:select'] = { message: 'permission denied' };
    conversa([FIM]);
    const res = await rodar(meu({ agent_id: AGENTE }));
    delete estado.erros['agent_sandbox_configs:select'];
    expect(res.status).toBe(500);
  });
});

describe('ferramentas dos modelos de agente', () => {
  const agora = new Date().toISOString();

  it('todas as declaradas nos modelos existem', async () => {
    interceptarFetch(() => json({}));
    const { tools } = await (await rodar(meu({ action: 'list_tools' }))).json();
    const nomes = tools.map((t: { name: string }) => t.name);
    for (const nome of [
      'datahub_query',
      'sql_generation',
      'charting',
      'oracle_council',
      'web_search',
      'audit_log',
      'security_scan',
      'lgpd_check',
      'metrics',
      'cost_tracker',
      'nexus_tracer',
    ])
      // prettier-ignore
      expect(nomes).toContain(nome);
  });

  it('leem só o workspace da execução', async () => {
    estado.tabelas.usage_records = [
      { workspace_id: WS, created_at: agora, tokens: 10, cost_usd: 0.2, metadata: { model: 'm' } },
      {
        workspace_id: WS,
        created_at: agora,
        tokens: 5,
        cost_usd: 0,
        metadata: { model: 'n', sem_preco: true },
      },
      { workspace_id: 'outro', created_at: agora, tokens: 99, cost_usd: 9 },
    ];
    expect(lido(await passo('cost_tracker'))).toMatchObject({
      calls: 2,
      tokens: 15,
      cost_usd: 0.2,
      calls_without_known_price: 1,
    });
  });

  it('erro do banco é falha da ferramenta, não "nada encontrado"', async () => {
    estado.erros['vulnerability_findings:select'] = { message: 'permission denied' };
    const p = await passo('security_scan');
    delete estado.erros['vulnerability_findings:select'];
    expect(p.tool_success).toBe(false);
  });

  it('LGPD conta o que venceu sem mandar o pedido do titular para o modelo', async () => {
    estado.tabelas.data_subject_requests = [
      { id: 'd1', workspace_id: WS, request_type: 'delete', deadline_at: '2020-01-01', description: 'CPF 123' }, // prettier-ignore
      { id: 'd2', workspace_id: WS, request_type: 'access', deadline_at: '2999-01-01' },
    ];
    const p = await passo('lgpd_check');
    expect(lido(p)).toMatchObject({ requests_open: 2, requests_overdue: 1 });
    expect(p.observation).not.toContain('CPF 123');
  });

  it('o conselho sem consenso medido volta nulo, não um número', async () => {
    const p = await passo('oracle_council', { question: 'vale a pena?' }, () =>
      json({ final_response: 'depende', consensus_degree: null }),
    );
    expect(lido(p)).toEqual({ answer: 'depende', consensus_degree: null });
  });

  it('o gráfico sai no bloco que a tela desenha, com lista de objetos na entrada', async () => {
    const series = [{ label: 'Jan {1}', value: 10 }, { label: 'Fev', value: 12 }]; // prettier-ignore
    const p = await passo('charting', { title: 'Pedidos', series, unit: 'un' });
    expect(parseWidgets(p.observation).widgets).toEqual([
      { type: 'chart', title: 'Pedidos', data: { series, unit: 'un' } },
    ]);
  });
});

describe('protocolo', () => {
  it('a execução com stream emite os 16 tipos do AG-UI e fica gravada', async () => {
    const eventos = async (textos: string[], corpo: Linha = {}) => {
      conversa(textos);
      const res = await rodar(meu({ stream: true, ...corpo }));
      return (await res.text())
        .split('\n\n')
        .filter((l) => l.startsWith('data: {'))
        .map((l) => JSON.parse(l.slice(6)) as { type: string; runId: string; timestamp: number });
    };
    const vistos = [
      ...(await eventos([usar('web_search', { query: 'x' }), FIM])),
      ...(await eventos([FIM], { task: undefined })),
    ];
    expect(new Set(vistos.map((e) => e.type))).toEqual(new Set(Object.values(AGUI_EVENT_TYPES)));
    expect(vistos.every((e) => e.runId && e.timestamp > 0)).toBe(true);
    expect(gravado('agent_traces').map((t) => t.event)).toContain('smolagent_run');
  });

  it('ensina o formato a2ui ao modelo', async () => {
    const chamadas = conversa([FIM]);
    await rodar(meu({}));
    const sistema = (chamadas[0].corpo.messages as Array<{ content: string }>)[0].content;
    const exemplo = /```a2ui[\s\S]*?```/.exec(sistema)![0];
    expect(parseWidgets(exemplo).widgets.map((w) => w.type)).toEqual(['table', 'chart', 'list', 'alert']); // prettier-ignore
  });

  it('custo desconhecido em um passo não vira total', async () => {
    conversa([FIM], undefined, null);
    const corpo = await (await rodar(meu({}))).json();
    expect(corpo).toMatchObject({ total_tokens: 10, total_cost_usd: null });
  });
});
