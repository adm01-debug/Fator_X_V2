import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  TrendingDown,
  Zap,
  ArrowDown,
  PieChart,
  Wallet,
  ShieldCheck,
  Sparkles,
  AlertCircle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getWorkspaceId } from '@/lib/agentService';
import { budgetService } from '@/services/budgetService';
import {
  listAlerts,
  countActiveAlerts,
  runDetectionNow,
  recomputeBaselines,
  acknowledgeAlert,
} from '@/services/costAnomalyService';
import { fetchAgentDailyMetrics } from '@/services/agentDailyMetricsService';

const fmtUsd = (v: number) => `$${v.toFixed(2)}`;

interface MetricCardProps {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  subLabel?: string;
  color?: string;
}

/**
 * Antes esta pagina era inteiramente ficticia: gasto mensal fixo de
 * US$ 3.247,80, cinco recomendacoes inventadas, "Efficiency Score 7.2/10"
 * e distribuicao 62/24/14% por modelo. O botao "Deep Audit AI" so disparava
 * um toast e "Aplicar" idem. As fontes reais ja existiam: get_current_spend,
 * check_budget, cost_alerts + detect_cost_anomalies, agent_daily_metrics.
 */
export default function CostOptimizerPage() {
  const queryClient = useQueryClient();

  const workspaceQuery = useQuery({
    queryKey: ['cost_optimizer_workspace'],
    queryFn: () => getWorkspaceId(),
  });
  const workspaceId = workspaceQuery.data ?? null;

  const spendQuery = useQuery({
    queryKey: ['cost_optimizer_spend', workspaceId],
    queryFn: async () => {
      const [monthly, daily] = await Promise.all([
        budgetService.getCurrentSpend(workspaceId!, 'monthly'),
        budgetService.getCurrentSpend(workspaceId!, 'daily'),
      ]);
      return { monthly, daily };
    },
    enabled: !!workspaceId,
  });

  const budgetQuery = useQuery({
    queryKey: ['cost_optimizer_budget', workspaceId],
    queryFn: () => budgetService.checkBudget(workspaceId!),
    enabled: !!workspaceId,
  });

  const alertsQuery = useQuery({
    queryKey: ['cost_optimizer_alerts'],
    queryFn: () => listAlerts({ limit: 50 }),
  });

  // Card e "Alertas abertos" nao podem depender do corte em 50: countActiveAlerts
  // conta no banco (count exact, head only), sem puxar as linhas.
  const activeAlertsCountQuery = useQuery({
    queryKey: ['cost_optimizer_active_alerts_count'],
    queryFn: () => countActiveAlerts(),
  });

  const agentsQuery = useQuery({
    queryKey: ['cost_optimizer_agents'],
    queryFn: () => fetchAgentDailyMetrics({ days: 30 }),
  });

  const detectionMutation = useMutation({
    mutationFn: async () => {
      await recomputeBaselines();
      return runDetectionNow();
    },
    onSuccess: (res) => {
      toast.success(
        res.alerts_created > 0
          ? `${res.alerts_created} anomalia(s) de custo detectada(s)`
          : 'Auditoria concluída: nenhuma anomalia de custo encontrada',
      );
      queryClient.invalidateQueries({ queryKey: ['cost_optimizer_alerts'] });
      queryClient.invalidateQueries({ queryKey: ['cost_optimizer_active_alerts_count'] });
    },
    onError: (e: Error) => toast.error(`Auditoria falhou: ${e.message}`),
  });

  const ackMutation = useMutation({
    mutationFn: (alertId: string) => acknowledgeAlert(alertId),
    onSuccess: () => {
      toast.success('Alerta reconhecido');
      queryClient.invalidateQueries({ queryKey: ['cost_optimizer_alerts'] });
      queryClient.invalidateQueries({ queryKey: ['cost_optimizer_active_alerts_count'] });
    },
    onError: (e: Error) => toast.error(`Não foi possível reconhecer: ${e.message}`),
  });

  const monthlySpend = spendQuery.data?.monthly ?? 0;
  const dailySpend = spendQuery.data?.daily ?? 0;
  const budget = budgetQuery.data;

  const openAlerts = useMemo(
    () => (alertsQuery.data ?? []).filter((a) => !a.acknowledged_at),
    [alertsQuery.data],
  );

  const activeAlertsCount = activeAlertsCountQuery.data ?? openAlerts.length;
  // Os 50 mais recentes podem nao cobrir todos os alertas ativos; se o total
  // no banco exceder o que foi listado, o card esta mostrando um recorte.
  const alertsTruncated = activeAlertsCount > openAlerts.length;

  const byAgent = useMemo(() => {
    const map = new Map<
      string,
      { name: string; cost: number; executions: number; errors: number }
    >();
    for (const row of agentsQuery.data ?? []) {
      const cur = map.get(row.agent_id) ?? {
        name: row.agent_name,
        cost: 0,
        executions: 0,
        errors: 0,
      };
      cur.cost += row.total_cost_usd;
      cur.executions += row.executions;
      cur.errors += row.errors;
      map.set(row.agent_id, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.cost - a.cost);
  }, [agentsQuery.data]);

  const totalAgentCost = byAgent.reduce((s, a) => s + a.cost, 0);

  const monthlyPct = budget?.monthly_limit
    ? Math.min(100, ((budget.monthly_spend ?? monthlySpend) / budget.monthly_limit) * 100)
    : 0;
  const dailyPct = budget?.daily_limit
    ? Math.min(100, ((budget.daily_spend ?? dailySpend) / budget.daily_limit) * 100)
    : 0;

  const loading =
    spendQuery.isLoading || budgetQuery.isLoading || alertsQuery.isLoading || agentsQuery.isLoading;
  const hasError = spendQuery.isError || budgetQuery.isError || alertsQuery.isError;
  const errorMessage =
    (spendQuery.error as Error)?.message ||
    (budgetQuery.error as Error)?.message ||
    (alertsQuery.error as Error)?.message ||
    '';

  const refreshAll = () => {
    spendQuery.refetch();
    budgetQuery.refetch();
    alertsQuery.refetch();
    activeAlertsCountQuery.refetch();
    agentsQuery.refetch();
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-8 max-w-[1440px] mx-auto animate-page-enter">
      <div className="bg-gradient-to-br from-card to-card/50 border border-border/40 p-10 rounded-[2.5rem] shadow-nexus-xl shadow-nexus-emerald/5 relative overflow-hidden group">
        <div className="absolute top-0 right-0 w-96 h-96 bg-nexus-emerald/[0.04] rounded-full blur-[100px] -translate-y-1/2 translate-x-1/2 pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8 relative">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-7 min-w-0">
            <div className="hidden shrink-0 sm:flex h-20 w-20 rounded-3xl bg-gradient-to-br from-nexus-emerald/20 to-nexus-emerald/5 flex items-center justify-center border border-nexus-emerald/20 shadow-nexus-2xl shadow-nexus-emerald/10 group-hover:scale-105 transition-transform duration-500">
              <TrendingDown className="h-11 w-11 text-nexus-emerald animate-float" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-3">
                <h1 className="text-4xl font-heading font-black text-foreground tracking-tight sm:text-5xl">
                  Cost Optimizer
                </h1>
                <Badge className="bg-nexus-emerald/10 text-nexus-emerald border-none font-black px-3 py-1 rounded-full text-meta tracking-widest uppercase">
                  FinOps
                </Badge>
              </div>
              <p className="text-title-sm text-muted-foreground max-w-xl font-medium leading-relaxed">
                Gasto real do workspace, orçamento vigente, anomalias detectáveis e custo por agente
                dos últimos 30 dias.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              className="h-12 px-6 rounded-2xl font-bold gap-2"
              onClick={refreshAll}
              disabled={loading}
              size="xs"
            >
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} /> Atualizar
            </Button>
            <Button
              className="h-12 px-8 rounded-2xl font-bold text-primary-foreground shadow-nexus-xl shadow-primary/20"
              onClick={() => detectionMutation.mutate()}
              disabled={detectionMutation.isPending}
            >
              {detectionMutation.isPending ? (
                <Loader2 className="h-5 w-5 mr-2 animate-spin" />
              ) : (
                <Sparkles className="h-5 w-5 mr-2" />
              )}
              Rodar detecção de anomalias
            </Button>
          </div>
        </div>
      </div>

      {hasError && (
        <Card className="border-destructive/40">
          <CardContent className="pt-6 flex items-start gap-3 text-destructive">
            <AlertCircle className="h-5 w-5 mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">Não foi possível carregar os dados de custo</p>
              <p className="text-body-sm text-muted-foreground">{errorMessage}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {budget && !budget.configured && (
        <Card className="border-nexus-amber/40">
          <CardContent className="pt-6 text-body-sm text-muted-foreground">
            Nenhum orçamento configurado para este workspace. Defina limites em Configurações →
            Orçamento para que o bloqueio automático passe a valer.
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <FinOpsMetricCard
          label="Gasto mensal"
          value={loading ? '...' : fmtUsd(monthlySpend)}
          icon={Wallet}
          subLabel="Mês corrente (get_current_spend)"
        />
        <FinOpsMetricCard
          label="Gasto diário"
          value={loading ? '...' : fmtUsd(dailySpend)}
          icon={ArrowDown}
          subLabel="Dia corrente"
          color="text-nexus-emerald"
        />
        <FinOpsMetricCard
          label="Alertas abertos"
          value={loading ? '...' : String(activeAlertsCount)}
          icon={Zap}
          subLabel="Cost alerts não reconhecidos"
          color={activeAlertsCount > 0 ? 'text-nexus-rose' : 'text-foreground'}
        />
      </div>

      <div className="grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-8">
          <Card className="border-border/40 rounded-[2rem] overflow-hidden bg-card/50 backdrop-blur-xl shadow-nexus-sm">
            <CardHeader className="p-8 border-b bg-muted/20 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-xl font-bold flex items-center gap-3">
                  <AlertCircle className="h-5 w-5 text-nexus-amber" /> Anomalias de custo
                </CardTitle>
                <CardDescription className="text-meta uppercase tracking-widest font-black mt-1">
                  Geradas por detect_cost_anomalies sobre cost_baselines
                </CardDescription>
              </div>
              <Badge variant="outline" className="border-border/60">
                {activeAlertsCount} abertos
              </Badge>
            </CardHeader>
            <CardContent className="p-0">
              {alertsTruncated && (
                <p className="px-8 pt-4 text-meta text-muted-foreground">
                  Mostrando os {openAlerts.length} mais recentes de {activeAlertsCount} alertas
                  abertos.{' '}
                  <Link
                    to="/observability/cost-anomalies"
                    className="underline underline-offset-2 hover:text-foreground"
                  >
                    Ver todos
                  </Link>
                </p>
              )}
              {alertsQuery.isLoading ? (
                <div className="flex justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : openAlerts.length === 0 ? (
                <p className="text-body-sm text-muted-foreground text-center py-12">
                  Nenhuma anomalia aberta.{' '}
                  {alertsQuery.data?.length
                    ? `${alertsQuery.data.length} alerta(s) já reconhecido(s).`
                    : 'Rode a detecção para avaliar o período atual.'}
                </p>
              ) : (
                <div className="divide-y divide-border/40">
                  {openAlerts.map((a) => (
                    <div key={a.id} className="p-8 flex items-start justify-between gap-6">
                      <div className="space-y-2 flex-1">
                        <div className="flex items-center gap-3">
                          <Badge
                            variant="secondary"
                            className="text-[9px] font-black h-5 uppercase"
                          >
                            {a.severity}
                          </Badge>
                          <h4 className="text-title-sm font-bold text-foreground">
                            {a.scope_label ?? (a.scope === 'workspace' ? 'Workspace' : a.scope)}
                          </h4>
                          <Badge variant="outline" className="text-[9px] uppercase">
                            {a.scope}
                          </Badge>
                        </div>
                        <p className="text-meta text-muted-foreground">
                          Custo observado {fmtUsd(a.observed_cost_usd)} · baseline{' '}
                          {fmtUsd(a.baseline_cost_usd)} · z-score {a.z_score.toFixed(2)}
                        </p>
                        <p className="text-meta text-muted-foreground">
                          Disparado em {new Date(a.triggered_at).toLocaleString('pt-BR')}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => ackMutation.mutate(a.id)}
                        disabled={ackMutation.isPending}
                      >
                        <ShieldCheck className="h-4 w-4 mr-1" /> Reconhecer
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-border/40 rounded-[2rem] overflow-hidden bg-card/50 backdrop-blur-xl shadow-nexus-sm">
            <CardHeader className="p-8 border-b bg-muted/20">
              <CardTitle className="text-xl font-bold">Custo por agente</CardTitle>
              <CardDescription className="text-meta uppercase tracking-widest font-black mt-1">
                agent_daily_metrics · últimos 30 dias
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {agentsQuery.isLoading ? (
                <div className="flex justify-center py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : byAgent.length === 0 ? (
                <p className="text-body-sm text-muted-foreground text-center py-12">
                  Sem execuções registradas nos últimos 30 dias.
                </p>
              ) : (
                <div className="divide-y divide-border/40">
                  {byAgent.slice(0, 10).map((a) => {
                    const pct = totalAgentCost > 0 ? (a.cost / totalAgentCost) * 100 : 0;
                    return (
                      <div key={a.name} className="p-6 space-y-2">
                        <div className="flex justify-between text-body-sm font-bold">
                          <span className="text-foreground truncate">{a.name}</span>
                          <span className="text-muted-foreground shrink-0 ml-3">
                            {fmtUsd(a.cost)} · {pct.toFixed(1)}%
                          </span>
                        </div>
                        <Progress value={pct} className="h-1.5" />
                        <p className="text-meta text-muted-foreground">
                          {a.executions.toLocaleString('pt-BR')} execuções ·{' '}
                          {a.errors.toLocaleString('pt-BR')} erros
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-8">
          <Card className="border-border/40 rounded-[2.5rem] bg-card/50 backdrop-blur-xl">
            <CardHeader className="p-8 border-b">
              <CardTitle className="text-title-sm font-bold flex items-center gap-2">
                <PieChart className="h-5 w-5 text-primary" /> Orçamento
              </CardTitle>
            </CardHeader>
            <CardContent className="p-8 space-y-6">
              <div className="space-y-2">
                <div className="flex justify-between text-meta font-bold">
                  <span className="text-muted-foreground">Mensal</span>
                  <span>
                    {budget?.monthly_limit != null
                      ? `${fmtUsd(budget.monthly_spend ?? monthlySpend)} / ${fmtUsd(budget.monthly_limit)}`
                      : 'sem limite'}
                  </span>
                </div>
                <Progress value={monthlyPct} className="h-1.5" />
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-meta font-bold">
                  <span className="text-muted-foreground">Diário</span>
                  <span>
                    {budget?.daily_limit != null
                      ? `${fmtUsd(budget.daily_spend ?? dailySpend)} / ${fmtUsd(budget.daily_limit)}`
                      : 'sem limite'}
                  </span>
                </div>
                <Progress value={dailyPct} className="h-1.5" />
              </div>
              {budget?.configured && (
                <div className="pt-2 space-y-1 text-meta text-muted-foreground">
                  <p>Bloqueio rígido: {budget.hard_stop ? 'ativo' : 'desligado'}</p>
                  <p>Limiar de aviso: {budget.soft_threshold_pct ?? 80}%</p>
                  <p>
                    Estado atual:{' '}
                    {budget.allowed
                      ? 'permitido'
                      : `bloqueado — ${budget.reason ?? 'limite atingido'}`}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-border/40 rounded-[2.5rem] bg-card/50 backdrop-blur-xl">
            <CardHeader className="p-8 border-b">
              <CardTitle className="text-title-sm font-bold">Distribuição</CardTitle>
            </CardHeader>
            <CardContent className="p-8 space-y-4">
              {byAgent.length === 0 ? (
                <p className="text-meta text-muted-foreground">Sem dados de execução no período.</p>
              ) : (
                byAgent.slice(0, 5).map((a) => (
                  <div key={a.name} className="space-y-2">
                    <div className="flex justify-between text-meta font-bold">
                      <span className="text-muted-foreground truncate">{a.name}</span>
                      <span>
                        {totalAgentCost > 0 ? ((a.cost / totalAgentCost) * 100).toFixed(0) : 0}%
                      </span>
                    </div>
                    <Progress
                      value={totalAgentCost > 0 ? (a.cost / totalAgentCost) * 100 : 0}
                      className="h-1.5"
                    />
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function FinOpsMetricCard({
  label,
  value,
  icon: Icon,
  subLabel,
  color = 'text-foreground',
}: MetricCardProps) {
  return (
    <Card className="bg-card/50 border-border/40 rounded-[2.5rem] p-8 shadow-nexus-sm group hover:border-primary/20 transition-all">
      <div className="flex items-start justify-between mb-5">
        <div className="h-12 w-12 rounded-2xl bg-secondary flex items-center justify-center border border-border/20 group-hover:scale-110 transition-transform duration-500">
          <Icon className="h-6 w-6 text-primary" />
        </div>
      </div>
      <p className="text-4xl font-black tracking-tighter mb-2 truncate">
        <span className={color}>{value}</span>
      </p>
      <p className="text-meta font-black uppercase text-muted-foreground tracking-widest">
        {label}
      </p>
      {subLabel && <p className="text-meta text-muted-foreground mt-1">{subLabel}</p>}
    </Card>
  );
}
