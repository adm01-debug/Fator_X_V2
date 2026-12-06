/**
 * `/help/<slug>` — etapa 238 (UI-LOAD-01).
 *
 * A tela foi medida em execução com o Supabase inalcançável: renderizava só
 * "Carregando..." e, quando o retry desistia, caía em "Help Center não
 * encontrado" — ou seja, falha de rede virava conteúdo inexistente. As quatro
 * consultas da página não liam `error`. Este teste fixa que a falha aparece
 * como falha, com botão de tentar de novo, e nunca como vazio.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const getHelpCenterBySlug = vi.fn();
const listPublicArticles = vi.fn();
const getPublicArticleBySlug = vi.fn();

vi.mock('@/services/knowledgeManagementService', () => ({
  getHelpCenterBySlug: (...a: unknown[]) => getHelpCenterBySlug(...a),
  listPublicArticles: (...a: unknown[]) => listPublicArticles(...a),
  getPublicArticleBySlug: (...a: unknown[]) => getPublicArticleBySlug(...a),
  listThreads: () => Promise.resolve([]),
  rateArticle: vi.fn(),
}));

import PublicHelpCenterPage from '@/pages/PublicHelpCenterPage';

function renderizar(rota: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[rota]}>
        <Routes>
          <Route path="/help/:slug" element={<PublicHelpCenterPage />} />
          <Route path="/help/:slug/:articleSlug" element={<PublicHelpCenterPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('/help/<slug> — estado de erro', () => {
  beforeEach(() => {
    getHelpCenterBySlug.mockReset();
    listPublicArticles.mockReset();
    getPublicArticleBySlug.mockReset();
  });

  it('falha de rede mostra erro e botão de tentar de novo, não "não encontrado"', async () => {
    getHelpCenterBySlug.mockRejectedValue(new Error('Failed to fetch'));
    renderizar('/help/primeiros-passos');

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/Failed to fetch/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /tentar de novo/i })).toBeInTheDocument();
    expect(screen.queryByText(/não encontrado/i)).not.toBeInTheDocument();
  });

  it('help center ausente (sem erro) continua dizendo "não encontrado"', async () => {
    getHelpCenterBySlug.mockResolvedValue(null);
    renderizar('/help/inexistente');
    expect(await screen.findByText(/Help Center não encontrado/i)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('falha nos artigos aparece dentro do card, não como "nenhum artigo"', async () => {
    getHelpCenterBySlug.mockResolvedValue({
      id: 'hc1',
      slug: 'primeiros-passos',
      title: 'Primeiros passos',
      primary_color: null,
      logo_url: null,
      description: null,
    });
    listPublicArticles.mockRejectedValue(new Error('sem artigos hoje'));
    renderizar('/help/primeiros-passos');

    expect(await screen.findByText(/não foi possível carregar os artigos/i)).toBeInTheDocument();
    expect(screen.queryByText(/Nenhum artigo encontrado/i)).not.toBeInTheDocument();
  });
});
