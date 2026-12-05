import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 130 do `docs/qa/04-PLANO.md` (achado UI-MOCK-01).
 *
 * A aba "Busca" da página de Conhecimento mostrava 3 resultados inventados, com os
 * badges fixos "3 Matches Found" e `Query: "Arquitetura Nexus"`, e o componente não
 * fazia nenhuma chamada de dado. Estes casos travam que ele agora chama a busca
 * semântica de verdade e que os estados de erro, vazio e inicial existem.
 */
const semanticSearch = vi.fn();
vi.mock('@/services/searchService', () => ({
  semanticSearch: (termo: string, opcoes?: unknown) => semanticSearch(termo, opcoes),
}));

const { VectorSearchResults } = await import('@/components/knowledge/VectorSearchResults');

function montar(props: { knowledgeBaseId?: string | null } = {}) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <VectorSearchResults {...props} />
    </QueryClientProvider>,
  );
}

const RESULTADO = {
  chunk_id: 'chunk-1',
  document_id: 'doc-1',
  document_title: 'Contrato de fornecimento 2026',
  source_url: 'https://exemplo.invalid/contrato.pdf',
  content: 'A vigência é de 12 meses contados da assinatura.',
  similarity: 0.93,
  matched_via: 'vector' as const,
};

describe('VectorSearchResults — busca de verdade, não maquete', () => {
  beforeEach(() => {
    semanticSearch.mockReset();
  });

  it('não renderiza nada antes de alguém buscar', () => {
    montar();
    expect(screen.getByText(/Digite uma consulta para buscar/i)).toBeTruthy();
    expect(semanticSearch).not.toHaveBeenCalled();
  });

  it('busca o termo digitado e mostra o resultado que o serviço devolveu', async () => {
    semanticSearch.mockResolvedValue({ results: [RESULTADO], cached: false, total: 1 });
    montar({ knowledgeBaseId: 'kb-7' });
    await userEvent.type(screen.getByLabelText(/Termo de busca/i), 'vigência do contrato');
    await userEvent.click(screen.getByRole('button', { name: /Buscar/i }));

    await waitFor(() => expect(semanticSearch).toHaveBeenCalledTimes(1));
    expect(semanticSearch).toHaveBeenCalledWith('vigência do contrato', {
      knowledgeBaseId: 'kb-7',
      topK: 10,
    });
    expect(await screen.findByText(/Contrato de fornecimento 2026/)).toBeTruthy();
    expect(screen.getByText(/A vigência é de 12 meses/)).toBeTruthy();
    // score vem de similarity, não de número literal
    expect(screen.getByText(/Score: 93\.0%/)).toBeTruthy();
    // o badge de contagem vem do total do serviço
    expect(screen.getByText(/^1 resultado$/)).toBeTruthy();
    // e o badge de consulta repete o que a pessoa pesquisou
    expect(screen.getByText(/Consulta: "vigência do contrato"/)).toBeTruthy();
  });

  it('mostra estado vazio quando a busca não acha nada', async () => {
    semanticSearch.mockResolvedValue({ results: [], cached: false, total: 0 });
    montar();
    await userEvent.type(screen.getByLabelText(/Termo de busca/i), 'termo que nao existe');
    await userEvent.click(screen.getByRole('button', { name: /Buscar/i }));
    expect(await screen.findByText(/Nenhum trecho encontrado/i)).toBeTruthy();
  });

  it('mostra o erro do serviço em vez de tela muda', async () => {
    semanticSearch.mockRejectedValue(new Error('edge indisponível'));
    montar();
    await userEvent.type(screen.getByLabelText(/Termo de busca/i), 'qualquer coisa');
    await userEvent.click(screen.getByRole('button', { name: /Buscar/i }));
    expect(await screen.findByText(/A busca não respondeu/i)).toBeTruthy();
    expect(screen.getByText(/edge indisponível/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Tentar de novo/i })).toBeTruthy();
  });

  it('não busca com campo vazio', async () => {
    montar();
    expect(screen.getByRole('button', { name: /Buscar/i })).toHaveProperty('disabled', true);
    expect(semanticSearch).not.toHaveBeenCalled();
  });

  it('o arquivo não tem mais dado inventado nem badge fixo', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/components/knowledge/VectorSearchResults.tsx'),
      'utf-8',
    );
    const semComentario = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    expect(semComentario, 'mockResults voltou ao arquivo').not.toMatch(/mockResults/);
    expect(semComentario, 'badge com contagem literal voltou').not.toMatch(/Matches Found/);
    expect(semComentario, 'a consulta fixa voltou').not.toMatch(/Arquitetura Nexus/);
    expect(semComentario, 'nome de arquivo inventado voltou').not.toMatch(/whitepaper\.pdf/);
    // metadata.page e metadata.tokens nao existem no dado real: nao podem ser estimados
    expect(semComentario, 'campo que o dado real nao tem voltou').not.toMatch(
      /metadata\.(page|tokens)/,
    );
    expect(semComentario).toMatch(/semanticSearch\(/);
  });
});
