/* eslint-disable jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- a11y: row/card click mirrors a primary action available elsewhere ; decorative wrapper / click-through container; tracked for dedicated a11y pass */

import { onActivateKey } from '@/lib/a11y';
import {
  DateRangePicker,
  getDateRangeDays,
  type DateRange,
} from '@/components/dashboard/DateRangePicker';
import { Button } from '@/components/ui/button';
import { MetricCard } from '@/components/shared/MetricCard';
import { AnimatedCounter } from '@/components/shared/AnimatedCounter';
import {
  Bot,
  Plus,
  TrendingUp,
  DollarSign,
  Zap,
  Sparkles,
  BookOpen,
  Activity,
  GitBranch,
  ClipboardCheck,
  Shield,
  Target,
  ChevronRight,
  Globe,
  Layers,
  Radio,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  listAgentsForDashboard,
  getUsageInRange,
  getRecentDashboardTraces,
} from '@/services/dashboardService';
import { UsageCharts } from '@/components/dashboard/UsageCharts';
import { ActivityFeed } from '@/components/dashboard/ActivityFeed';
import { AutomationOverviewWidget } from '@/components/automation/AutomationOverviewWidget';
import { BudgetWidget } from '@/components/dashboard/BudgetWidget';
import { CostAnomalyWidget } from '@/components/dashboard/CostAnomalyWidget';
import { DashboardAlerts } from '@/components/dashboard/DashboardAlerts';
import { DashboardInsight } from '@/components/dashboard/DashboardInsight';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { SkeletonLoader } from '@/components/shared/SkeletonLoader';
import { EmptyState } from '@/components/shared/EmptyState';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { AccessControl } from '@/components/rbac';

