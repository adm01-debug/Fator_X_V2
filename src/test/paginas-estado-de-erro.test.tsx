/** Consulta que falha não pode virar tela de "vazio" (nem KPI zerado). */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactElement } from 'react';

const falha = vi.hoisted(() => () => Promise.reject(new Error('banco fora do ar')));

vi.mock('@/services/costAnomalyService', () => ({
  listAlerts: falha,
  acknowledgeAlert: falha,
  runDetectionNow: falha,
}));
vi.mock('@/components/cost/CostBaselinePanel', () => ({ CostBaselinePanel: () => null }));
vi.mock('@/services/evaluationsService', () => ({ listEvaluationRuns: falha }));
vi.mock('@/components/dialogs/CreateEvaluationDialog', () => ({
  CreateEvaluationDialog: () => null,
}));
vi.mock('@/services/promptVersionService', () => ({
  listAgentsBasic: () => Promise.resolve([]),
  listAllPromptVersions: falha,
}));
vi.mock('@/components/dialogs/CreatePromptDialog', () => ({ CreatePromptDialog: () => null }));
vi.mock('@/services/monitoringService', () => ({ getRecentTraceEvents: falha }));
vi.mock('@/services/healthService', () => ({
  countTraceEvents24h: falha,
  getSystemHealth: falha,
}));
vi.mock('@/services/skillbookAuditService', () => ({
  fetchLearnedSkills: falha,
  fetchInstalledSkills: falha,
  fetchSkillbookImpact: falha,
  fetchSkillbookTimeline: falha,
  confidenceLabel: () => '',
  filterByPeriod: (linhas: unknown[]) => linhas,
  buildConfidenceSeries: () => [],
  toCsv: () => '',
  downloadCsv: () => {},
}));

import CostAnomaliesPage from '@/pages/CostAnomaliesPage';
import EvaluationsPage from '@/pages/EvaluationsPage';
import PromptsPage from '@/pages/PromptsPage';
import ObservabilityOTelPage from '@/pages/ObservabilityOTelPage';
import SkillbookAuditPage from '@/pages/SkillbookAuditPage';

const montar = (pagina: ReactElement) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>{pagina}</MemoryRouter>
    </QueryClientProvider>,
  );

describe('páginas com consulta falha mostram o erro', () => {
  it.each([
    ['anomalias de custo', <CostAnomaliesPage />, /Sem anomalias detectadas/],
    ['avaliações', <EvaluationsPage />, /Nenhuma avaliação executada/],
    ['prompts', <PromptsPage />, /Engenharia de Prompts Vazia/],
    ['OpenTelemetry', <ObservabilityOTelPage />, /Nenhum rastro capturado/],
    ['auditoria do skillbook', <SkillbookAuditPage />, /Confiança média/],
  ])('%s', async (_nome, pagina, vazio) => {
    montar(pagina);
    expect(await screen.findByRole('alert')).toHaveTextContent('banco fora do ar');
    expect(screen.queryByText(vazio)).not.toBeInTheDocument();
  });
});
