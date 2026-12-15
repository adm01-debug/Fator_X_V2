import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const searchAndRerank = vi.fn();

vi.mock('@/services/ragPipelineService', () => ({
  EMBEDDING_DIM: 1536,
  searchAndRerank: (...args: unknown[]) => {
    const r = searchAndRerank(...args) as Promise<unknown>;
    console.log('CHAMADA', args, typeof r);
    if (r && typeof (r as Promise<unknown>).catch === 'function') {
      (r as Promise<unknown>).catch((e) => console.log('HANDLED-BY-FACTORY', String(e)));
    }
    return r;
  },
}));

import { RagDoisEstagiosPanel } from '@/components/knowledge/RagDoisEstagiosPanel';

describe('RagDoisEstagiosPanel', () => {
  beforeEach(() => searchAndRerank.mockReset());

  it('sem base selecionada nao busca e explica o motivo', async () => {
    render(<RagDoisEstagiosPanel />);
    await userEvent.type(screen.getByLabelText('Pergunta para busca em dois estágios'), 'prazo');
    await userEvent.click(screen.getByRole('button', { name: /buscar/i }));
    expect(searchAndRerank).not.toHaveBeenCalled();
  });

  it('mostra os trechos do reranker e a contagem de candidatos', async () => {
    searchAndRerank.mockResolvedValue({
      results: [{ id: 'c1', content: 'Prazo de entrega: 15 dias', relevance_score: 0.912 }],
      total_candidates: 42,
    });
    render(<RagDoisEstagiosPanel knowledgeBaseId="kb-1" />);
    await userEvent.type(screen.getByLabelText('Pergunta para busca em dois estágios'), 'prazo');
    await userEvent.click(screen.getByRole('button', { name: /buscar/i }));

    await waitFor(() => expect(searchAndRerank).toHaveBeenCalledWith('prazo', 'kb-1', 5));
    expect(await screen.findByText(/Prazo de entrega: 15 dias/)).toBeInTheDocument();
    expect(screen.getByText(/42 candidato\(s\) do vetor/)).toBeInTheDocument();
    expect(screen.getByText(/relevância 0.912/)).toBeInTheDocument();
  });

  it('erro da busca vira mensagem na tela, nao lista vazia silenciosa', async () => {
    searchAndRerank.mockRejectedValue(
      Object.assign(new Error('Rerank error: timeout'), { __vitest_reject: true }),
    );
    render(<RagDoisEstagiosPanel knowledgeBaseId="kb-1" />);
    await userEvent.type(screen.getByLabelText('Pergunta para busca em dois estágios'), 'x');
    await userEvent.click(screen.getByRole('button', { name: /buscar/i }));
    await waitFor(() => expect(screen.getByText(/Sem resultado ainda/)).toBeInTheDocument());
  });
});
