import { SecondFactorRequiredGate } from '@/components/security/SecondFactorRequiredGate';
import { lazy, Suspense, useEffect } from 'react';
import { prefetchIdleRoutes } from '@/lib/routePrefetch';

import { toast } from 'sonner';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from 'next-themes';
import { Toaster as Sonner } from '@/components/ui/sonner';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AppLayout } from '@/components/layout/AppLayout';
import { PageLoading } from '@/components/shared/PageLoading';
import { HealthAlertsMounter } from '@/components/shared/HealthAlertsMounter';
import { SLOAlertsMounter } from '@/components/shared/SLOAlertsMounter';
import { RealtimeAlertsMounter } from '@/components/shared/RealtimeAlertsMounter';
import { ChaosBanner } from '@/components/shared/ChaosBanner';
import { ErrorBoundary } from '@/components/shared/ErrorBoundary';
import { SignedUrlCacheDebugPanel } from '@/components/debug/SignedUrlCacheDebugPanel';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { TwoFactorChallengeGate } from '@/components/security/TwoFactorChallengeGate';
import { I18nProvider } from '@/i18n/I18nProvider';
import { ProtectedRoute } from '@/components/rbac/ProtectedRoute';
import { PlatformAdminOnly } from '@/components/rbac/PlatformAdminOnly';
import type { ReactNode } from 'react';

