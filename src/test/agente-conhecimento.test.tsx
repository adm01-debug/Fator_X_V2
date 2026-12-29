import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const banco = vi.hoisted(() => ({
  bases: vi.fn(),
  agente: vi.fn(),
  atualizar: vi.fn(),
  toastErro: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: { error: banco.toastErro, success: vi.fn() } }));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (tabela: string) =>
      tabela === 'knowledge_bases'
        ? { select: () => ({ order: () => ({ limit: banco.bases }) }) }
        : {
            select: () => ({ eq: () => ({ maybeSingle: banco.agente }) }),
            update: (patch: unknown) => ({
              eq: () => ({ select: () => banco.atualizar(patch) }),
            }),
          },
    rpc: vi.fn(),
  },
}));

import { AgentKnowledgePanel } from '@/components/agent-builder/AgentKnowledgePanel';

function abrir() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AgentKnowledgePanel agentId="ag-1" />
    </QueryClientProvider>,
  );
}

const BASE = { id: 'kb-1', name: 'Vendas', description: null, document_count: 2, chunk_count: 9 };

describe('conhecimento do agente', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    banco.bases.mockResolvedValue({ data: [BASE], error: null });
    banco.agente.mockResolvedValue({
      data: { knowledge_base_ids: [], regras_fixas: ['nunca prometa prazo'] },
      error: null,
    });
  });

  it('salva as bases e as regras escolhidas', async () => {
    banco.atualizar.mockResolvedValue({ data: [{ id: 'ag-1' }], error: null });
    abrir();
    fireEvent.click(await screen.findByRole('checkbox', { name: /usar a base vendas/i }));
    fireEvent.click(screen.getByRole('button', { name: /salvar conhecimento/i }));
    await waitFor(() =>
      expect(banco.atualizar).toHaveBeenCalledWith({
        knowledge_base_ids: ['kb-1'],
        regras_fixas: ['nunca prometa prazo'],
      }),
    );
  });

  it('não anuncia sucesso quando o banco não atualizou nenhuma linha', async () => {
    banco.atualizar.mockResolvedValue({ data: [], error: null });
    abrir();
    await screen.findByText('nunca prometa prazo');
    fireEvent.click(screen.getByRole('button', { name: /salvar conhecimento/i }));
    await waitFor(() =>
      expect(banco.toastErro).toHaveBeenCalledWith(expect.stringMatching(/só o dono do agente/i)),
    );
  });

  it('com a leitura falhando, não deixa salvar por cima', async () => {
    banco.agente.mockResolvedValue({ data: null, error: new Error('coluna inexistente') });
    abrir();
    expect(
      await screen.findByText(/não foi possível carregar o conhecimento/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /salvar conhecimento/i })).toBeDisabled();
  });
});
