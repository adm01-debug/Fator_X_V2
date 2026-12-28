/**
 * Lista de blueprints do CreateAgentWizard: a união do banco com o estático, a
 * contagem por categoria e o que chega ao wizard rápido ao aplicar um blueprint.
 *
 * Este arquivo testava réplicas (`norm`, `parseTools`, `mergeTemplates`) de funções que o
 * componente não tem mais: passava com qualquer mudança nele. Agora renderiza o componente.
 */
import { createElement } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({
  linhas: [] as Record<string, unknown>[],
  filtros: [] as unknown[][],
  wizard: [] as Record<string, unknown>[],
  rascunhos: [] as { agent: Record<string, unknown> }[],
}));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (tabela: string) => ({
      select: () => ({
        eq: (...args: unknown[]) => {
          h.filtros.push([tabela, ...args]);
          return Promise.resolve({ data: h.linhas, error: null });
        },
      }),
    }),
  },
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/services/agentDraftVersionsService', () => ({
  saveDraftVersion: (d: { agent: Record<string, unknown> }) => h.rascunhos.push(d),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/agents/wizard/QuickCreateWizard', () => ({
  QuickCreateWizard: ({ initialData }: { initialData: Record<string, unknown> }) => {
    h.wizard.push(initialData);
    return null;
  },
}));

import { CreateAgentWizard } from '@/components/agents/CreateAgentWizard';
import { AGENT_TEMPLATES, enrichTemplate, type AgentTemplateRaw } from '@/data/agentTemplates';

/** Linha como `agent_templates` devolve: prompt, modelo e ferramentas dentro de `config`. */
function linha(id: string, extra: Partial<AgentTemplateRaw> = {}): AgentTemplateRaw {
  return {
    id,
    name: `Blueprint ${id}`,
    description: `Descrição ${id}`,
    icon: '🧪',
    category: 'Gravação',
    tags: ['laser'],
    config: {
      persona: 'analyst',
      model: 'claude-sonnet-4-6',
      temperature: 0.2,
      system_prompt: `Prompt ${id}`,
      tools: ['web_search', 'calculator'],
      guardrails: [],
      memory_types: ['semantic'],
    },
    ...extra,
  };
}

async function abrirBlueprints(linhas: AgentTemplateRaw[]) {
  h.linhas = linhas as unknown as Record<string, unknown>[];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(createElement(QueryClientProvider, { client }, createElement(CreateAgentWizard)));
  await userEvent.click(screen.getByRole('button', { name: /Blueprints/ }));
  if (linhas.length > 0) await screen.findByText(linhas[0].name);
}

beforeEach(() => {
  h.linhas = [];
  h.filtros = [];
  h.wizard = [];
  h.rascunhos = [];
});

describe('enrichTemplate: a linha do banco vira o formato que a tela usa', () => {
  it('tira modelo, prompt, persona, ferramentas e memória de dentro de config', () => {
    expect(enrichTemplate(linha('a'))).toMatchObject({
      emoji: '🧪',
      type: 'analyst',
      model: 'claude-sonnet-4-6',
      prompt: 'Prompt a',
      tools: ['web_search', 'calculator'],
      memory: ['semantic'],
    });
  });

  it('todo blueprint estático já vem enriquecido', () => {
    expect(AGENT_TEMPLATES.length).toBeGreaterThan(0);
    for (const t of AGENT_TEMPLATES) {
      expect(t.prompt, t.id).toBe(t.config.system_prompt);
      expect(Array.isArray(t.tools), t.id).toBe(true);
    }
  });
});

