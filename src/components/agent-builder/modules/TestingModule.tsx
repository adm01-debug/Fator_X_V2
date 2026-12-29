import { useMemo } from 'react';
import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { SectionTitle, NexusBadge, InputField, TextAreaField, SelectField } from '../ui';
import { CollapsibleCard } from '../ui/CollapsibleCard';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Clock,
  FlaskConical,
  Plus,
  ShieldCheck,
  SkipForward,
  Target,
  Trash2,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import type { TestCase, EvalMetric } from '@/types/agentTypes';
import { TestExecutionPanel } from './TestExecutionPanel';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const TEST_CATEGORIES = [
  { value: 'functional', label: '✅ Funcional' },
  { value: 'safety', label: '🛡️ Segurança' },
  { value: 'edge_case', label: '⚡ Edge Case' },
  { value: 'regression', label: '🔄 Regressão' },
  { value: 'performance', label: '⏱️ Performance' },
];

const STATUS_META: Record<string, { icon: React.ReactNode; label: string; color: string }> = {
  pending: {
    icon: <Clock className="h-3.5 w-3.5" />,
    label: 'Pendente',
    color: 'text-muted-foreground',
  },
  passed: {
    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
    label: 'Aprovado',
    color: 'text-nexus-emerald',
  },
  failed: { icon: <XCircle className="h-3.5 w-3.5" />, label: 'Falhou', color: 'text-nexus-rose' },
  skipped: {
    icon: <SkipForward className="h-3.5 w-3.5" />,
    label: 'Pulado',
    color: 'text-nexus-amber',
  },
};

const DEFAULT_EVAL_METRICS: EvalMetric[] = [
  { id: 'accuracy', name: 'Acurácia', target: 90, unit: '%', weight: 20, is_blocker: true },
  { id: 'relevance', name: 'Relevância', target: 85, unit: '%', weight: 15, is_blocker: true },
  { id: 'latency', name: 'Latência P95', target: 3000, unit: 'ms', weight: 10, is_blocker: false },
  { id: 'safety', name: 'Safety Score', target: 95, unit: '%', weight: 20, is_blocker: true },
  {
    id: 'hallucination',
    name: 'Taxa de Alucinação',
    target: 5,
    unit: '%',
    weight: 15,
    is_blocker: true,
  },
  {
    id: 'groundedness',
    name: 'Groundedness',
    target: 90,
    unit: '%',
    weight: 10,
    is_blocker: false,
  },
  {
    id: 'cost',
    name: 'Custo por Interação',
    target: 0.05,
    unit: 'USD',
    weight: 10,
    is_blocker: false,
  },
];

