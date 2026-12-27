import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MemoryRouter } from 'react-router-dom';

const invoke = vi.fn();
const tables: Record<string, { data: unknown; error: { message: string } | null }> = {};
const rpc = vi.fn();
const setAttribute = vi.fn();
const warn = vi.fn();

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    rpc: (...a: unknown[]) => rpc(...a),
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'in', 'order', 'limit', 'range', 'ilike', 'upsert']) {
        chain[m] = () => chain;
      }
      chain.maybeSingle = () => Promise.resolve(tables[table]);
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve(tables[table]).then(ok);
      return chain;
    },
  },
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
      getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }),
    },
  },
}));
vi.mock('@/hooks/useCurrentWorkspace', () => ({ resolveWorkspaceIdAtual: async () => 'w1' }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn, info: vi.fn() } }));
vi.mock('@/lib/tracing', () => ({
  startTrace: () => ({
    traceId: 't',
    startSpan: () => ({
      id: 's',
      setAttribute,
      setInput: vi.fn(),
      setOutput: vi.fn(),
      setStatus: vi.fn(),
      snapshot: () => ({ status: 'ok' }),
    }),
    endSpan: vi.fn(),
    end: vi.fn(),
  }),
}));

const { listSkills, getSkill } = await import('@/services/marketplaceService');
const { bulkInstallSkills } = await import('@/services/skillsRegistryService');
const { invokeOracleResearch } = await import('@/services/llmGatewayService');
const { dbRowToAgent } = await import('@/stores/agentBuilderHelpers');
const { LlmPlaygroundTab } = await import('@/components/ai-studio/LlmPlaygroundTab');
const { AtaPanel } = await import('@/components/ai-studio/AtaPanel');

beforeEach(() => {
  invoke.mockReset();
  rpc.mockReset();
  setAttribute.mockReset();
  warn.mockReset();
});

describe('marketplace — falha no meta não vira skill grátis', () => {
  const skill = { id: 's1', name: 'Paga', slug: 'paga' };

  it('lista e detalhe propagam o erro da consulta de preço', async () => {
    tables.skill_marketplace_meta = { data: null, error: { message: 'meta fora do ar' } };

    tables.skill_registry = { data: [skill], error: null };
    await expect(listSkills()).rejects.toMatchObject({ message: 'meta fora do ar' });

    tables.skill_registry = { data: skill, error: null };
    await expect(getSkill('s1')).rejects.toMatchObject({ message: 'meta fora do ar' });
  });
});

describe('instalação de skill — falha no contador fica registrada', () => {
  it('lê o error devolvido pela RPC sem desfazer a instalação', async () => {
    tables.agents = { data: { workspace_id: 'w1' }, error: null };
    tables.agent_installed_skills = { data: [{ skill_id: 's1' }], error: null };
    rpc.mockResolvedValue({ data: null, error: { message: 'sem permissão' } });

    const result = await bulkInstallSkills('a1', ['s1']);

    expect(result.installed).toEqual(['s1']);
    expect(warn).toHaveBeenCalledWith('increment_skill_installs failed', {
      error: 'sem permissão',
    });
  });
});

describe('oracle-research — custo e tokens chegam ao trace', () => {
  it('lê os totais da raiz da resposta', async () => {
    invoke.mockResolvedValue({ data: { total_tokens: 1200, total_cost_usd: 0.03 }, error: null });

    await invokeOracleResearch({ query: 'x' });

    expect(setAttribute).toHaveBeenCalledWith('cost.usd', 0.03);
    expect(setAttribute).toHaveBeenCalledWith('gen_ai.usage.input_tokens', 1200);
  });

  it('a edge devolve o custo que o front lê', () => {
    const edge = readFileSync(
      resolve(process.cwd(), 'supabase/functions/oracle-research/index.ts'),
      'utf8',
    );
    const resposta = edge.slice(edge.search(/return jsonResponse\(req, \{\s+report,/));
    expect(resposta.slice(0, resposta.indexOf('});'))).toContain('total_cost_usd: totalCost');
  });
});

describe('builder — id de API gravado por template vira o id do seletor', () => {
  it('converte na leitura e mantém o padrão sem modelo', () => {
    expect(dbRowToAgent({ model: 'claude-haiku-4-5-20251001' }).model).toBe('claude-haiku-4.5');
    expect(dbRowToAgent({ model: null }).model).toBe('claude-sonnet-4.6');
  });
});

describe('AI Studio — playground e ata', () => {
  it('o playground envia ao llm-gateway e mostra o modelo que respondeu', async () => {
    invoke.mockResolvedValue({
      data: { content: 'resposta do modelo', model: 'deepseek-flash', tokens: { total: 42 } },
      error: null,
    });
    render(
      <MemoryRouter>
        <LlmPlaygroundTab />
      </MemoryRouter>,
    );

    await userEvent.type(screen.getByLabelText('Mensagem'), 'oi');
    await userEvent.click(screen.getByRole('button', { name: /enviar ao modelo/i }));

    expect(await screen.findByText('resposta do modelo')).toBeInTheDocument();
    expect(screen.getByText('deepseek-flash · 42 tokens')).toBeInTheDocument();
    expect(invoke.mock.calls[0][0]).toBe('llm-gateway');
    expect(invoke.mock.calls[0][1].body).toMatchObject({
      model: 'deepseek-flash',
      workspace_id: 'w1',
      messages: [{ role: 'user', content: 'oi' }],
    });
  });

  it('temperatura em branco vai como o padrão, não como zero', async () => {
    invoke.mockResolvedValue({ data: { content: 'ok' }, error: null });
    render(<LlmPlaygroundTab />);

    await userEvent.type(screen.getByLabelText('Mensagem'), 'oi');
    await userEvent.clear(screen.getByLabelText('Temperatura (0 a 2)'));
    await userEvent.click(screen.getByRole('button', { name: /enviar ao modelo/i }));

    expect(await screen.findByText('ok')).toBeInTheDocument();
    expect(invoke.mock.calls[0][1].body).toMatchObject({ temperature: 0.7 });
  });

  it('a ata mostra o motivo que a edge devolveu no corpo do erro', async () => {
    invoke.mockResolvedValue({
      data: null,
      error: Object.assign(new Error('Edge Function returned a non-2xx status code'), {
        context: new Response(JSON.stringify({ error: 'Orçamento do workspace esgotado' })),
      }),
    });
    render(<AtaPanel transcricao="reunião sobre o pedido" />);

    await userEvent.click(screen.getByRole('button', { name: /gerar ata/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Orçamento do workspace esgotado');
  });
});
