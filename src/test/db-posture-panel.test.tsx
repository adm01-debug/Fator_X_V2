import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const lerFuncoesExpostas = vi.fn();
const lerPoliticasAutomacao = vi.fn();
const WS = '11111111-1111-1111-1111-111111111111';

vi.mock('@/hooks/use-data', () => ({
  useWorkspaceId: () => ({ data: WS, isLoading: false }),
}));

vi.mock('@/services/dbPostureService', async () => {
  const real = await vi.importActual<typeof import('@/services/dbPostureService')>(
    '@/services/dbPostureService',
  );
  return {
    ...real,
    lerFuncoesExpostas: (ws: string) => lerFuncoesExpostas(ws),
    lerPoliticasAutomacao: (ws: string) => lerPoliticasAutomacao(ws),
  };
});

import { DbPosturePanel } from '@/components/security/DbPosturePanel';

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DbPosturePanel />
    </QueryClientProvider>,
  );
}

beforeEach(() => vi.clearAllMocks());

describe('DbPosturePanel', () => {
  it('destaca as funções sem search_path como achado a revisar', async () => {
    lerFuncoesExpostas.mockResolvedValue({
      objeto: 'admin_audit_security_definer',
      disponibilidade: 'ok',
      linhas: [
        {
          function_name: 'insert_audit_log',
          schema: 'public',
          has_search_path: false,
          needs_review: true,
          comment: null,
        },
        {
          function_name: 'mask_email',
          schema: 'public',
          has_search_path: true,
          needs_review: false,
          comment: null,
        },
      ],
    });
    lerPoliticasAutomacao.mockResolvedValue({
      objeto: 'admin_audit_rls_automation',
      disponibilidade: 'ok',
      linhas: [],
    });

    renderPanel();

    expect(await screen.findByText('1 sem search_path')).toBeInTheDocument();
    expect(screen.getByText('public.insert_audit_log')).toBeInTheDocument();
    expect(screen.getByText('public.mask_email')).toBeInTheDocument();
  });

  it('view ausente é dita pelo nome, nunca como "nenhum achado"', async () => {
    lerFuncoesExpostas.mockResolvedValue({
      objeto: 'admin_audit_security_definer',
      disponibilidade: 'ausente',
      linhas: [],
    });
    lerPoliticasAutomacao.mockResolvedValue({
      objeto: 'admin_audit_rls_automation',
      disponibilidade: 'ausente',
      linhas: [],
    });

    renderPanel();

    await waitFor(() =>
      expect(screen.getAllByText(/não existe no banco/)).toHaveLength(2),
    );
    expect(screen.getByText('admin_audit_security_definer')).toBeInTheDocument();
    expect(screen.getByText('admin_audit_rls_automation')).toBeInTheDocument();
    expect(screen.queryByText(/Nenhuma função/)).not.toBeInTheDocument();
  });

  it('guard de admin aparece como acesso negado, não como ausência', async () => {
    lerFuncoesExpostas.mockResolvedValue({
      objeto: 'admin_audit_security_definer',
      disponibilidade: 'sem_permissao',
      linhas: [],
    });
    lerPoliticasAutomacao.mockResolvedValue({
      objeto: 'admin_audit_rls_automation',
      disponibilidade: 'ok',
      linhas: [],
    });

    renderPanel();

    expect(await screen.findByText(/exige\s+administrador do workspace/)).toBeInTheDocument();
  });

  it('lista as 15 tabelas de automação e marca as sem política', async () => {
    lerFuncoesExpostas.mockResolvedValue({
      objeto: 'admin_audit_security_definer',
      disponibilidade: 'ok',
      linhas: [],
    });
    lerPoliticasAutomacao.mockResolvedValue({
      objeto: 'admin_audit_rls_automation',
      disponibilidade: 'ok',
      linhas: [
        { schemaname: 'public', tablename: 'queue_items', policyname: 'ws', cmd: 'ALL' },
      ],
    });

    renderPanel();

    expect(await screen.findByText('14 tabelas sem política')).toBeInTheDocument();
    expect(screen.getByText('queue_items')).toBeInTheDocument();
    expect(screen.getByText('batch_jobs')).toBeInTheDocument();
    expect(screen.getAllByText('sem política')).toHaveLength(14);
  });

  it('erro de verdade mostra a mensagem do banco', async () => {
    lerFuncoesExpostas.mockRejectedValue(new Error('connection failure'));
    lerPoliticasAutomacao.mockResolvedValue({
      objeto: 'admin_audit_rls_automation',
      disponibilidade: 'ok',
      linhas: [],
    });

    renderPanel();

    expect(await screen.findByText(/connection failure/)).toBeInTheDocument();
  });
});