function DashboardLoadingSkeleton() {
  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-8 max-w-[1440px] mx-auto" aria-busy="true">
      <SkeletonLoader variant="dashboard" />
    </div>
  );
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [dateRange, setDateRange] = useState<DateRange>('30d');

  const {
    data: agents = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['agents'],
    queryFn: listAgentsForDashboard,
    retry: 2,
  });

  const days = getDateRangeDays(dateRange);
  const { data: usageData = [] } = useQuery({
    queryKey: ['dashboard_usage', dateRange],
    queryFn: () => getUsageInRange(days),
  });

  const usageStats = usageData.length
    ? {
        totalCost: usageData.reduce((s, u) => s + Number(u.total_cost_usd || 0), 0),
        totalRequests: usageData.reduce((s, u) => s + (u.requests || 0), 0),
        avgLatency: Math.round(
          usageData.reduce((s, u) => s + (u.avg_latency_ms || 0), 0) / usageData.length,
        ),
        totalTokens: usageData.reduce(
          (s, u) => s + (u.tokens_input || 0) + (u.tokens_output || 0),
          0,
        ),
      }
    : null;

  const { data: recentTraces = [] } = useQuery({
    queryKey: ['dashboard_traces'],
    queryFn: () => getRecentDashboardTraces(5),
  });

  const activeCount = agents.filter(
    (a) => a.status === 'production' || a.status === 'monitoring',
  ).length;

  const getGreeting = () => {
    const hour = new Date().getHours();
    return hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
  };

  if (isLoading) return <DashboardLoadingSkeleton />;

  if (isError) {
    return (
      <div className="mx-auto max-w-[1440px] space-y-6 p-6 sm:p-8 lg:p-10">
        <QueryErrorState
          error={error}
          onRetry={() => refetch()}
          title="Não foi possível carregar o painel"
        />
      </div>
    );
  }

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-10 max-w-[1440px] mx-auto animate-page-enter">
      {/* Faixa de abertura (E072): cabeçalho curto; os números vêm logo abaixo. */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-title-lg text-foreground truncate">
            {getGreeting()},{' '}
            {user?.user_metadata?.full_name?.split(' ')[0] || user?.email?.split('@')[0] || 'Nexus'}
          </h1>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-nexus-emerald/20 bg-nexus-emerald/10 px-2.5 py-0.5 text-meta font-medium text-nexus-emerald">
              <Globe className="h-3 w-3" aria-hidden /> Sistema Nominal
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-meta font-medium text-primary">
              <Activity className="h-3 w-3" aria-hidden /> {usageStats?.totalRequests || 0}{' '}
              requisições
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <DateRangePicker value={dateRange} onChange={setDateRange} />
          <AccessControl permission="agents.create">
            <Button variant="gradient" onClick={() => navigate('/agents/new')} className="gap-2">
              <Plus className="h-4 w-4" aria-hidden />
              Novo Agente
            </Button>
          </AccessControl>
        </div>
      </div>

      {agents.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="Crie seu primeiro agente"
          description="Sua infraestrutura Nexus está pronta. Comece criando um agente autônomo para orquestrar sua operação com inteligência industrial."
          actionLabel="Criar Primeiro Agente"
          onAction={() => navigate('/agents/new')}
          className="bg-card/30 border border-dashed border-border/60 rounded-xl"
        />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard
              compact
              icon={Bot}
              title="Agentes Totais"
              value={<AnimatedCounter value={agents.length} />}
              subtitle="Agentes"
            />
            <MetricCard
              compact
              icon={Zap}
              title="Agentes no ar"
              value={<AnimatedCounter value={activeCount} />}
              subtitle="Em produção"
            />
            <MetricCard
              compact
              icon={DollarSign}
              title="Custo do período"
              value={<AnimatedCounter value={usageStats?.totalCost ?? 0} prefix="$" decimals={2} />}
              subtitle={`Orçamento ${dateRange}`}
            />
            <MetricCard
              compact
              icon={TrendingUp}
              title="Requisições"
              value={<AnimatedCounter value={usageStats?.totalRequests ?? 0} />}
              subtitle="Total do período"
            />
          </div>

          {/* Budget & Cost Alerts */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <BudgetWidget />
            <CostAnomalyWidget />
          </div>

          {/* Industrial Quick Actions Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-6">
            {[
              {
                label: 'Conhecimento',
                icon: BookOpen,
                path: '/knowledge',
                color: 'text-nexus-blue',
                bg: 'bg-nexus-blue/10',
              },
              {
                label: 'Workflows',
                icon: GitBranch,
                path: '/workflows',
                color: 'text-nexus-purple',
                bg: 'bg-nexus-purple/10',
              },
              {
                label: 'Monitoramento',
                icon: Activity,
                path: '/monitoring',
                color: 'text-nexus-emerald',
                bg: 'bg-nexus-emerald/10',
              },
              {
                label: 'Segurança',
                icon: Shield,
                path: '/security',
                color: 'text-nexus-orange',
                bg: 'bg-nexus-orange/10',
              },
              {
                label: 'Ferramentas',
                icon: Zap,
                path: '/tools',
                color: 'text-nexus-cyan',
                bg: 'bg-nexus-cyan/10',
              },
              {
                label: 'Avaliações',
                icon: ClipboardCheck,
                path: '/evaluations',
                color: 'text-nexus-rose',
                bg: 'bg-nexus-rose/10',
              },
            ].map((action, i) => (
              <button
                type="button"
                key={i}
                onClick={() => navigate(action.path)}
                className="flex flex-col items-center justify-center gap-4 p-7 rounded-xl bg-card/50 border border-border/40 hover:border-primary/40 hover:bg-card hover:shadow-nexus-sm hover:shadow-primary/5 transition-all duration-200 group relative overflow-hidden"
              >
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-200" />
                <div
                  className={cn(
                    'h-16 w-16 rounded-xl flex items-center justify-center relative z-10 transition-all duration-200 group-hover:scale-110 group-hover:rotate-6 shadow-nexus-lg',
                    action.bg,
                  )}
                >
                  <action.icon className={cn('h-8 w-8', action.color)} />
                </div>
                <span className="text-body-sm font-bold text-foreground group-hover:text-primary transition-colors relative z-10 uppercase tracking-tight">
                  {action.label}
                </span>
              </button>
            ))}
          </div>

          <div className="grid lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-8">
              <div className="bg-card/30 border border-border/40 p-10 rounded-xl shadow-nexus-sm shadow-primary/[0.02]">
                <div className="flex items-center justify-between mb-10">
                  <div className="flex items-center gap-4">
                    <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center">
                      <TrendingUp className="h-6 w-6 text-primary" />
                    </div>
                    <div>
                      <h2 className="text-title-lg font-heading font-bold text-foreground tracking-tight">
                        Utilização da Infraestrutura
                      </h2>
                      <p className="text-meta font-bold text-muted-foreground uppercase tracking-widest mt-1">
                        Sincronização em Tempo Real
                      </p>
                    </div>
                  </div>
                </div>
                <UsageCharts data={usageData ?? []} />
              </div>

              <div className="grid md:grid-cols-2 gap-8">
                {/* Recent Agents Widget Elevated */}
                <div className="bg-card/30 border border-border/40 p-8 rounded-xl flex flex-col shadow-nexus-sm shadow-primary/[0.02] hover:shadow-nexus-sm hover:shadow-primary/[0.04] transition-all duration-200">
                  <div className="flex items-center justify-between mb-8">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 rounded-xl bg-nexus-blue/10 flex items-center justify-center">
                        <Layers className="h-6 w-6 text-nexus-blue" />
                      </div>
                      <h2 className="text-title font-heading font-bold text-foreground tracking-tight">
                        Top Agentes
                      </h2>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => navigate('/agents')}
                      className="text-meta font-bold h-8 px-4 rounded-xl hover:bg-primary/10 tracking-widest uppercase"
                    >
                      Full Fleet
                    </Button>
                  </div>
                  <div className="space-y-4 flex-1">
                    {agents.slice(0, 4).map((agent) => (
                      <div
                        key={agent.id}
                        className="flex items-center justify-between p-5 rounded-xl bg-card border border-border/40 hover:border-primary/40 hover:bg-background/80 hover:shadow-nexus-sm transition-all duration-200 cursor-pointer group"
                        role="button"
                        tabIndex={0}
                        onClick={() => navigate(`/builder/${agent.id}`)}
                        onKeyDown={onActivateKey(() => navigate(`/builder/${agent.id}`))}
                      >
                        <div className="flex items-center gap-5">
                          <div className="h-14 w-14 rounded-xl bg-muted/30 flex items-center justify-center text-title-lg group-hover:scale-110 group-hover:rotate-6 transition-all duration-200 shadow-nexus-sm">
                            {agent.avatar_emoji || ''}
                          </div>
                          <div>
                            <p className="text-title-sm font-bold text-foreground group-hover:text-primary transition-colors line-clamp-1">
                              {agent.name}
                            </p>
                            <div className="flex items-center gap-2 mt-1">
                              <Badge
                                variant="outline"
                                className="text-meta font-bold uppercase tracking-tighter border-primary/20 text-primary"
                              >
                                {agent.model?.split('-')[0]}
                              </Badge>
                              <span className="h-1 w-1 rounded-full bg-muted-foreground/30" />
                              <span className="text-meta font-bold text-muted-foreground uppercase tracking-widest">
                                Active
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="h-10 w-10 rounded-xl flex items-center justify-center text-muted-foreground group-hover:text-primary group-hover:bg-primary/10 transition-all duration-200">
                          <ChevronRight className="h-5 w-5" />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Real-time Activity Widget Elevated */}
                <div className="bg-card/30 border border-border/40 p-8 rounded-xl flex flex-col shadow-nexus-sm shadow-primary/[0.02] hover:shadow-nexus-sm hover:shadow-primary/[0.04] transition-all duration-200">
                  <div className="flex items-center justify-between mb-8">
                    <div className="flex items-center gap-4">
                      <div className="h-12 w-12 rounded-xl bg-nexus-emerald/10 flex items-center justify-center">
                        <Radio className="h-6 w-6 text-nexus-emerald animate-pulse" />
                      </div>
                      <h2 className="text-title font-heading font-bold text-foreground tracking-tight">
                        Live Telemetria
                      </h2>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => navigate('/monitoring')}
                      className="text-meta font-bold h-8 px-4 rounded-xl hover:bg-nexus-emerald/10 tracking-widest uppercase"
                    >
                      Logs
                    </Button>
                  </div>
                  <div className="space-y-4 flex-1">
                    {recentTraces.slice(0, 4).map((trace) => (
                      <div
                        key={trace.id}
                        className="flex items-center justify-between p-5 rounded-xl bg-card border border-border/40 hover:border-nexus-emerald/40 hover:bg-background/80 hover:shadow-nexus-sm transition-all duration-200 cursor-pointer group"
                        onClick={() => navigate('/monitoring')}
                      >
                        <div className="flex items-center gap-5 min-w-0">
                          <div
                            className={cn(
                              'h-3 w-3 rounded-full shrink-0',
                              trace.level === 'error'
                                ? 'bg-destructive shadow-[0_0_12px_rgba(239,68,68,0.6)]'
                                : 'bg-nexus-emerald shadow-[0_0_12px_rgba(16,185,129,0.6)]',
                            )}
                          />
                          <div className="min-w-0">
                            <p className="text-title-sm font-bold text-foreground group-hover:text-nexus-emerald transition-colors truncate">
                              {trace.event}
                            </p>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-meta font-bold text-muted-foreground uppercase tracking-widest">
                                {new Date(trace.created_at).toLocaleTimeString('pt-BR')}
                              </span>
                              <span className="h-1 w-1 rounded-full bg-muted-foreground/30" />
                              <Badge
                                variant="outline"
                                className="text-meta font-bold uppercase tracking-tighter border-nexus-emerald/20 text-nexus-emerald"
                              >
                                Verified
                              </Badge>
                            </div>
                          </div>
                        </div>
                        {trace.latency_ms && (
                          <span className="text-meta font-bold text-muted-foreground bg-muted px-2.5 py-1 rounded-lg border border-border/40">
                            {trace.latency_ms}ms
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-8">
              <div className="bg-card/30 border border-border/40 p-10 rounded-xl shadow-nexus-sm shadow-primary/[0.02]">
                <div className="flex items-center gap-4 mb-8">
                  <div className="h-12 w-12 rounded-xl bg-nexus-purple/10 flex items-center justify-center">
                    <Activity className="h-6 w-6 text-nexus-purple" />
                  </div>
                  <h2 className="text-title-lg font-heading font-bold text-foreground tracking-tight">
                    Fluxo de Eventos
                  </h2>
                </div>
                <ActivityFeed />
              </div>

              <div className="bg-card/30 border border-border/40 p-10 rounded-xl shadow-nexus-sm shadow-primary/[0.02]">
                <div className="flex items-center gap-4 mb-8">
                  <div className="h-12 w-12 rounded-xl bg-nexus-cyan/10 flex items-center justify-center">
                    <Target className="h-6 w-6 text-nexus-cyan" />
                  </div>
                  <h2 className="text-title-lg font-heading font-bold text-foreground tracking-tight">
                    Análises do assistente
                  </h2>
                </div>
                <DashboardInsight
                  agents={agents}
                  usageStats={usageStats}
                  recentTraces={recentTraces}
                />
              </div>

              <DashboardAlerts />
            </div>
          </div>

          <AutomationOverviewWidget />
        </>
      )}
    </div>
  );
}