describe('lista de blueprints: banco x estático', () => {
  it('com linhas no banco, a lista é a união: nenhum dos dois catálogos some', async () => {
    await abrirBlueprints([linha('a'), linha('b')]);
    expect(h.filtros).toEqual([['agent_templates', 'is_public', true]]);
    expect(screen.getByText('Blueprint a')).toBeInTheDocument();
    expect(screen.getByText('Blueprint b')).toBeInTheDocument();
    expect(screen.getByText(AGENT_TEMPLATES[0].name)).toBeInTheDocument();
    expect(screen.getByText(`all (${AGENT_TEMPLATES.length + 2})`)).toBeInTheDocument();
  });

  it('mesmo nome nos dois: vale o do banco, uma vez só', async () => {
    await abrirBlueprints([linha('a', { name: AGENT_TEMPLATES[0].name })]);
    expect(await screen.findByText('Descrição a')).toBeInTheDocument();
    expect(screen.getAllByText(AGENT_TEMPLATES[0].name)).toHaveLength(1);
    expect(screen.getByText(`all (${AGENT_TEMPLATES.length})`)).toBeInTheDocument();
  });

  it('squad do banco entra na categoria da galeria, sem criar categoria repetida', async () => {
    await abrirBlueprints([linha('a', { category: 'commercial' })]);
    const antes = AGENT_TEMPLATES.filter((t) => t.category === 'Vendas & Atendimento').length;
    expect(screen.getByText(`Vendas & Atendimento (${antes + 1})`)).toBeInTheDocument();
    expect(screen.queryByText(/commercial/)).not.toBeInTheDocument();
  });

  it('preserva todos os estáticos quando o banco está vazio', async () => {
    await abrirBlueprints([]);
    expect(await screen.findByText(`all (${AGENT_TEMPLATES.length})`)).toBeInTheDocument();
    expect(screen.getByText(AGENT_TEMPLATES[0].name)).toBeInTheDocument();
  });
});

describe('contagem por categoria e busca', () => {
  const linhas = [
    linha('1', { category: 'Gravação' }),
    linha('2', { category: 'Gravação' }),
    linha('3', { category: 'Operações', tags: ['Estoque'] }),
    linha('4', { category: undefined as unknown as string }), // sem categoria
  ];

  it("conta 'all' e cada categoria distinta, sem inventar 'undefined'", async () => {
    await abrirBlueprints(linhas);
    expect(screen.getByText(`all (${AGENT_TEMPLATES.length + 4})`)).toBeInTheDocument();
    expect(screen.getByText('Gravação (2)')).toBeInTheDocument();
    expect(screen.getByText('Operações (1)')).toBeInTheDocument();
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByText('Operações (1)'));
    expect(screen.getByText('Blueprint 3')).toBeInTheDocument();
    expect(screen.queryByText('Blueprint 1')).not.toBeInTheDocument();
  });

  it('a busca ignora caixa e espaço nas pontas, e olha as tags', async () => {
    await abrirBlueprints(linhas);
    await userEvent.type(screen.getByPlaceholderText('Buscar blueprints...'), '  ESTOQUE ');
    expect(screen.getByText('Blueprint 3')).toBeInTheDocument();
    expect(screen.queryByText('Blueprint 1')).not.toBeInTheDocument();
  });
});

describe('aplicar um blueprint do banco', () => {
  async function aplicar(t: AgentTemplateRaw) {
    await abrirBlueprints([t]);
    await userEvent.click(screen.getByText(t.name));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getAllByText('claude-sonnet-4-6').length).toBeGreaterThan(0);
    await userEvent.click(within(dialogo).getByRole('button', { name: /Ativar este Blueprint/ }));
    await waitFor(() => expect(h.wizard.length).toBeGreaterThan(0));
  }

  it('leva nome, modelo permitido e prompt ao wizard, e as ferramentas ao rascunho', async () => {
    await aplicar(linha('a'));
    expect(h.wizard.at(-1)).toMatchObject({
      name: 'Blueprint a',
      emoji: '🧪',
      type: 'analyst',
      model: 'claude-3.5-sonnet',
    });
    expect(h.wizard.at(-1)?.prompt).toContain('## Persona\nPrompt a');
    expect(h.rascunhos[0].agent.tools).toEqual([
      { name: 'web_search', enabled: true },
      { name: 'calculator', enabled: true },
    ]);
  });

  it('config sem lista de ferramentas não quebra a tela', async () => {
    const semTools = linha('b');
    semTools.config = { ...semTools.config, tools: null as unknown as string[] };
    await aplicar(semTools);
    expect(h.rascunhos[0].agent.tools).toEqual([]);
  });
});
