import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const searchAndRerank = vi.fn();

vi.mock('@/services/ragPipelineService', () => ({
  EMBEDDING_DIM: 1536,
  searchAndRerank: (...args: unknown[]) => searchAndRerank(...args),
}));

import { RagDoisEstagiosPanel } from '@/components/knowledge/RagDoisEstagiosPanel';

const PERGUNTA = 'Pergunta para busca em dois estágios';

describe('RagDoisEstagiosPanel', () => {
  beforeEach(() => searchAndRerank.mockReset());

  it('sem base selecionada nao chama a busca vetorial', async () => {
    const user = userEvent.setup();
    render(<RagDoisEstagiosPanel />);
    await user.type(screen.getByLabelText(PERGUNTA), 'prazo');
    await user.click(screen.getByRole('button', { name: /buscar/i }));
    expect(searchAndRerank).not.toHaveBeenCalled();
    expect(await screen.findByTestId('rag-dois-estagios')).toBeInTheDocument();
  });

  it('mostra os trechos do reranker e a contagem de candidatos', async () => {
    const user = userEvent.setup();
    searchAndRerank.mockResolvedValue({
      results: [{ id: 'c1', content: 'Prazo de entrega: 15 dias', relevance_score: 0.912 }],
      total_candidates: 42,
    });
    render(<RagDoisEstagiosPanel knowledgeBaseId="kb-1" />);
    await user.type(screen.getByLabelText(PERGUNTA), 'prazo');
    await user.click(screen.getByRole('button', { name: /buscar/i }));

    await waitFor(() => expect(searchAndRerank).toHaveBeenCalledWith('prazo', 'kb-1', 5));
    expect(await screen.findByText(/Prazo de entrega: 15 dias/)).toBeInTheDocument();
    expect(screen.getByText(/42 candidato\(s\) do vetor/)).toBeInTheDocument();
    expect(screen.getByText(/relevância 0.912/)).toBeInTheDocument();
  });

  it('falha da busca vira aviso visivel, nao lista vazia silenciosa', async () => {
    const user = userEvent.setup();
    searchAndRerank.mockImplementation(() =>
      Promise.reject(new Error('Rerank error: timeout')).catch((e) => Promise.reject(e)),
    );
    render(<RagDoisEstagiosPanel knowledgeBaseId="kb-1" />);
    await user.type(screen.getByLabelText(PERGUNTA), 'x');
    await user.click(screen.getByRole('button', { name: /buscar/i }));

    const aviso = await screen.findByRole('alert');
    expect(aviso).toHaveTextContent(/Rerank error: timeout/);
    expect(searchAndRerank).toHaveBeenCalledTimes(1);
  });
});