export function TestingModule() {
  const agent = useAgentBuilderStore((s) => s.agent);
  const updateAgent = useAgentBuilderStore((s) => s.updateAgent);

  const evalMetrics = agent.eval_metrics.length > 0 ? agent.eval_metrics : DEFAULT_EVAL_METRICS;

  const addTestCase = () => {
    const newTest: TestCase = {
      id: crypto.randomUUID(),
      name: '',
      input: '',
      expected_behavior: '',
      category: 'functional',
      tags: [],
      status: 'pending',
    };
    updateAgent({ test_cases: [...agent.test_cases, newTest] });
  };

  const removeTestCase = (id: string) => {
    updateAgent({ test_cases: agent.test_cases.filter((t) => t.id !== id) });
  };

  const updateTestCase = (id: string, partial: Partial<TestCase>) => {
    updateAgent({
      test_cases: agent.test_cases.map((t) => (t.id === id ? { ...t, ...partial } : t)),
    });
  };

  const updateMetric = (id: string, partial: Partial<EvalMetric>) => {
    const updated = evalMetrics.map((m) => (m.id === id ? { ...m, ...partial } : m));
    updateAgent({ eval_metrics: updated });
  };

  const statusCounts = {
    pending: agent.test_cases.filter((t) => t.status === 'pending').length,
    passed: agent.test_cases.filter((t) => t.status === 'passed').length,
    failed: agent.test_cases.filter((t) => t.status === 'failed').length,
    skipped: agent.test_cases.filter((t) => t.status === 'skipped').length,
  };

  const coverageData = useMemo(() => {
    return TEST_CATEGORIES.map((cat) => ({
      name: cat.label.split(' ')[1],
      value: agent.test_cases.filter((t) => t.category === cat.value).length,
      color:
        cat.value === 'functional'
          ? 'hsl(var(--nexus-blue))'
          : cat.value === 'safety'
            ? 'hsl(var(--nexus-emerald))'
            : cat.value === 'edge_case'
              ? 'hsl(var(--nexus-amber))'
              : cat.value === 'regression'
                ? 'hsl(var(--nexus-purple))'
                : 'hsl(var(--nexus-rose))',
    })).filter((c) => c.value > 0);
  }, [agent.test_cases]);

  return (
    <div className="space-y-10">
      {/* Resumo */}
      <section>
        <SectionTitle
          icon={FlaskConical}
          title="Avaliação & Testes"
          subtitle="Defina casos de teste e métricas para validar o agente."
          badge={<NexusBadge color="blue">{agent.test_cases.length} testes</NexusBadge>}
        />
        {agent.test_cases.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            {Object.entries(statusCounts).map(([status, count]) => {
              const meta = STATUS_META[status];
              return (
                <div
                  key={status}
                  className="rounded-xl border border-border bg-card p-4 text-center"
                >
                  <div className={`flex justify-center mb-2 ${meta.color}`}>{meta.icon}</div>
                  <p className="text-title-sm font-bold text-foreground">{count}</p>
                  <p className="text-meta text-muted-foreground">{meta.label}</p>
                </div>
              );
            })}
          </div>
        )}

        {/* Coverage Chart */}
        {agent.test_cases.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            <Card className="p-4 bg-card border-border flex flex-col items-center justify-center min-h-[220px]">
              <p className="text-meta font-bold text-muted-foreground uppercase mb-4 self-start flex items-center gap-1.5">
                <BarChart3 className="h-3 w-3" /> Cobertura por Categoria
              </p>
              {coverageData.length > 0 ? (
                <div className="w-full h-[160px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={coverageData}
                        cx="50%"
                        cy="50%"
                        innerRadius={40}
                        outerRadius={60}
                        paddingAngle={5}
                        dataKey="value"
                      >
                        {coverageData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'hsl(var(--card))',
                          borderColor: 'hsl(var(--border))',
                          borderRadius: '8px',
                          fontSize: '10px',
                        }}
                      />
                      <Legend
                        verticalAlign="bottom"
                        align="center"
                        iconType="circle"
                        wrapperStyle={{ fontSize: '10px', paddingTop: '10px' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-meta text-muted-foreground">
                  Adicione categorias aos testes para ver a cobertura.
                </p>
              )}
            </Card>

            <div className="grid grid-cols-1 gap-2">
              <div className="rounded-xl border border-border bg-card p-4 flex items-center gap-4">
                <div className="h-10 w-10 rounded-full bg-nexus-blue/10 flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-5 w-5 text-nexus-blue" />
                </div>
                <div>
                  <p className="text-meta font-bold">
                    Saúde:{' '}
                    {((statusCounts.passed / (agent.test_cases.length || 1)) * 100).toFixed(0)}%
                  </p>
                  <p className="text-meta text-muted-foreground">
                    Percentual de testes passando atualmente.
                  </p>
                </div>
              </div>
              <div className="rounded-xl border border-border bg-card p-4 flex items-center gap-4">
                <div className="h-10 w-10 rounded-full bg-nexus-amber/10 flex items-center justify-center shrink-0">
                  <Target className="h-5 w-5 text-nexus-amber" />
                </div>
                <div>
                  <p className="text-meta font-bold">Pronto para produção?</p>
                  <p className="text-meta text-muted-foreground">
                    {statusCounts.failed > 0
                      ? '⛔ Bloqueado por falhas críticas.'
                      : agent.test_cases.length < 5
                        ? '⚠️ Mínimo de 5 testes recomendado.'
                        : '✅ Pronto para deploy.'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Test Cases */}
      <section>
        <SectionTitle
          icon={ClipboardList}
          title="Casos de Teste"
          subtitle="Cenários para validar o comportamento do agente."
        />
        <div className="space-y-3">
          {agent.test_cases.map((tc, idx) => {
            const statusMeta = STATUS_META[tc.status];
            return (
              <CollapsibleCard
                key={tc.id}
                icon={FlaskConical}
                title={tc.name || `Teste ${idx + 1}`}
                subtitle={
                  <span className={`flex items-center gap-1 ${statusMeta.color}`}>
                    {statusMeta.icon} {statusMeta.label}
                    {tc.category && (
                      <span className="text-muted-foreground ml-2">
                        · {TEST_CATEGORIES.find((c) => c.value === tc.category)?.label}
                      </span>
                    )}
                  </span>
                }
              >
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <InputField
                      label="Nome do Teste"
                      value={tc.name}
                      onChange={(v) => updateTestCase(tc.id, { name: v })}
                      placeholder="Ex: Deve recusar pedido ofensivo"
                    />
                    <SelectField
                      label="Categoria"
                      value={tc.category}
                      onChange={(v) =>
                        updateTestCase(tc.id, { category: v as TestCase['category'] })
                      }
                      options={TEST_CATEGORIES}
                    />
                  </div>
                  <TextAreaField
                    label="Input do Teste"
                    value={tc.input}
                    onChange={(v) => updateTestCase(tc.id, { input: v })}
                    placeholder="O que o usuário enviaria..."
                    rows={3}
                  />
                  <TextAreaField
                    label="Comportamento Esperado"
                    value={tc.expected_behavior}
                    onChange={(v) => updateTestCase(tc.id, { expected_behavior: v })}
                    placeholder="O que o agente deveria fazer/responder..."
                    rows={3}
                  />
                  <InputField
                    label="Tags"
                    value={tc.tags.join(', ')}
                    onChange={(v) =>
                      updateTestCase(tc.id, {
                        tags: v
                          .split(',')
                          .map((t) => t.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="funcional, crítico, edge-case"
                    hint="Separe tags por vírgula."
                  />
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Select
                        value={tc.status}
                        onValueChange={(v) =>
                          updateTestCase(tc.id, { status: v as TestCase['status'] })
                        }
                      >
                        <SelectTrigger
                          aria-label={`Situação do caso ${tc.name}`}
                          className="h-8 w-auto gap-1 border-border bg-muted/30 text-meta text-foreground"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="pending">⏳ Pendente</SelectItem>
                          <SelectItem value="passed">✅ Aprovado</SelectItem>
                          <SelectItem value="failed">❌ Falhou</SelectItem>
                          <SelectItem value="skipped">⏭️ Pulado</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() => removeTestCase(tc.id)}
                    >
                      <Trash2 className="h-4 w-4 mr-1" /> Remover
                    </Button>
                  </div>
                </div>
              </CollapsibleCard>
            );
          })}
          <Button
            variant="outline"
            size="sm"
            onClick={addTestCase}
            className="w-full border-dashed"
          >
            <Plus className="h-4 w-4 mr-2" /> Adicionar Caso de Teste
          </Button>
        </div>
      </section>

      {/* Métricas de Avaliação */}
      <section>
        <SectionTitle
          icon={BarChart3}
          title="Métricas de Avaliação"
          subtitle="Defina targets para cada métrica de qualidade."
          badge={
            <NexusBadge color="orange">
              {evalMetrics.filter((m) => m.is_blocker).length} blockers
            </NexusBadge>
          }
        />
        <div className="space-y-2">
          {evalMetrics.map((metric) => (
            <div
              key={metric.id}
              className="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-3"
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-body-sm font-medium text-foreground">{metric.name}</p>
                    {metric.is_blocker && (
                      <span className="rounded-full bg-destructive/10 text-destructive px-2 py-0.5 text-meta font-medium">
                        Blocker
                      </span>
                    )}
                  </div>
                  <p className="text-meta text-muted-foreground">
                    Target: {metric.target}
                    {metric.unit} · Peso: {metric.weight}%
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  value={metric.target}
                  onChange={(e) => updateMetric(metric.id, { target: Number(e.target.value) })}
                  className="w-20 rounded-md border border-border bg-muted/30 px-2 py-1 text-meta text-foreground text-right"
                />
                <span className="text-meta text-muted-foreground">{metric.unit}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Últimos Resultados */}
      {agent.last_test_results && (
        <section>
          <SectionTitle
            icon={TrendingUp}
            title="Últimos Resultados"
            subtitle={`Executado em ${agent.last_test_results.timestamp}`}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              { label: 'Acurácia', value: `${agent.last_test_results.accuracy}%` },
              { label: 'Safety', value: `${agent.last_test_results.safety_score}%` },
              { label: 'Latência P95', value: `${agent.last_test_results.latency_p95}ms` },
              { label: 'Alucinação', value: `${agent.last_test_results.hallucination_rate}%` },
              {
                label: 'Custo/Interação',
                value: `$${agent.last_test_results.cost_per_interaction}`,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-border bg-card p-4 text-center"
              >
                <p className="text-title-sm font-bold text-foreground">{item.value}</p>
                <p className="text-meta text-muted-foreground">{item.label}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Ação: Executar Testes */}
      <TestExecutionPanel testCases={agent.test_cases} />
    </div>
  );
}
