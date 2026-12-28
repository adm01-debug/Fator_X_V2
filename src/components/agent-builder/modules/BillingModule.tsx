import { useEffect, useMemo, useState } from 'react';
import { SectionTitle, SliderField, InputField, ToggleField, ProgressBar } from '../ui';
import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { LightBarChart, LightLineChart, LightAreaChart } from '@/components/charts';
import { useBillingData } from '@/hooks/useBillingData';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  listPricedModels,
  USD_TO_BRL,
  USD_TO_BRL_LABEL,
  estimateTokens,
  getModelPrice,
  costFromTokens,
  type ModelPrice,
  type PricedModel,
} from '@/lib/llmPricing';
import type { AgentConfig } from '@/types/agentTypes';
import { Calculator, TrendingDown, Zap, Check } from 'lucide-react';

// Real data from Supabase via useBillingData hook — no more mocks!

const COST_CATEGORIES = [
  { key: 'llm', label: '🧠 LLM Tokens', color: 'hsl(var(--nexus-blue))' },
  { key: 'embedding', label: '🔢 Embeddings', color: 'hsl(var(--nexus-green))' },
  { key: 'tools', label: '🔧 Tool Calls', color: 'hsl(var(--nexus-yellow))' },
  { key: 'storage', label: '💾 Storage', color: 'hsl(var(--nexus-purple))' },
];

// Classes Tailwind estaticas por cor: uma classe arbitraria montada via
// interpolacao de variavel nao e resolvivel pelo scanner do Tailwind e
// quebra o build com minificadores mais estritos (lightningcss/vite 8+).
const SUMMARY_CARD_COLOR_CLASS: Record<string, string> = {
  'nexus-blue': 'text-[hsl(var(--nexus-blue))]',
  'nexus-green': 'text-[hsl(var(--nexus-green))]',
  'nexus-yellow': 'text-[hsl(var(--nexus-yellow))]',
  'nexus-purple': 'text-[hsl(var(--nexus-purple))]',
};

