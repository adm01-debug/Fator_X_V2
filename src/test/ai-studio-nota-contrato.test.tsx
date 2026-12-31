import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { AiStudio } from '@/components/super-cerebro/notebook/AiStudio';

const h = vi.hoisted(() => ({
  invoke: vi.fn(async (_nome: string, _opts: { body: Record<string, unknown> }) => ({
    data: { response: 'Resumo vindo da edge', citations: [] },
    error: null,
  })),
}));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke: h.invoke } },
}));
vi.mock('@/services/notesService', () => ({
  useNote: () => ({ data: { title: 'Ata', body_md: 'Decidimos trocar o fornecedor de canecas.' } }),
}));
vi.mock('@/components/super-cerebro/CitedMarkdown', () => ({
  CitedMarkdown: ({ text }: { text: string }) => <p>{text}</p>,
}));

describe('AiStudio — contrato com cerebro-query', () => {
  it('manda o texto da nota, sem source_ids, e mostra `response`', async () => {
    render(<AiStudio noteId="nota-1" notebookId="col-1" />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Gerar' })[0]);

    expect(await screen.findByText('Resumo vindo da edge')).toBeInTheDocument();
    const { body } = h.invoke.mock.calls[0][1];
    expect(body.query).toContain('trocar o fornecedor de canecas');
    expect(body).not.toHaveProperty('source_ids');
    expect(body.notebook_id).toBe('col-1');
  });
});
