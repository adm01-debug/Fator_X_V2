import { MetricCard } from '@/components/shared/MetricCard';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  DollarSign,
  Hash,
  Loader2,
  BarChart3,
  Plus,
  Trash2,
  Wallet,
  AlertTriangle,
} from 'lucide-react';
import { useState } from 'react';
import { DailyUsagePanel } from '@/components/billing/DailyUsagePanel';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getWorkspaceId } from '@/lib/agentService';
import {
  getAgentUsage,
  listBudgets,
  createBudget,
  deleteBudget,
  getUsageRecords,
  getModelPricing,
} from '@/services/billingService';
import { LightBarChart } from '@/components/charts';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { RealTimeCostStream } from '@/components/billing/RealTimeCostStream';
import { CostOptimizationPanel } from '@/components/billing/CostOptimizationPanel';
import { CostCalculatorPanel } from '@/components/billing/CostCalculatorPanel';
import { toast } from 'sonner';

export default function BillingPage() {
  const queryClient = useQueryClient();
  const [newBudgetOpen, setNewBudgetOpen] = useState(false);
  const [budgetName, setBudgetName] = useState('');
  const [budgetLimit, setBudgetLimit] = useState('100');
  const [saving, setSaving] = useState(false);

  const { data: usageResult, isLoading } = useQuery({
    queryKey: ['agent_usage'],
    queryFn: () => getAgentUsage(30),
  });
  const usage = usageResult?.data ?? [];
  const usageTruncada = (usageResult?.total ?? 0) > usage.length;

  const { data: budgetsResult, isLoading: loadingBudgets } = useQuery({
    queryKey: ['budgets'],
    queryFn: () => listBudgets(),
  });
  const budgets = budgetsResult?.data ?? [];
  const budgetsTruncados = (budgetsResult?.total ?? 0) > budgets.length;

  const { data: usageRecords = [] } = useQuery({
    queryKey: ['usage_records'],
    queryFn: () => getUsageRecords(50),
  });

  // `usage_records_cost_safe` devolve cost_usd NULL para quem não é admin do
  // workspace — nesse caso o custo por registro não é exibido.
  const costMasked = usageRecords.length > 0 && usageRecords.every((r) => r.cost_usd == null);

  const totals = usage.reduce(
    (acc, u) => ({
      cost: acc.cost + Number(u.total_cost_usd || 0),
      tokensIn: acc.tokensIn + (u.tokens_input || 0),
      tokensOut: acc.tokensOut + (u.tokens_output || 0),
      requests: acc.requests + (u.requests || 0),
      errors: acc.errors + (u.error_count || 0),
    }),
    { cost: 0, tokensIn: 0, tokensOut: 0, requests: 0, errors: 0 },
  );

  const chartData = usage.map((u) => ({
    date: new Date(u.date).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
    cost: Number(u.total_cost_usd || 0),
  }));

  const handleCreateBudget = async () => {
    if (!budgetName.trim()) {
      toast.error('Nome é obrigatório');
      return;
    }
    setSaving(true);
    try {
      const wsId = await getWorkspaceId();
      await createBudget(wsId, budgetName.trim(), parseFloat(budgetLimit) || 100);
      toast.success('Orçamento criado!');
      setNewBudgetOpen(false);
      setBudgetName('');
      queryClient.invalidateQueries({ queryKey: ['budgets'] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro inesperado');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBudget = async (id: string) => {
    try {
      await deleteBudget(id);
      toast.success('Orçamento removido');
      queryClient.invalidateQueries({ queryKey: ['budgets'] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro inesperado');
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-8 max-w-[1400px] mx-auto animate-page-enter">
      {/* Billing Industrial Header */}
      <div className="bg-gradient-to-br from-card to-card/50 border border-border/40 p-4 md:p-6 rounded-[2.5rem] shadow-nexus-xl shadow-primary/5 relative overflow-hidden group">
        <div className="absolute top-0 right-0 w-96 h-96 bg-primary/[0.04] rounded-full blur-[100px] -translate-y-1/2 translate-x-1/2 pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8 relative">
          <div className="flex items-center gap-7">
            <div className="h-12 w-12 rounded-3xl bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center border border-primary/20 shadow-nexus-2xl shadow-primary/10 group-hover:scale-105 transition-transform duration-500">
              <Wallet className="h-4 w-4" className="h-11 w-11 text-primary animate-pulse" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-3">
                <h1 className="text-4xl font-heading font-bold text-foreground tracking-tight sm:text-5xl">
                  Billing & Usage
                </h1>
                <Badge className="bg-primary/10 text-primary border-none font-bold px-3 py-1 rounded-full text-meta tracking-widest uppercase">
                  FinOps Hub
                </Badge>
              </div>
              <p className="text-title-sm text-muted-foreground max-w-xl font-medium leading-relaxed">
                Gestão centralizada de orçamentos e consumo de tokens. Monitore custos em tempo real
                e configure limites operacionais.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <Button
              className="h-12 px-8 rounded-2xl font-bold nexus-gradient-bg text-primary-foreground shadow-nexus-xl shadow-primary/20"
              asChild
            >
              <a href="/cost-optimizer">Otimizar Custos →</a>
            </Button>
          </div>
        </div>
      </div>

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList>
          <TabsTrigger value="overview">Visão geral</TabsTrigger>
          <TabsTrigger value="optimization">💡 Otimização</TabsTrigger>
          <TabsTrigger value="calculator">🧮 Calculadora</TabsTrigger>
          <TabsTrigger value="stream">Stream ao vivo</TabsTrigger>
          <TabsTrigger value="budgets">Orçamentos</TabsTrigger>
          <TabsTrigger value="records">Registros de uso</TabsTrigger>
          <TabsTrigger value="pricing">Preços por modelo</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          {isLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-4 w-4" className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : usage.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <BarChart3 className="h-4 w-4" className="h-12 w-12 text-muted-foreground mb-4" />
              <h2 className="text-title-sm font-semibold text-foreground mb-1">Sem dados de uso</h2>
              <p className="text-body-sm text-muted-foreground">
                Dados de uso aparecerão após o primeiro agente ativo.
              </p>
            </div>
          ) : (
            <>
              {usageTruncada && (
                <p className="text-meta text-muted-foreground mb-3">
                  Uso acima de {usage.length} registros no período — os totais abaixo são parciais.
                </p>
              )}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <MetricCard className="h-4 w-4"
                  title="Custo total (30d)"
                  value={`$${totals.cost.toFixed(2)}`}
                  icon={DollarSign}
                />
                <MetricCard className="h-4 w-4" title="Requests" value={totals.requests.toLocaleString()} icon={Hash} />
                <MetricCard className="h-4 w-4"
                  title="Tokens entrada"
                  value={`${(totals.tokensIn / 1000).toFixed(0)}k`}
                  icon={Hash}
                />
                <MetricCard className="h-4 w-4"
                  title="Tokens saída"
                  value={`${(totals.tokensOut / 1000).toFixed(0)}k`}
                  icon={Hash}
                />
              </div>
              <div className="nexus-card">
                <h3 className="text-body-sm font-heading font-semibold text-foreground mb-4">
                  Custo diário (últimos 30 dias)
                </h3>
                <LightBarChart
                  data={chartData}
                  xKey="date"
                  height={250}
                  yFormatter={(v) => `$${v}`}
                  tooltipFormatter={(v) => `$${v.toFixed(2)}`}
                  series={[
                    { dataKey: 'cost', name: 'Custo', color: 'hsl(var(--primary))', radius: 4 },
                  ]}
                />
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="optimization">
          <CostOptimizationPanel className="h-4 w-4" />
        </TabsContent>

        <TabsContent value="calculator">
          <CostCalculatorPanel className="h-4 w-4" />
        </TabsContent>

        <TabsContent value="stream">
          <RealTimeCostStream className="h-4 w-4" />
        </TabsContent>

        <TabsContent value="budgets">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-body-sm font-heading font-semibold text-foreground">Orçamentos</h3>
            <Dialog open={newBudgetOpen} onOpenChange={setNewBudgetOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5 text-meta">
                  <Plus className="h-4 w-4" className="h-3 w-3" /> Novo orçamento
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[400px]">
                <DialogHeader>
                  <DialogTitle>Novo Orçamento</DialogTitle>
                </DialogHeader>
                <div className="space-y-3 mt-2">
                  <div className="space-y-1">
                    <Label className="text-meta">Nome *</Label>
                    <Input
                      value={budgetName}
                      onChange={(e) => setBudgetName(e.target.value)}
                      className="bg-secondary/50"
                      placeholder="Ex: Mensal Produção"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-meta">Limite (USD)</Label>
                    <Input
                      type="number"
                      value={budgetLimit}
                      onChange={(e) => setBudgetLimit(e.target.value)}
                      className="bg-secondary/50"
                    />
                  </div>
                  <Button
                    onClick={handleCreateBudget}
                    disabled={saving}
                    className="w-full nexus-gradient-bg text-primary-foreground"
                  >
                    {saving && <Loader2 className="h-4 w-4" className="h-4 w-4 animate-spin mr-2" />} Criar
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>

          {loadingBudgets ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-4 w-4" className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : budgets.length === 0 ? (
            <div className="text-center py-12">
              <Wallet className="h-4 w-4" className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-meta text-muted-foreground">Nenhum orçamento configurado</p>
            </div>
          ) : (
            <>
              {budgetsTruncados && (
                <p className="text-meta text-muted-foreground mb-3">
                  Mostrando {budgets.length} de {budgetsResult?.total} orçamentos.
                </p>
              )}
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {budgets.map((b) => {
                  const pct = b.limit_usd > 0 ? ((b.current_usd ?? 0) / b.limit_usd) * 100 : 0;
                  const overThreshold = pct >= (b.alert_threshold ?? 80) * 100;
                  return (
                    <div key={b.id} className="nexus-card group">
                      <div className="flex items-center justify-between mb-3">
                        <div>
                          <h4 className="text-body-sm font-semibold text-foreground">{b.name}</h4>
                          <p className="text-meta text-muted-foreground">
                            {b.period} • {b.is_active ? 'Ativo' : 'Inativo'}
                          </p>
                        </div>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 w-6 p-0 opacity-0 group-hover:opacity-100"
                            >
                              <Trash2 className="h-4 w-4" className="h-3 w-3 text-destructive" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Remover orçamento?</AlertDialogTitle>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancelar</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => handleDeleteBudget(b.id)}
                                className="bg-destructive text-destructive-foreground"
                              >
                                Remover
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                      <div className="flex items-baseline gap-1 mb-2">
                        <span className="text-xl font-heading font-bold text-foreground">
                          ${(b.current_usd ?? 0).toFixed(2)}
                        </span>
                        <span className="text-meta text-muted-foreground">
                          / ${b.limit_usd.toFixed(2)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-secondary overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${pct > 90 ? 'bg-destructive' : pct > 70 ? 'bg-nexus-amber' : 'bg-primary'}`}
                          style={{ width: `${Math.min(pct, 100)}%` }}
                        />
                      </div>
                      {overThreshold && (
                        <div className="flex items-center gap-1 mt-2 text-nexus-amber">
                          <AlertTriangle className="h-4 w-4" className="h-3 w-3" />
                          <span className="text-meta">Alerta: {pct.toFixed(0)}% do limite</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="records">
          <DailyUsagePanel className="h-4 w-4" />
          <h3 className="text-body-sm font-heading font-semibold text-foreground mb-4">
            Registros de uso recentes
          </h3>
          {costMasked && (
            <p className="text-meta text-muted-foreground mb-3">
              Custo por registro visível apenas para admins do workspace.
            </p>
          )}
          {usageRecords.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-meta text-muted-foreground">Nenhum registro encontrado</p>
            </div>
          ) : (
            <div className="nexus-card overflow-hidden p-0">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border/50 text-meta text-muted-foreground uppercase tracking-wider">
                    <th className="text-left px-4 py-2 font-medium">Tipo</th>
                    <th className="text-left px-4 py-2 font-medium">Tokens</th>
                    <th className="text-left px-4 py-2 font-medium">Custo</th>
                    <th className="text-left px-4 py-2 font-medium">Data</th>
                  </tr>
                </thead>
                <tbody>
                  {usageRecords.map((r) => (
                    <tr
                      key={r.id}
                      className="border-b border-border/30 hover:bg-secondary/30 transition-colors"
                    >
                      <td className="px-4 py-2">
                        <Badge variant="outline" className="text-meta">
                          {r.record_type}
                        </Badge>
                      </td>
                      <td className="px-4 py-2 text-meta text-foreground">
                        {(r.tokens ?? 0).toLocaleString()}
                      </td>
                      <td className="px-4 py-2 text-meta text-foreground">
                        {r.cost_usd == null ? '—' : `$${Number(r.cost_usd).toFixed(4)}`}
                      </td>
                      <td className="px-4 py-2 text-meta text-muted-foreground">
                        {r.created_at ? new Date(r.created_at).toLocaleString('pt-BR') : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="pricing">
          <PricingTable className="h-4 w-4" />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function PricingTable() {
  const { data: pricingResult, isLoading } = useQuery({
    queryKey: ['model_pricing'],
    queryFn: () => getModelPricing(),
  });
  const pricing = pricingResult?.data ?? [];

  if (isLoading)
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-4 w-4" className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );

  return (
    <div className="nexus-card overflow-x-auto">
      <table className="w-full text-meta">
        <thead>
          <tr className="border-b border-border/50 text-muted-foreground">
            <th className="text-left p-3 font-medium">Modelo</th>
            <th className="text-right p-3 font-medium">Input ($/1K tokens)</th>
            <th className="text-right p-3 font-medium">Output ($/1K tokens)</th>
            <th className="text-right p-3 font-medium">Custo estimado / 1M tokens</th>
          </tr>
        </thead>
        <tbody>
          {pricing.map((p) => (
            <tr key={p.id} className="border-b border-border/20 hover:bg-secondary/30">
              <td className="p-3 font-mono text-foreground">{String(p.model_pattern)}</td>
              <td className="p-3 text-right text-foreground">
                ${Number(p.input_cost_per_1k).toFixed(6)}
              </td>
              <td className="p-3 text-right text-foreground">
                ${Number(p.output_cost_per_1k).toFixed(6)}
              </td>
              <td className="p-3 text-right text-muted-foreground">
                ${((Number(p.input_cost_per_1k) + Number(p.output_cost_per_1k)) * 500).toFixed(2)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