export function BillingModule() {
  const { agent, updateAgent } = useAgentBuilderStore();
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const billing = useBillingData(agent.id);
  const [simInput, setSimInput] = useState('Olá, preciso de ajuda com meu pedido número 12345.');
  const [simMaxTokens, setSimMaxTokens] = useState(1000);

  // Traffic simulation states
  const [dailyInteractions, setDailyInteractions] = useState(340);
  const [monthlyGrowth, setMonthlyGrowth] = useState(10);

  const totalWeek = billing.totalWeek;
  const avgDaily = billing.avgDaily;
  const projectedMonth = billing.projectedMonth;
  // Enquanto carrega ou se a leitura falhou, não há medição: mostrar $0.00 mentiria.
  const usd = (valor: number, casas: number) =>
    billing.loading || billing.error ? '—' : `$${valor.toFixed(casas)}`;
  const budgetUsed = agent.monthly_budget ? (projectedMonth / agent.monthly_budget) * 100 : 0;

  // Preço vem de `model_pricing` (etapa 125). Antes vinha de uma tabela fixa no
  // front com modelos que o sistema não usa — custo projetado errado na tela.
  const [pricedModels, setPricedModels] = useState<Array<ModelPrice | PricedModel> | null>(null);
  useEffect(() => {
    let ativo = true;
    listPricedModels()
      .then((rows) => {
        if (ativo) setPricedModels(rows);
      })
      .catch(() => {
        if (ativo) setPricedModels([]);
      });
    return () => {
      ativo = false;
    };
  }, []);

  const currentModelPrice = useMemo(() => {
    const doBanco = pricedModels?.find((p) => p.model === agent.model);
    return doBanco ?? getModelPrice(agent.model);
  }, [pricedModels, agent.model]);

  const simulation = useMemo(() => {
    const inputTokens = estimateTokens(simInput);
    const outputTokens = Math.max(100, Math.floor(simMaxTokens * 0.6));
    return (pricedModels ?? [])
      .map((p) => {
        const costUsd = costFromTokens(p, inputTokens, outputTokens);
        return {
          ...p,
          inputTokens,
          outputTokens,
          costUsd,
          costBrl: costUsd * USD_TO_BRL,
          precificado: Number.isFinite(costUsd),
        };
      })
      .sort((a, b) => a.costUsd - b.costUsd);
  }, [pricedModels, simInput, simMaxTokens]);

  // Sem preço em `model_pricing` a projeção inteira é desconhecida: melhor não
  // mostrar número do que mostrar custo inventado.
  const trafficProjection = useMemo(() => {
    const inputTokens = estimateTokens(simInput);
    const outputTokens = Math.max(100, Math.floor(simMaxTokens * 0.6));
    const costPerInteraction = costFromTokens(currentModelPrice, inputTokens, outputTokens);
    if (!Number.isFinite(costPerInteraction)) return [];

    const projection = [];
    let currentTraffic = dailyInteractions * 30;

    for (let i = 1; i <= 3; i++) {
      const monthlyCost = currentTraffic * costPerInteraction;
      projection.push({
        month: `Mês ${i}`,
        cost: monthlyCost,
        traffic: Math.round(currentTraffic),
      });
      currentTraffic *= 1 + monthlyGrowth / 100;
    }
    return projection;
  }, [dailyInteractions, monthlyGrowth, currentModelPrice, simInput, simMaxTokens]);

  const idealModel = useMemo(() => {
    // Só recomenda modelo com preço cadastrado; sem preço não há comparação.
    const candidates = simulation.filter((s) => s.precificado && s.model !== agent.model);
    const bestValue = [...candidates].sort((a, b) => a.costUsd - b.costUsd)[0];
    return bestValue;
  }, [simulation, agent.model]);

  // Diferença entre o preço do modelo atual e o do recomendado no volume simulado.
  const economiaMensal =
    idealModel && trafficProjection.length > 0
      ? trafficProjection[0].cost - idealModel.costUsd * dailyInteractions * 30
      : 0;

  const cheapest = simulation.find((s) => s.precificado);
  const fastest = [...simulation].sort(
    (a, b) => (a.avg_latency_ms ?? 0) - (b.avg_latency_ms ?? 0),
  )[0];

  return (
    <div className="space-y-8">
      <SectionTitle
        icon="💰"
        title="Uso & Custos"
        subtitle="Dashboard de custos, budget e projeções"
      />

      {billing.error && (
        <QueryErrorState
          variant="inline"
          title="Não foi possível ler os custos"
          error={new Error(billing.error)}
        />
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Custo Semanal', value: usd(totalWeek, 2), color: 'nexus-blue' },
          { label: 'Média Diária', value: usd(avgDaily, 2), color: 'nexus-green' },
          {
            label: 'Projeção Mensal',
            value: usd(projectedMonth, 0),
            color: 'nexus-yellow',
          },
          {
            label: 'Interações/dia',
            value:
              billing.loading || billing.error
                ? '—'
                : billing.interactionsPerDay.toLocaleString('pt-BR'),
            color: 'nexus-purple',
          },
        ].map((c) => (
          <div key={c.label} className="rounded-xl border border-border bg-card p-4">
            <p className="text-meta text-muted-foreground">{c.label}</p>
            <p className={`text-2xl font-bold ${SUMMARY_CARD_COLOR_CLASS[c.color]}`}>{c.value}</p>
          </div>
        ))}
      </div>

      {/* Cost Breakdown Chart */}
      <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-body-sm font-semibold text-foreground">Breakdown de Custos</h3>
          <div className="flex gap-1">
            {(['daily', 'weekly', 'monthly'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1 rounded-md text-meta transition-all ${
                  period === p
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {p === 'daily' ? 'Diário' : p === 'weekly' ? 'Semanal' : 'Mensal'}
              </button>
            ))}
          </div>
        </div>
        <LightBarChart
          data={billing.dailyUsage}
          xKey="date"
          height={280}
          yFormatter={(v) => `$${v}`}
          showLegend
          series={[
            {
              dataKey: 'llm',
              name: 'LLM',
              color: 'hsl(var(--nexus-blue))',
              radius: 4,
              stackId: 'a',
            },
            {
              dataKey: 'embedding',
              name: 'Embedding',
              color: 'hsl(var(--nexus-green))',
              stackId: 'a',
            },
            { dataKey: 'tools', name: 'Tools', color: 'hsl(var(--nexus-yellow))', stackId: 'a' },
            {
              dataKey: 'storage',
              name: 'Storage',
              color: 'hsl(var(--nexus-purple))',
              stackId: 'a',
            },
          ]}
        />
      </div>

      {/* Category Breakdown */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {COST_CATEGORIES.map((cat) => {
          const total = billing.dailyUsage.reduce(
            (s: number, d) => s + (d[cat.key as keyof typeof d] as number),
            0,
          );
          const pct = totalWeek > 0 ? (total / totalWeek) * 100 : 0;
          return (
            <div key={cat.key} className="rounded-xl border border-border bg-card p-4 space-y-2">
              <p className="text-body-sm font-medium">{cat.label}</p>
              <p className="text-xl font-bold" style={{ color: cat.color }}>
                {usd(total, 2)}
              </p>
              <ProgressBar value={pct} max={100} color={cat.color} />
              <p className="text-meta text-muted-foreground">
                {totalWeek > 0 ? `${pct.toFixed(0)}% do total` : 'sem consumo na semana'}
              </p>
            </div>
          );
        })}
      </div>

      {/* Budget & Alerts */}
      <SectionTitle icon="🎯" title="Budget & Alertas" subtitle="Controle de gastos e limites" />
      <div className="rounded-xl border border-border bg-card p-6 space-y-4">
        {/* Etapa 196: nada aqui é gravado em `agents` (as colunas não existem) e nada
            aqui bloqueia chamada. O teto que bloqueia é o do workspace, aplicado por
            `check_budget` no llm-gateway. */}
        <p className="text-meta text-muted-foreground">
          Prévia do builder. O bloqueio de gasto é o orçamento do workspace (
          <em>Budget &amp; Limits</em>).
        </p>
        <InputField
          label="Budget mensal ($)"
          type="number"
          value={agent.monthly_budget?.toString() ?? ''}
          onChange={(v) => updateAgent({ monthly_budget: v ? Number(v) : undefined })}
          placeholder="500"
        />
        <SliderField
          label="Alertar quando atingir"
          value={agent.budget_alert_threshold}
          onChange={(v) => updateAgent({ budget_alert_threshold: v })}
          min={50}
          max={100}
          unit="%"
        />
        <ToggleField
          label="Kill switch automático ao atingir 100%"
          description="Não aplicado: o bloqueio é do orçamento do workspace"
          checked={agent.budget_kill_switch}
          onCheckedChange={(v) => updateAgent({ budget_kill_switch: v })}
        />
        {agent.monthly_budget && (
          <div className="space-y-2 pt-2">
            <div className="flex justify-between text-body-sm">
              <span className="text-muted-foreground">Uso projetado vs Budget</span>
              <span
                className={
                  budgetUsed > 100
                    ? 'text-[hsl(var(--nexus-red))]'
                    : budgetUsed > 80
                      ? 'text-[hsl(var(--nexus-yellow))]'
                      : 'text-[hsl(var(--nexus-green))]'
                }
              >
                {usd(projectedMonth, 0)} / ${agent.monthly_budget}
              </span>
            </div>
            <ProgressBar
              value={Math.min(budgetUsed, 100)}
              max={100}
              color={
                budgetUsed > 100
                  ? 'hsl(var(--nexus-red))'
                  : budgetUsed > 80
                    ? 'hsl(var(--nexus-yellow))'
                    : 'hsl(var(--nexus-green))'
              }
            />
          </div>
        )}
      </div>

      {/* Cost Simulator — Compare models */}
      <SectionTitle
        icon="🧮"
        title="Simulador de Custos"
        subtitle="Compare custo e latência entre modelos para um mesmo input"
      />
      <div className="rounded-xl border border-border bg-card p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 space-y-1.5">
            <label
              htmlFor="billingmodule-field-0e908b"
              className="text-meta font-medium text-foreground flex items-center gap-1.5"
            >
              <Calculator className="h-3.5 w-3.5" /> Input de exemplo
            </label>
            <Textarea
              id="billingmodule-field-0e908b"
              value={simInput}
              onChange={(e) => setSimInput(e.target.value)}
              rows={3}
              className="text-meta bg-muted/30 border-border resize-none"
              placeholder="Cole aqui um input típico do seu agente..."
            />
            <p className="text-meta text-muted-foreground">
              ~{estimateTokens(simInput)} tokens estimados
            </p>
            <p className="text-meta text-muted-foreground">
              Valores em BRL usam {USD_TO_BRL_LABEL}.
            </p>
          </div>
          <div>
            <SliderField
              label="Max output tokens"
              value={simMaxTokens}
              onChange={setSimMaxTokens}
              min={100}
              max={8000}
              step={100}
              unit=" tok"
            />
          </div>
        </div>

        {cheapest && fastest && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-lg border border-nexus-green/30 bg-nexus-green/5 p-3 flex items-center gap-3">
              <TrendingDown className="h-5 w-5 text-[hsl(var(--nexus-green))]" />
              <div className="flex-1 min-w-0">
                <p className="text-meta text-muted-foreground uppercase">Mais barato</p>
                <p className="text-body-sm font-semibold truncate">{cheapest.label}</p>
              </div>
              <Badge variant="outline" className="text-meta font-mono">
                ${cheapest.costUsd.toFixed(5)} · {cheapest.label}
              </Badge>
            </div>
            <div className="rounded-lg border border-nexus-blue/30 bg-nexus-blue/5 p-3 flex items-center gap-3">
              <Zap className="h-5 w-5 text-[hsl(var(--nexus-blue))]" />
              <div className="flex-1 min-w-0">
                <p className="text-meta text-muted-foreground uppercase">Mais rápido</p>
                <p className="text-body-sm font-semibold truncate">{fastest.label}</p>
              </div>
              <Badge variant="outline" className="text-meta font-mono">
                {fastest.avg_latency_ms ? `~${(fastest.avg_latency_ms / 1000).toFixed(1)}s` : 'n/d'}
              </Badge>
            </div>
          </div>
        )}

        {simulation.length === 0 && (
          <p className="text-body-sm text-muted-foreground">
            Nenhum preço cadastrado em <code>model_pricing</code> — sem preço não há comparação nem
            recomendação. Cadastre o custo por 1k tokens do modelo para liberar esta aba.
          </p>
        )}

        <div className="overflow-x-auto -mx-6 px-6">
          <table className="w-full text-meta">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="text-left py-2 font-medium">Modelo</th>
                <th className="text-right py-2 font-medium">Provider</th>
                <th className="text-right py-2 font-medium">Custo USD</th>
                <th className="text-right py-2 font-medium">Custo BRL</th>
                <th className="text-right py-2 font-medium">Latência</th>
              </tr>
            </thead>
            <tbody>
              {simulation.map((row, i: number) => (
                <tr
                  key={row.model}
                  className={`border-b border-border/30 hover:bg-muted/20 ${i === 0 ? 'bg-nexus-green/5' : ''}`}
                >
                  <td className="py-2 font-medium">
                    {row.label}
                    {i === 0 && (
                      <Badge className="ml-2 bg-nexus-green/20 text-[hsl(var(--nexus-green))] text-[9px] h-4">
                        BEST
                      </Badge>
                    )}
                  </td>
                  <td className="py-2 text-right text-muted-foreground capitalize">
                    {row.provider}
                  </td>
                  <td className="py-2 text-right font-mono">
                    {row.precificado ? `$${row.costUsd.toFixed(5)}` : '—'}
                  </td>
                  <td className="py-2 text-right font-mono text-muted-foreground">
                    {row.precificado
                      ? `R$ ${row.costBrl.toFixed(4).replace('.', ',')}`
                      : 'sem preço cadastrado'}
                  </td>
                  <td className="py-2 text-right font-mono text-muted-foreground">
                    {row.avg_latency_ms ? `~${(row.avg_latency_ms / 1000).toFixed(1)}s` : 'n/d'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Traffic Simulation & 3-Month Forecast */}
      <SectionTitle
        icon="📊"
        title="Simulação de Crescimento"
        subtitle="Projeção de custos baseada em volume de tráfego"
      />
      <div className="rounded-xl border border-border bg-card p-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <SliderField
            label="Interações/dia (estimado)"
            value={dailyInteractions}
            onChange={setDailyInteractions}
            min={10}
            max={5000}
            step={10}
            unit=" req"
          />
          <SliderField
            label="Crescimento mensal esperado (%)"
            value={monthlyGrowth}
            onChange={setMonthlyGrowth}
            min={0}
            max={200}
            step={5}
            unit="%"
          />
        </div>

        {trafficProjection.length === 0 ? (
          <p className="text-body-sm text-muted-foreground">
            Seu modelo (<span className="font-mono text-foreground">{agent.model}</span>) não tem
            preço cadastrado em <code>model_pricing</code> — a projeção de crescimento fica
            desligada até o custo por 1k tokens ser cadastrado. Com o preço cadastrado, a estimativa
            por interação é de {estimateTokens(simInput)} tokens de entrada +{' '}
            {Math.max(100, Math.floor(simMaxTokens * 0.6))} de saída.
          </p>
        ) : (
          <>
            {idealModel && economiaMensal > 0 && (
              <div className="rounded-xl border-2 border-primary bg-primary/5 p-5 flex flex-col md:flex-row items-center gap-6">
                <div className="h-14 w-14 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                  <Zap className="h-7 w-7 text-primary" />
                </div>
                <div className="flex-1 space-y-1 text-center md:text-left">
                  <div className="flex items-center justify-center md:justify-start gap-2">
                    <h4 className="font-bold text-title-sm">Recomendação: {idealModel.label}</h4>
                    <Badge className="bg-primary text-primary-foreground">
                      Melhor Custo-Benefício
                    </Badge>
                  </div>
                  <p className="text-body-sm text-muted-foreground">
                    Baseado no volume de {dailyInteractions.toLocaleString()} requisições diárias,
                    este modelo economizaria aprox.
                    <span className="font-bold text-foreground">
                      {' '}
                      ${economiaMensal.toFixed(2)}/mês
                    </span>
                    , pela diferença de preço entre os dois modelos. A latência não entra na conta.
                  </p>
                </div>
                <Button
                  onClick={() => updateAgent({ model: idealModel.model as AgentConfig['model'] })}
                  className="gap-2 shrink-0"
                >
                  <Check className="h-4 w-4" /> Aplicar Modelo
                </Button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {trafficProjection.map((p) => (
                <div key={p.month} className="rounded-lg border border-border bg-muted/20 p-4">
                  <p className="text-meta text-muted-foreground font-medium uppercase">{p.month}</p>
                  <div className="flex items-end justify-between mt-1">
                    <div>
                      <p className="text-xl font-bold">${p.cost.toFixed(0)}</p>
                      <p className="text-meta text-muted-foreground">Custo estimado</p>
                    </div>
                    <div className="text-right">
                      <p className="text-body-sm font-semibold">{p.traffic.toLocaleString()} req</p>
                      <p className="text-meta text-muted-foreground">Volume mensal</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="h-[200px] mt-4">
              <LightAreaChart
                data={trafficProjection}
                xKey="month"
                series={[
                  { dataKey: 'cost', name: 'Custo Mensal', stroke: 'hsl(var(--nexus-yellow))' },
                ]}
                height={200}
                yFormatter={(v: number) => `$${v}`}
                tooltipFormatter={(v: number) => `$${v.toFixed(2)}`}
              />
            </div>
          </>
        )}
      </div>

      {/* Existing Projection */}
      <SectionTitle
        icon="📈"
        title="Histórico de Tendência"
        subtitle="Uso real vs Tendência nas últimas 4 semanas"
      />
      <div className="rounded-xl border border-border bg-card p-6">
        <p className="text-body-sm text-muted-foreground mb-4">
          Baseado no uso atual, projeção para o mês:{' '}
          <span className="text-foreground font-bold">{usd(projectedMonth, 0)}</span>
        </p>
        <LightLineChart
          data={billing.projection}
          xKey="week"
          height={220}
          yFormatter={(v) => `$${v}`}
          series={[
            {
              dataKey: 'real',
              name: 'Real',
              stroke: 'hsl(var(--nexus-blue))',
              strokeWidth: 2,
              dotRadius: 4,
            },
            {
              dataKey: 'projetado',
              name: 'Projetado',
              stroke: 'hsl(var(--nexus-yellow))',
              strokeWidth: 2,
              strokeDasharray: '5 5',
              dotRadius: 4,
            },
          ]}
        />
      </div>
    </div>
  );
}
