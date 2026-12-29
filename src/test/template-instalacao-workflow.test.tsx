// Os cartoes de template de automacao nao tinham acao: installTemplate
// existia e nunca era chamado, e o catalogo embutido nem tem id no banco.
// O teste garante que o botao materializa a receita e cria o workflow.
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const navigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));

const instalarReceita = vi.fn(async (tpl: { slug: string }, _id?: string) => ({
  instalacao: { id: 'inst-1', template_id: 'tpl-1' },
  workflow_id: 'wf-1',
  slug: tpl.slug,
}));

vi.mock('@/services/automationTemplateService', async () => {
  const real = await vi.importActual<Record<string, unknown>>('@/services/automationTemplateService');
  return {
    ...real,
    listTemplates: vi.fn(async () => []),
    instalarReceita: (tpl: unknown, id?: string) =>
      instalarReceita(tpl as { slug: string }, id),
  };
});

const toastSuccess = vi.fn();
vi.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => toastSuccess(...a), error: vi.fn() } }));

import { AutomationTemplatesPanel } from '@/components/automation/AutomationTemplatesPanel';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('AutomationTemplatesPanel', () => {
  it('instala o template do catalogo embutido e cria o workflow', async () => {
    const user = userEvent.setup();
    render(<AutomationTemplatesPanel />);

    // O unico template que so cita tabela existente neste banco e o de agentes.
    const botoes = await screen.findAllByRole('button', { name: /Usar este template/ });
    const habilitado = botoes.find((b) => !(b as HTMLButtonElement).disabled);
    expect(habilitado).toBeDefined();
    await user.click(habilitado as HTMLElement);

    await waitFor(() => expect(instalarReceita).toHaveBeenCalledTimes(1));
    const [receita, idExistente] = instalarReceita.mock.calls[0];
    expect(receita.slug).toBeTruthy();
    expect(idExistente).toBeUndefined();
    expect(toastSuccess).toHaveBeenCalled();

    const link = await screen.findByRole('button', { name: /Ver no editor/ });
    await user.click(link);
    expect(navigate).toHaveBeenCalledWith('/workflows');
  });

  it('nao marca como instalado quando a instalacao falha', async () => {
    instalarReceita.mockRejectedValueOnce(new Error('FK invalida'));
    const user = userEvent.setup();
    render(<AutomationTemplatesPanel />);

    const botoes = await screen.findAllByRole('button', { name: /Usar este template/ });
    const habilitado = botoes.find((b) => !(b as HTMLButtonElement).disabled);
    await user.click(habilitado as HTMLElement);

    await waitFor(() => expect(instalarReceita).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Ver no editor/ })).not.toBeInTheDocument(),
    );
  });
});
