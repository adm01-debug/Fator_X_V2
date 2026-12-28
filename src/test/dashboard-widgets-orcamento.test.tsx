/**
 * Os widgets de orçamento e de anomalia de custo existiam completos em
 * `src/components/dashboard/`, com serviço real e destino já roteado, mas nunca
 * foram montados em lugar nenhum — ficavam invisíveis para o usuário.
 * Estes três testes prendem a montagem e o conteúdo que o negócio espera ver.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const budget = { current: null as unknown };

vi.mock('@/hooks/use-data', () => ({
  useWorkspaceId: () => ({ data: 'ws-1' }),
}));

vi.mock('@/services/budgetService', () => ({
  budgetService: {
    checkBudget: async () => budget.current,
  },
}));

vi.mock('@/services/costAnomalyService', () => ({
  countActiveAlerts: async () => 3,
}));

import { BudgetWidget } from '@/components/dashboard/BudgetWidget';
import { CostAnomalyWidget } from '@/components/dashboard/CostAnomalyWidget';

const renderizar = (ui: React.ReactElement) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );

describe('widgets do dashboard que estavam sem montagem', () => {
  it('orçamento não configurado mostra o estado vazio em vez de zero dólar', async () => {
    budget.current = { configured: false };
    renderizar(<BudgetWidget />);
    expect(await screen.findByText('Não configurado')).toBeInTheDocument();
  });

  it('orçamento configurado mostra gasto, limite e percentual reais', async () => {
    budget.current = {
      configured: true,
      monthly_spend: 123.45,
      monthly_limit: 500,
      monthly_pct: 24.69,
      soft_threshold_pct: 80,
    };
    renderizar(<BudgetWidget />);
    expect(await screen.findByText('$123.45')).toBeInTheDocument();
    expect(screen.getByText('de $500.00')).toBeInTheDocument();
    expect(screen.getByText('24,7% utilizado')).toBeInTheDocument();
  });

  it('anomalia de custo mostra a contagem de alertas ativos e não "Sem anomalias"', async () => {
    renderizar(<CostAnomalyWidget />);
    expect(await screen.findByText('3 alerta(s) ativo(s)')).toBeInTheDocument();
    expect(screen.queryByText('Sem anomalias')).not.toBeInTheDocument();
  });
});
