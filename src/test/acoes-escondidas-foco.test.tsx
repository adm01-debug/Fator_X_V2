import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { WorkflowListTab } from '@/components/workflows/WorkflowListTab';

// E133 — a acao escondida no hover precisa aparecer quando o teclado chega nela
// (`group-focus-within` no container + `focus-visible` no proprio botao).
describe('ações escondidas no hover', () => {
  it('botão de ação da lista de workflows aparece no foco do teclado', async () => {
    render(
      <WorkflowListTab
        workflows={[
          {
            id: 'wf-1',
            name: 'Fluxo de aprovação',
            steps: ['Classificar', 'Aprovar'],
            status: 'active',
            createdAt: '12/03/2026',
          },
        ]}
        executing={null}
        onToggleStatus={vi.fn()}
        onExecute={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    const botao = await screen.findByRole('button', { name: 'Executar' });
    await userEvent.tab();
    botao.focus();
    expect(document.activeElement).toBe(botao);
    expect(botao.className).toContain('focus-visible:opacity-100');
  });
});