// Lazy-loaded pages
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const AgentsPage = lazy(() => import('./pages/AgentsPage'));
const AgentDetailPage = lazy(() => import('./pages/AgentDetailPage'));
const AgentVersioningPage = lazy(() => import('./pages/AgentVersioningPage'));
const AgentTracesPage = lazy(() => import('./pages/AgentTracesPage'));
const AgentAlertsPage = lazy(() => import('./pages/AgentAlertsPage'));
const CreateAgentPage = lazy(() => import('./pages/CreateAgentPage'));
const AgentTemplatesPage = lazy(() => import('./pages/AgentTemplatesPage'));
const AgentBuilder = lazy(() => import('./pages/AgentBuilder'));
const AuthPage = lazy(() => import('./pages/AuthPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const SuperCerebroPage = lazy(() => import('./pages/SuperCerebroPage'));
const PublicNoteView = lazy(() => import('./pages/PublicNoteView'));
const E2EESimulationPage = lazy(() => import('./pages/E2EESimulationPage'));
const OraclePage = lazy(() => import('./pages/OraclePage'));
const KnowledgePage = lazy(() => import('./pages/KnowledgePage'));
const MemoryPage = lazy(() => import('./pages/MemoryPage'));
const ToolsPage = lazy(() => import('./pages/ToolsPage'));
const MCPServersPage = lazy(() => import('./pages/MCPServersPage'));
const CostSimulatorPage = lazy(() => import('./pages/CostSimulatorPage'));
const A2APanelPage = lazy(() => import('./pages/A2APanelPage'));
const WidgetBuilderPage = lazy(() => import('./pages/WidgetBuilderPage'));
const RoutingConfigPage = lazy(() => import('./pages/RoutingConfigPage'));
const PromptsPage = lazy(() => import('./pages/PromptsPage'));
const PromptEditorPage = lazy(() => import('./pages/PromptEditorPage'));
const WorkflowsPage = lazy(() => import('./pages/WorkflowsPage'));
const EvaluationsPage = lazy(() => import('./pages/EvaluationsPage'));
const AgentEvalsPage = lazy(() => import('./pages/AgentEvalsPage'));
const KnowledgeDecayPage = lazy(() => import('./pages/KnowledgeDecayPage'));
const SystemJobsPage = lazy(() => import('./pages/SystemJobsPage'));
const SchemaDictionaryPage = lazy(() => import('./pages/SchemaDictionaryPage'));
const WebhookEventsPage = lazy(() => import('./pages/WebhookEventsPage'));
const GovernancePage = lazy(() => import('./pages/GovernancePage'));
const BudgetsPage = lazy(() => import('./pages/BudgetsPage'));
const PortaDeModeloSaudePage = lazy(() => import('./pages/PortaDeModeloSaudePage'));
const DeploymentsPage = lazy(() => import('./pages/DeploymentsPage'));
const OpenclawDeployPage = lazy(() => import('./pages/OpenclawDeployPage'));
const OpenclawTemplatesPage = lazy(() => import('./pages/OpenclawTemplatesPage'));
const CrmPage = lazy(() => import('./pages/CrmPage'));
const ChatWithAgentPage = lazy(() => import('./pages/ChatWithAgentPage'));
const MonitoringPage = lazy(() => import('./pages/MonitoringPage'));
const DataStoragePage = lazy(() => import('./pages/DataStoragePage'));
const DataHubPage = lazy(() => import('./pages/DataHubPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const SecurityPage = lazy(() => import('./pages/SecurityPage'));
const PerformancePage = lazy(() => import('./pages/PerformancePage'));
const TeamPage = lazy(() => import('./pages/TeamPage'));
const BillingPage = lazy(() => import('./pages/BillingPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const SlackSettingsPage = lazy(() => import('./pages/SlackSettingsPage'));
const LGPDCompliancePage = lazy(() => import('./pages/LGPDCompliancePage'));
const LGPDGovernancePage = lazy(() => import('./pages/LGPDGovernancePage'));
const ApprovalQueuePage = lazy(() => import('./pages/ApprovalQueuePage'));
const AIStudioPage = lazy(() => import('./pages/AIStudioPage'));
const FineTuningPage = lazy(() => import('./pages/FineTuningPage'));
const SmolagentPage = lazy(() => import('./pages/SmolagentPage'));
const SkillsMarketplacePage = lazy(() => import('./pages/SkillsMarketplacePage'));
const SkillComposerPage = lazy(() => import('./pages/SkillComposerPage'));
const SkillbookAuditPage = lazy(() => import('./pages/SkillbookAuditPage'));
const SkillHarvestPage = lazy(() => import('./pages/SkillHarvestPage'));
const SkillLibraryPage = lazy(() => import('./pages/SkillLibraryPage'));
const AutomationCenterPage = lazy(() => import('./pages/AutomationCenterPage'));
const RolesPage = lazy(() => import('./pages/RolesPage'));
const PermissionsPage = lazy(() => import('./pages/PermissionsPage'));
const RolePermissionsPage = lazy(() => import('./pages/RolePermissionsPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const TypographyDocsPage = lazy(() => import('./pages/TypographyDocsPage'));
const PartitioningDocsPage = lazy(() => import('./pages/PartitioningDocsPage'));
const NLPPipelinePage = lazy(() => import('./pages/NLPPipelinePage'));
const TracesTimelinePage = lazy(() => import('./pages/TracesTimelinePage'));
const VoiceAgentStudioPage = lazy(() => import('./pages/VoiceAgentStudioPage'));
const VoiceAgentsPage = lazy(() => import('./pages/VoiceAgentsPage'));
const BrowserAgentPage = lazy(() => import('./pages/BrowserAgentPage'));
const AgentOrchestrationPage = lazy(() => import('./pages/AgentOrchestrationPage'));
const ReplayForkPage = lazy(() => import('./pages/ReplayForkPage'));
const EnterpriseSSOPage = lazy(() => import('./pages/EnterpriseSSOPage'));
const DataResidencyPage = lazy(() => import('./pages/DataResidencyPage'));
const ComputerUsePage = lazy(() => import('./pages/ComputerUsePage'));
const VisionAgentsPage = lazy(() => import('./pages/VisionAgentsPage'));
const MobileSDKPage = lazy(() => import('./pages/MobileSDKPage'));
const PromptABTestPage = lazy(() => import('./pages/PromptABTestPage'));
const PromptExperimentsPage = lazy(() => import('./pages/PromptExperimentsPage'));
const MarketplaceMonetizedPage = lazy(() => import('./pages/MarketplaceMonetizedPage'));
const SyntheticDataPage = lazy(() => import('./pages/SyntheticDataPage'));
const CanaryDeploymentsPage = lazy(() => import('./pages/CanaryDeploymentsPage'));
const CreditosIAAdminPage = lazy(() => import('./pages/CreditosIAAdminPage'));
const ConcorrentesMonitoradosPage = lazy(() => import('./pages/ConcorrentesMonitoradosPage'));
const CreditosIAMeusPage = lazy(() => import('./pages/CreditosIAMeusPage'));
const PortalAgentePage = lazy(() => import('./pages/PortalAgentePage'));
const CodeInterpreterPage = lazy(() => import('./pages/CodeInterpreterPage'));
const EmailCalendarTriggersPage = lazy(() => import('./pages/EmailCalendarTriggersPage'));
const AgentDebuggerPage = lazy(() => import('./pages/AgentDebuggerPage'));
const ComplianceReportsPage = lazy(() => import('./pages/ComplianceReportsPage'));
const ComplianceFrameworksPage = lazy(() => import('./pages/ComplianceFrameworksPage'));
const ForensicSnapshotsPage = lazy(() => import('./pages/ForensicSnapshotsPage'));
const VoiceTelephonyPage = lazy(() => import('./pages/VoiceTelephonyPage'));
const KnowledgeGraphPage = lazy(() => import('./pages/KnowledgeGraphPage'));
const AgentSimulationPage = lazy(() => import('./pages/AgentSimulationPage'));
const CostOptimizerPage = lazy(() => import('./pages/CostOptimizerPage'));
const ObservabilityOTelPage = lazy(() => import('./pages/ObservabilityOTelPage'));
const GameDaysPage = lazy(() => import('./pages/GameDaysPage'));
const GameDayLivePage = lazy(() => import('./pages/GameDayLivePage'));
const IncidentPlaybooksPage = lazy(() => import('./pages/IncidentPlaybooksPage'));
const OncallPage = lazy(() => import('./pages/OncallPage'));
const DRDrillsPage = lazy(() => import('./pages/DRDrillsPage'));
const PostmortemsPage = lazy(() => import('./pages/PostmortemsPage'));
const PostmortemEditorPage = lazy(() => import('./pages/PostmortemEditorPage'));
const SBOMPage = lazy(() => import('./pages/SBOMPage'));
const VulnerabilitiesPage = lazy(() => import('./pages/VulnerabilitiesPage'));
const SecretsRotationPage = lazy(() => import('./pages/SecretsRotationPage'));
const PentestPage = lazy(() => import('./pages/PentestPage'));
const PentestFindingsPage = lazy(() => import('./pages/PentestFindingsPage'));
const RiskRegisterPage = lazy(() => import('./pages/RiskRegisterPage'));
const VendorsPage = lazy(() => import('./pages/VendorsPage'));
const BCPPage = lazy(() => import('./pages/BCPPage'));
const ChangeManagementPage = lazy(() => import('./pages/ChangeManagementPage'));
const IRPlaybooksPage = lazy(() => import('./pages/IRPlaybooksPage'));
const AssetInventoryPage = lazy(() => import('./pages/AssetInventoryPage'));
const IPWhitelistPage = lazy(() => import('./pages/IPWhitelistPage'));
const FreezeWindowsPage = lazy(() => import('./pages/FreezeWindowsPage'));
const AgentInstalledSkillsPage = lazy(() => import('./pages/AgentInstalledSkillsPage'));
const AgentWorkflowsPage = lazy(() => import('./pages/AgentWorkflowsPage'));
const ChaosExperimentsPage = lazy(() => import('./pages/ChaosExperimentsPage'));
const BCPTestRunsPage = lazy(() => import('./pages/BCPTestRunsPage'));
const AgentSessionsPage = lazy(() => import('./pages/AgentSessionsPage'));
const GraphExecutionsPage = lazy(() => import('./pages/GraphExecutionsPage'));
const EntityResolutionLogsPage = lazy(() => import('./pages/EntityResolutionLogsPage'));
const LlmCostByCallerPage = lazy(() => import('./pages/LlmCostByCallerPage'));
const SaudePortaPage = lazy(() => import('./pages/SaudePortaPage'));
const AgentExperimentsPage = lazy(() => import('./pages/AgentExperimentsPage'));
const CreatorPayoutsPage = lazy(() => import('./pages/CreatorPayoutsPage'));
const SLODashboard = lazy(() => import('./pages/SLODashboard'));
const ChaosLabPage = lazy(() => import('./pages/ChaosLabPage'));
const SyntheticMonitoringPage = lazy(() => import('./pages/SyntheticMonitoringPage'));
const CostAnomaliesPage = lazy(() => import('./pages/CostAnomaliesPage'));
const BudgetSettingsPage = lazy(() => import('./pages/BudgetSettingsPage'));
const KnowledgeManagementPage = lazy(() => import('./pages/KnowledgeManagementPage'));
const ArticleEditorPage = lazy(() => import('./pages/ArticleEditorPage'));
const PublicHelpCenterPage = lazy(() => import('./pages/PublicHelpCenterPage'));
const PublicForumPage = lazy(() => import('./pages/PublicForumPage'));
const SwarmOrchestrationPage = lazy(() => import('./pages/SwarmOrchestrationPage'));
const AgentArenaPage = lazy(() => import('./pages/AgentArenaPage'));
const AgentMetricsPage = lazy(() => import('./pages/AgentMetricsPage'));
const NotFound = lazy(() => import('./pages/NotFound'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      retry: (failureCount, error) => {
        // Don't retry on 401/403
        if (error instanceof Error && /40[13]/.test(error.message)) return false;
        return failureCount < 2;
      },
      refetchOnWindowFocus: false,
    },
    mutations: {
      onError: (error) => {
        const msg = error instanceof Error ? error.message : 'Erro desconhecido';
        toast.error('Operação falhou', { description: msg });
      },
    },
  },
});

/** Wraps a lazy page in Suspense + ErrorBoundary */
function SafePage({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary>
      <Suspense fallback={<PageLoading />}>{children}</Suspense>
    </ErrorBoundary>
  );
}

/** Layout route that enforces authentication and wraps protected pages */
function AuthGuardLayout() {
  const { user, loading } = useAuth();
  if (loading) return <PageLoading />;
  if (!user) return <Navigate to="/auth" replace />;
  return (
    <>
      <ChaosBanner />
      {/* Etapa 272: dentro do Router e da guarda. Fora daqui eles montavam no
          login (a guarda interna de cada um só barrava o efeito) e não tinham
          `useNavigate` — os dois toasts com link recarregavam a aplicação. */}
      <HealthAlertsMounter />
      <SLOAlertsMounter />
      {/* Etapa 271: os quatro alertas de realtime num canal unico. */}
      <RealtimeAlertsMounter />
      <AppLayout>
        <Outlet />
      </AppLayout>
    </>
  );
}

const App = () => {
  // Pré-carrega em idle os chunks das rotas mais acessadas para tornar a
  // navegação instantânea após o primeiro paint.
  useEffect(() => {
    prefetchIdleRoutes();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
        <I18nProvider>
          <AuthProvider>
            <TooltipProvider>
              <Toaster />
              <Sonner />
              {/* Só em dev: em build de produção o Vite elimina este ramo e o import,
                  então o painel (e o "limpar cache" por query string) não vai no bundle. */}
              {import.meta.env.DEV && <SignedUrlCacheDebugPanel />}
              <BrowserRouter>
                <TwoFactorChallengeGate />
                <SecondFactorRequiredGate />
                <Routes>
                  <Route
                    path="/auth"
                    element={
                      <SafePage>
                        <AuthPage />
                      </SafePage>
                    }
                  />
                  {/* Entrada externa: redirectTo do e-mail de recuperacao do Supabase
                      (src/contexts/AuthContext.tsx). Nao tem porta interna de proposito. */}
                  <Route
                    path="/reset-password"
                    element={
                      <SafePage>
                        <ResetPasswordPage />
                      </SafePage>
                    }
                  />
                  {/* Entrada externa: link gerado em src/services/shareService.ts e lido do
                      hash por src/pages/PublicNoteView.tsx. Nao tem porta interna de proposito. */}
                  <Route
                    path="/share/n"
                    element={
                      <SafePage>
                        <PublicNoteView />
                      </SafePage>
                    }
                  />
                  <Route
                    path="/help/:slug"
                    element={
                      <SafePage>
                        <PublicHelpCenterPage />
                      </SafePage>
                    }
                  />
                  <Route
                    path="/help/:slug/forum"
                    element={
                      <SafePage>
                        <PublicForumPage />
                      </SafePage>
                    }
                  />
                  <Route
                    path="/help/:slug/forum/:threadId"
                    element={
                      <SafePage>
                        <PublicForumPage />
                      </SafePage>
                    }
                  />
                  <Route
                    path="/help/:slug/:articleSlug"
                    element={
                      <SafePage>
                        <PublicHelpCenterPage />
                      </SafePage>
                    }
                  />
                  <Route element={<AuthGuardLayout />}>
                    <Route
                      path="/"
                      element={
                        <SafePage>
                          <DashboardPage />
                        </SafePage>
                      }
                    />
                    <Route path="/dashboard" element={<Navigate to="/" replace />} />
                    <Route
                      path="/agents"
                      element={
                        <SafePage>
                          <AgentsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/agents/new"
                      element={
                        <SafePage>
                          <CreateAgentPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/agents/templates"
                      element={
                        <SafePage>
                          <AgentTemplatesPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/agents/:id"
                      element={
                        <SafePage>
                          <AgentDetailPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/agents/:id/versions"
                      element={
                        <SafePage>
                          <AgentVersioningPage />
                        </SafePage>
                      }
                    />
                    {/* Deep-link com versão alvo embutida no path — evita query params
                          (?focus=) que poluem a URL e podem ser perdidos em proxies. */}
                    <Route
                      path="/agents/:id/versions/v/:versionId"
                      element={
                        <SafePage>
                          <AgentVersioningPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/agents/:id/traces"
                      element={
                        <SafePage>
                          <AgentTracesPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/agents/:id/alerts"
                      element={
                        <SafePage>
                          <AgentAlertsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/chat"
                      element={
                        <SafePage>
                          <ChatWithAgentPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/chat/:agentId"
                      element={
                        <SafePage>
                          <ChatWithAgentPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/builder/:id"
                      element={
                        <SafePage>
                          <AgentBuilder />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/brain"
                      element={
                        <SafePage>
                          <SuperCerebroPage />
                        </SafePage>
                      }
                    />
                    <Route path="/super-cerebro" element={<Navigate to="/brain" replace />} />
                    <Route
                      path="/super-cerebro/e2ee-simulacao"
                      element={
                        <SafePage>
                          <E2EESimulationPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/oracle"
                      element={
                        <SafePage>
                          <OraclePage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/knowledge"
                      element={
                        <SafePage>
                          <KnowledgePage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/knowledge-management"
                      element={
                        <SafePage>
                          <KnowledgeManagementPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/knowledge-management/article/:id"
                      element={
                        <SafePage>
                          <ArticleEditorPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/memory"
                      element={
                        <SafePage>
                          <MemoryPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/tools"
                      element={
                        <SafePage>
                          <ToolsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/mcp-servers"
                      element={
                        <SafePage>
                          <MCPServersPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/cost-simulator"
                      element={
                        <SafePage>
                          <CostSimulatorPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/a2a"
                      element={
                        <SafePage>
                          <A2APanelPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/widget-builder"
                      element={
                        <SafePage>
                          <WidgetBuilderPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/routing"
                      element={
                        <SafePage>
                          <RoutingConfigPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/prompts"
                      element={
                        <SafePage>
                          <PromptsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/prompts/experiments"
                      element={
                        <SafePage>
                          <PromptExperimentsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/prompts/:id"
                      element={
                        <SafePage>
                          <PromptEditorPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/workflows"
                      element={
                        <SafePage>
                          <WorkflowsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/automation"
                      element={
                        <SafePage>
                          <AutomationCenterPage />
                        </SafePage>
                      }
                    />
                    <Route path="/automations" element={<Navigate to="/automation" replace />} />
                    <Route
                      path="/evaluations"
                      element={
                        <SafePage>
                          <EvaluationsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/agent-evals"
                      element={
                        <SafePage>
                          <AgentEvalsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/knowledge-decay"
                      element={
                        <SafePage>
                          <KnowledgeDecayPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/system-jobs"
                      element={
                        <SafePage>
                          <SystemJobsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/schema-dictionary"
                      element={
                        <SafePage>
                          <SchemaDictionaryPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/webhook-events"
                      element={
                        <SafePage>
                          <WebhookEventsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/governance"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="governance.write">
                            <GovernancePage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/budgets"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="settings.billing">
                            <BudgetsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/saude-da-porta"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="monitoring.read">
                            <PortaDeModeloSaudePage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/deployments"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="agents.deploy">
                            <DeploymentsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route path="/deploy/openclaw" element={<Navigate to="/openclaw" replace />} />
                    <Route
                      path="/openclaw"
                      element={
                        <SafePage>
                          <OpenclawDeployPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/openclaw/templates"
                      element={
                        <SafePage>
                          <OpenclawTemplatesPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/crm"
                      element={
                        <SafePage>
                          <CrmPage />
                        </SafePage>
                      }
                    />
                    <Route path="/vendas" element={<Navigate to="/crm" replace />} />
                    <Route
                      path="/monitoring"
                      element={
                        <SafePage>
                          <MonitoringPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/monitoring/metrics"
                      element={
                        <SafePage>
                          <AgentMetricsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/data-storage"
                      element={
                        <SafePage>
                          <DataStoragePage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/datahub"
                      element={
                        <SafePage>
                          <DataHubPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/admin"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="governance.write">
                            <AdminPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.read">
                            <SecurityPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/performance"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.write">
                            <PerformancePage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/team"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="team.read">
                            <TeamPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/billing"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="settings.billing">
                            <BillingPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/settings"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="settings.read">
                            <SettingsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/settings/budget"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="settings.billing">
                            <BudgetSettingsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/settings/slack"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="settings.read">
                            <SlackSettingsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/lgpd"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="compliance.read">
                            <LGPDCompliancePage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/lgpd-governanca"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="compliance.manage">
                            <LGPDGovernancePage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/approvals"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="agents.deploy">
                            <ApprovalQueuePage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/ai-studio"
                      element={
                        <SafePage>
                          <AIStudioPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/fine-tuning"
                      element={
                        <SafePage>
                          <FineTuningPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/smolagent"
                      element={
                        <SafePage>
                          <SmolagentPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/skills"
                      element={
                        <SafePage>
                          <SkillsMarketplacePage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/skills/library"
                      element={
                        <SafePage>
                          <SkillLibraryPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/skills/composer"
                      element={
                        <SafePage>
                          <SkillComposerPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/skills/audit"
                      element={
                        <SafePage>
                          <SkillbookAuditPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/skills/harvest"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="governance.write">
                            <SkillHarvestPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/rbac/roles"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="team.roles">
                            <RolesPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/rbac/roles/:roleKey"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="team.roles">
                            <RolePermissionsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/rbac/permissions"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="team.roles">
                            <PermissionsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/search"
                      element={
                        <SafePage>
                          <SearchPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/docs/typography"
                      element={
                        <SafePage>
                          <TypographyDocsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/docs/partitioning"
                      element={
                        <SafePage>
                          <PartitioningDocsPage />
                        </SafePage>
                      }
                    />

                    <Route
                      path="/nlp"
                      element={
                        <SafePage>
                          <NLPPipelinePage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/traces"
                      element={
                        <SafePage>
                          <TracesTimelinePage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/voice"
                      element={
                        <SafePage>
                          <VoiceAgentStudioPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/voice-agents"
                      element={
                        <SafePage>
                          <VoiceAgentsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/browser-agent"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="code.execute">
                            <BrowserAgentPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/orchestration"
                      element={
                        <SafePage>
                          <AgentOrchestrationPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/agents/swarm"
                      element={
                        <SafePage>
                          <SwarmOrchestrationPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/replay"
                      element={
                        <SafePage>
                          <ReplayForkPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/sso"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="governance.write">
                            <EnterpriseSSOPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/residency"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="governance.write">
                            <DataResidencyPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/computer-use"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="code.execute">
                            <ComputerUsePage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/vision"
                      element={
                        <SafePage>
                          <VisionAgentsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/mobile-sdk"
                      element={
                        <SafePage>
                          <MobileSDKPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/ab-test"
                      element={
                        <SafePage>
                          <PromptABTestPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/marketplace-pro"
                      element={
                        <SafePage>
                          <MarketplaceMonetizedPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/synthetic-data"
                      element={
                        <SafePage>
                          <SyntheticDataPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/canary"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="agents.deploy">
                            <CanaryDeploymentsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/settings/creditos-ia"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="settings.write">
                            <PlatformAdminOnly>
                              <CreditosIAAdminPage />
                            </PlatformAdminOnly>
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/settings/concorrentes-monitorados"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="settings.write">
                            <ConcorrentesMonitoradosPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/creditos-ia"
                      element={
                        <SafePage>
                          <CreditosIAMeusPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/portal/agente"
                      element={
                        <SafePage>
                          <PortalAgentePage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/arena"
                      element={
                        <SafePage>
                          <AgentArenaPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/code-interpreter"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="code.execute">
                            <CodeInterpreterPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/email-triggers"
                      element={
                        <SafePage>
                          <EmailCalendarTriggersPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/debugger"
                      element={
                        <SafePage>
                          <AgentDebuggerPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/compliance-reports"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="compliance.read">
                            <ComplianceReportsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/compliance-frameworks"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="compliance.read">
                            <ComplianceFrameworksPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/secrets-rotation"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="settings.api_keys">
                            <SecretsRotationPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/forensic-snapshots"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.write">
                            <ForensicSnapshotsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/voice-telephony"
                      element={
                        <SafePage>
                          <VoiceTelephonyPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/knowledge-graph"
                      element={
                        <SafePage>
                          <KnowledgeGraphPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/simulation"
                      element={
                        <SafePage>
                          <AgentSimulationPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/cost-optimizer"
                      element={
                        <SafePage>
                          <CostOptimizerPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/federated-learning"
                      element={<Navigate to="/fine-tuning" replace />}
                    />
                    <Route path="/multi-tenancy" element={<Navigate to="/team" replace />} />
                    <Route
                      path="/observability"
                      element={
                        <SafePage>
                          <ObservabilityOTelPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/observability/slo"
                      element={
                        <SafePage>
                          <SLODashboard />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/observability/chaos"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.write">
                            <ChaosLabPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/observability/synthetic"
                      element={
                        <SafePage>
                          <SyntheticMonitoringPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/observability/cost-anomalies"
                      element={
                        <SafePage>
                          <CostAnomaliesPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/observability/game-days"
                      element={
                        <SafePage>
                          <GameDaysPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/observability/game-days/:id/live"
                      element={
                        <SafePage>
                          <GameDayLivePage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/observability/playbooks"
                      element={
                        <SafePage>
                          <IncidentPlaybooksPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/observability/oncall"
                      element={
                        <SafePage>
                          <OncallPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/observability/dr-drills"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.write">
                            <DRDrillsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/observability/postmortems"
                      element={
                        <SafePage>
                          <PostmortemsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/observability/postmortems/:id"
                      element={
                        <SafePage>
                          <PostmortemEditorPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/sbom"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.read">
                            <SBOMPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/vulnerabilities"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.read">
                            <VulnerabilitiesPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/pentests"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.read">
                            <PentestPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/pentest-findings"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.read">
                            <PentestFindingsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/risks"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.write">
                            <RiskRegisterPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/vendors"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.write">
                            <VendorsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/bcp"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.write">
                            <BCPPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/changes"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.write">
                            <ChangeManagementPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/ir"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.write">
                            <IRPlaybooksPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/assets"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.write">
                            <AssetInventoryPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/ip-whitelist"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.write">
                            <IPWhitelistPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/governance/freeze-windows"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="governance.write">
                            <FreezeWindowsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/agents/installed-skills"
                      element={
                        <SafePage>
                          <AgentInstalledSkillsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/agents/workflows"
                      element={
                        <SafePage>
                          <AgentWorkflowsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/chaos-experiments"
                      element={
                        <SafePage>
                          <ChaosExperimentsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/security/bcp-tests"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="security.write">
                            <BCPTestRunsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/agent-sessions"
                      element={
                        <SafePage>
                          <AgentSessionsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/graph-executions"
                      element={
                        <SafePage>
                          <GraphExecutionsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/entity-resolution"
                      element={
                        <SafePage>
                          <EntityResolutionLogsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/saude-da-porta"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="monitoring.read">
                            <SaudePortaPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/llm-cost-by-caller"
                      element={
                        <SafePage>
                          <LlmCostByCallerPage />
                        </SafePage>
                      }
                    />

                    <Route
                      path="/agent-experiments"
                      element={
                        <SafePage>
                          <AgentExperimentsPage />
                        </SafePage>
                      }
                    />
                    <Route
                      path="/creator-payouts"
                      element={
                        <SafePage>
                          <ProtectedRoute permission="settings.billing">
                            <CreatorPayoutsPage />
                          </ProtectedRoute>
                        </SafePage>
                      }
                    />
                    <Route
                      path="/disaster-recovery"
                      element={<Navigate to="/observability/dr-drills" replace />}
                    />
                  </Route>
                  <Route
                    path="*"
                    element={
                      <SafePage>
                        <NotFound />
                      </SafePage>
                    }
                  />
                </Routes>
              </BrowserRouter>
            </TooltipProvider>
          </AuthProvider>
        </I18nProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
};

export default App;
