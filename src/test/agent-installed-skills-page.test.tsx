import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import AgentInstalledSkillsPage from '@/pages/AgentInstalledSkillsPage';

const getSkillbook = vi.fn();
const reflectAndEvolve = vi.fn();
const pruneWeakSkills = vi.fn();

vi.mock('@/services/agentEvolutionService', () => ({
  getSkillbook: (id: string) => getSkillbook(id),
  reflectAndEvolve: (id: string) => reflectAndEvolve(id),
  pruneWeakSkills: (id: string) => pruneWeakSkills(id),
}));

const toastSuccess = vi.fn();
const toastError = vi.fn();
const toastInfo = vi.fn();
vi.mock('sonner', () => ({
  toast: {
    success: (m: string) => toastSuccess(m),
    error: (m: string) => toastError(m),
    info: (m: string) => toastInfo(m),
  },
}));

const installSkill = vi.fn();
vi.mock('@/services/skillsRegistryService', () => ({
  installSkill: (agentId: string, skillId: string) => installSkill(agentId, skillId),
}));

// Radix Select depende de APIs de ponteiro que o jsdom não implementa.
vi.mock('@/components/ui/select', async () => {
  const React = await import('react');
  type Kid = { children?: React.ReactNode };
  type Item = Kid & { value: string };
  type Sel = Kid & { value?: string; onValueChange?: (v: string) => void };
  const frag = ({ children }: Kid) => React.createElement(React.Fragment, null, children);
  return {
    Select: ({ value, onValueChange, children }: Sel) =>
      React.createElement(
        'select',
        {
          value,
          onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onValueChange?.(e.target.value),
        },
        children,
      ),
    SelectTrigger: frag,
    SelectValue: ({ placeholder }: { placeholder?: string }) =>
      React.createElement('option', { value: '' }, placeholder ?? ''),
    SelectContent: frag,
    SelectItem: ({ value, children }: Item) => React.createElement('option', { value }, children),
  };
});

function chain(result: unknown) {
  const p = Promise.resolve(result);
  const o: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order', 'insert', 'update', 'delete']) o[m] = () => o;
  o.then = p.then.bind(p);
  return o;
}

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (table: string) => {
      if (table === 'agents')
        return chain({
          data: [{ id: 'ag-1', name: 'Agente Um', avatar_emoji: null }],
          error: null,
        });
      if (table === 'skill_registry') return chain({ data: [catalogSkill], error: null });
      return chain({ data: [], error: null });
    },
  },
}));

const catalogSkill = {
  id: 'cat-1',
  name: 'Resumo de reunião',
  slug: 'resumo-reuniao',
  description: 'Resume reuniões',
  version: '1.0.0',
  category: 'produtividade',
  tags: [],
  install_count: 0,
  rating: 0,
  is_verified: false,
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/agents/installed-skills']}>
        <AgentInstalledSkillsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const skill = {
  id: 's1',
  agent_id: 'ag-1',
  skill_name: 'busca_web',
  description: 'Buscar na web',
  pattern: 'use duckduckgo',
  success_count: 8,
  failure_count: 2,
  confidence: 0.8,
  created_at: '',
  updated_at: '',
};

describe('AgentInstalledSkillsPage — skills aprendidas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSkillbook.mockResolvedValue([skill]);
    reflectAndEvolve.mockResolvedValue({
      agent_id: 'ag-1',
      total_skills: 1,
      avg_confidence: 0.8,
      skills_discovered: [{ id: 's2' }],
      improvements_suggested: [],
      failure_patterns: [],
    });
    pruneWeakSkills.mockResolvedValue(2);
  });

  it('mostra o skillbook do agente escolhido, com confiança e taxa de acerto', async () => {
    renderPage();

    fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'ag-1' } });

    expect(await screen.findByText('busca_web')).toBeInTheDocument();
    expect(screen.getByText(/confiança 80%/)).toBeInTheDocument();
    expect(screen.getByText('8/10 acertos')).toBeInTheDocument();
    expect(getSkillbook).toHaveBeenCalledWith('ag-1');
  });

  it("'Aprender agora' dispara a evolução e reporta quantas skills vieram", async () => {
    const user = userEvent.setup();
    renderPage();

    fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'ag-1' } });

    await user.click(await screen.findByRole('button', { name: /Aprender agora/ }));

    await waitFor(() => expect(reflectAndEvolve).toHaveBeenCalledWith('ag-1'));
    expect(toastSuccess).toHaveBeenCalledWith('1 skill(s) nova(s) aprendida(s)');
  });

  it("'Expurgar fracas' remove as skills de baixa confiança e reporta o total", async () => {
    const user = userEvent.setup();
    renderPage();

    fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'ag-1' } });

    await user.click(await screen.findByRole('button', { name: /Expurgar fracas/ }));

    await waitFor(() => expect(pruneWeakSkills).toHaveBeenCalledWith('ag-1'));
    expect(toastSuccess).toHaveBeenCalledWith('2 skill(s) fraca(s) removida(s)');
  });

  it('mostra o erro do skillbook em vez de tela vazia', async () => {
    getSkillbook.mockRejectedValue(new Error('permission denied'));
    renderPage();

    fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'ag-1' } });

    expect(await screen.findByText(/permission denied/)).toBeInTheDocument();
  });
});

describe('AgentInstalledSkillsPage — instalar do catálogo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSkillbook.mockResolvedValue([]);
  });

  async function instalar() {
    const user = userEvent.setup();
    renderPage();
    fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'ag-1' } });
    await user.click(await screen.findByRole('button', { name: 'Instalar skill' }));
    await user.click(await screen.findByRole('button', { name: /^Instalar$/ }));
  }

  it('instala pelo serviço de skills (que carimba a linha)', async () => {
    installSkill.mockResolvedValue(true);
    await instalar();

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Skill instalada'));
    expect(installSkill).toHaveBeenCalledWith('ag-1', 'cat-1');
  });

  it('avisa quando a skill já estava instalada', async () => {
    installSkill.mockResolvedValue(false);
    await instalar();

    await waitFor(() => expect(toastInfo).toHaveBeenCalledWith('Skill já instalada neste agente'));
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it('mostra a recusa do banco', async () => {
    installSkill.mockRejectedValue({ message: 'row-level security' });
    await instalar();

    await waitFor(() => expect(toastError).toHaveBeenCalledWith('row-level security'));
  });
});
