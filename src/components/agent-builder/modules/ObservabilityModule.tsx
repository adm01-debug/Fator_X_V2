import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { SectionTitle, NexusBadge, ToggleField } from '../ui';
import { CollapsibleCard } from '../ui/CollapsibleCard';
import {
  Activity,
  Clock,
  DollarSign,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Filter,
  Loader2,
  Plus,
  Trash2,
  Play,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { listPromptVersions } from '@/services/knowledgeService';
import { fromTable } from '@/lib/supabaseExtended';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { ExecutionTrace } from '@/types/agentTypes';
import { useState } from 'react';
import { useTracesData } from '@/hooks/useTracesData';
import { carimboDoPai } from '@/lib/carimboDoPai';
import { QueryErrorState } from '@/components/shared/QueryErrorState';

// Real data from Supabase via useTracesData hook — no more mocks!

const STATUS_CONFIG: Record<string, { icon: React.ReactNode; label: string; className: string }> = {
  success: {
    icon: <CheckCircle className="h-3.5 w-3.5" />,
    label: 'Sucesso',
    className: 'text-nexus-emerald bg-nexus-emerald/10',
  },
  error: {
    icon: <XCircle className="h-3.5 w-3.5" />,
    label: 'Erro',
    className: 'text-destructive bg-destructive/10',
  },
  blocked: {
    icon: <AlertTriangle className="h-3.5 w-3.5" />,
    label: 'Bloqueado',
    className: 'text-nexus-orange bg-nexus-orange/10',
  },
  timeout: {
    icon: <Clock className="h-3.5 w-3.5" />,
    label: 'Timeout',
    className: 'text-nexus-amber bg-nexus-amber/10',
  },
  running: {
    icon: <Loader2 className="h-3.5 w-3.5 animate-spin" />,
    label: 'Em execução',
    className: 'text-nexus-blue bg-nexus-blue/10',
  },
  // trace_events pode nao ter `status` em `data` (ex.: linha de alerta de custo)
  unknown: {
    icon: <AlertTriangle className="h-3.5 w-3.5" />,
    label: 'Sem status',
    className: 'text-muted-foreground bg-muted/20',
  },
};

export function ObservabilityModule() {
  const agent = useAgentBuilderStore((s) => s.agent);
  const updateAgent = useAgentBuilderStore((s) => s.updateAgent);
  const replayTrace = useAgentBuilderStore((s) => s.replayTrace);
  const [selectedTrace, setSelectedTrace] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const handleReplay = (trace: ExecutionTrace, e?: React.MouseEvent) => {
    e?.stopPropagation();
    replayTrace({ id: trace.id, user_input: trace.user_input });
    toast.success('Trace carregado no Playground', { description: trace.user_input.slice(0, 60) });
  };

  const tracesData = useTracesData(agent.id);
  const traces = tracesData.traces as unknown as ExecutionTrace[];
  const filtered =
    statusFilter === 'all' ? traces : traces.filter((t) => t.status === statusFilter);
  const selected = traces.find((t) => t.id === selectedTrace);

  // Enquanto carrega ou se a leitura falhou, não há medição para mostrar.
  const medido = !tracesData.loading && !tracesData.error;
  const avgLatency = tracesData.avgLatency;
  const totalCost = traces.reduce((s, t) => s + t.total_cost, 0);
  const successRate =
    traces.length > 0
      ? Math.round(
          (traces.filter((t) => t.status === 'success').length / traces.length) *
            100,
        )
      : 0;

  return (
    <div className="space-y-10">
      {/* Config */}
      <section>
        <SectionTitle
          icon="🔭"
          title="Traces & Observabilidade"
          subtitle="Monitore execuções, analise traces e métricas de performance."
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <ToggleField
            label="Logging Habilitado"
            checked={agent.logging_enabled}
            onCheckedChange={(v) => updateAgent({ logging_enabled: v })}
          />
          <ToggleField
            label="Alertas Habilitados"
            checked={agent.alerting_enabled}
            onCheckedChange={(v) => updateAgent({ alerting_enabled: v })}
          />
          <ToggleField
            label="A/B Testing"
            checked={agent.ab_testing_enabled}
            onCheckedChange={(v) => updateAgent({ ab_testing_enabled: v })}
          />
        </div>

        {/* A/B Test Panel - shown when enabled */}
        {agent.ab_testing_enabled && (
          <AbTestPanel agentId={agent.id as string} currentVersion={agent.system_prompt_version} />
        )}
      </section>

      {/* KPIs */}
      <section>
        <SectionTitle
          icon="📊"
          title="Métricas de Performance"
          subtitle={
            tracesData.total > traces.length
              ? `Taxa, latência e custo são das ${traces.length} execuções mais recentes, de ${tracesData.total}.`
              : 'Resumo das execuções recentes.'
          }
        />
        {tracesData.error && (
          <div className="mb-4">
            <QueryErrorState
              variant="inline"
              title="Não foi possível ler as execuções"
              error={new Error(tracesData.error)}
            />
          </div>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <MetricBox
            icon={<Activity className="h-4 w-4 text-primary" />}
            label="Execuções"
            value={medido ? String(tracesData.total) : '—'}
          />
          <MetricBox
            icon={<CheckCircle className="h-4 w-4 text-nexus-emerald" />}
            label="Taxa de Sucesso"
            value={medido ? `${successRate}%` : '—'}
          />
          <MetricBox
            icon={<Clock className="h-4 w-4 text-primary" />}
            label="Latência Média"
            value={medido ? `${avgLatency}ms` : '—'}
          />
          <MetricBox
            icon={<DollarSign className="h-4 w-4 text-nexus-orange" />}
            label={tracesData.total > traces.length ? 'Custo das recentes' : 'Custo Total'}
            value={medido ? `$${totalCost.toFixed(4)}` : '—'}
          />
        </div>
      </section>

      {/* Trace List */}
      <section>
        <SectionTitle
          icon="📜"
          title="Histórico de Execuções"
          subtitle="Clique em uma execução para ver detalhes."
          badge={<NexusBadge color="blue">{filtered.length} traces</NexusBadge>}
        />
        {/* Filters */}
        <div className="flex items-center gap-2 mb-4">
          <Filter className="h-4 w-4 text-muted-foreground" />
          {['all', 'success', 'error', 'running', 'unknown'].map((s) => (
            <Button
              key={s}
              variant={statusFilter === s ? 'default' : 'outline'}
              size="sm"
              className="text-meta h-7"
              onClick={() => setStatusFilter(s)}
            >
              {s === 'all' ? 'Todos' : (STATUS_CONFIG[s]?.label ?? s)}
            </Button>
          ))}
        </div>

        <div className="space-y-2">
          {filtered.map((trace) => {
            const sc = STATUS_CONFIG[trace.status];
            const time = new Date(trace.created_at).toLocaleTimeString('pt-BR', {
              hour: '2-digit',
              minute: '2-digit',
            });
            return (
              <button
                key={trace.id}
                onClick={() => setSelectedTrace(selectedTrace === trace.id ? null : trace.id)}
                className={`w-full text-left rounded-lg border px-4 py-3 transition-all ${
                  selectedTrace === trace.id
                    ? 'border-primary bg-primary/5'
                    : 'border-border bg-card hover:border-primary/30'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span
                      className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-meta font-medium ${sc.className}`}
                    >
                      {sc.icon} {sc.label}
                    </span>
                    <p className="text-body-sm text-foreground truncate">{trace.user_input}</p>
                  </div>
                  <div className="flex items-center gap-4 text-meta text-muted-foreground shrink-0 ml-3">
                    <span>{trace.total_tokens} tok</span>
                    <span>{trace.latency_ms}ms</span>
                    <span>${trace.total_cost.toFixed(4)}</span>
                    <span>{time}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-meta gap-1 hover:bg-primary/10 hover:text-primary"
                      onClick={(e) => handleReplay(trace, e)}
                      title="Replay no Playground"
                    >
                      <Play className="h-3 w-3" /> Replay
                    </Button>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Trace Detail */}
      {selected && (
        <section>
          <div className="flex items-center justify-between mb-3">
            <SectionTitle icon="🔍" title="Detalhes do Trace" subtitle={selected.id} />
            <Button
              size="sm"
              variant="default"
              className="gap-1.5"
              onClick={() => handleReplay(selected)}
            >
              <Play className="h-3.5 w-3.5" /> Replay no Playground
            </Button>
          </div>
          <div className="space-y-3">
            <CollapsibleCard title="📥 Input do Usuário" defaultOpen>
              <p className="text-body-sm text-foreground bg-muted/30 rounded-lg p-3">
                {selected.user_input}
              </p>
            </CollapsibleCard>

            {selected.context_retrieved.length > 0 && (
              <CollapsibleCard
                title={`📚 Contexto Recuperado (${selected.context_retrieved.length})`}
              >
                <div className="space-y-2">
                  {selected.context_retrieved.map((ctx, i) => (
                    <div key={i} className="rounded-lg bg-muted/30 p-3">
                      <div className="flex justify-between text-meta text-muted-foreground mb-1">
                        <span>Fonte: {ctx.source}</span>
                        <span>Score: {ctx.score.toFixed(2)}</span>
                      </div>
                      <p className="text-body-sm text-foreground">{ctx.chunk}</p>
                    </div>
                  ))}
                </div>
              </CollapsibleCard>
            )}

            {selected.memories_used.length > 0 && (
              <CollapsibleCard title={`💾 Memórias Utilizadas (${selected.memories_used.length})`}>
                <div className="space-y-2">
                  {selected.memories_used.map((mem, i) => (
                    <div key={i} className="rounded-lg bg-muted/30 p-3">
                      <span className="text-meta font-medium text-primary uppercase">
                        {mem.type}
                      </span>
                      <p className="text-body-sm text-foreground mt-1">{mem.content}</p>
                    </div>
                  ))}
                </div>
              </CollapsibleCard>
            )}

            {selected.tool_calls.length > 0 && (
              <CollapsibleCard title={`🔧 Chamadas de Ferramentas (${selected.tool_calls.length})`}>
                <div className="space-y-2">
                  {selected.tool_calls.map((tc, i) => (
                    <div
                      key={i}
                      className={`rounded-lg p-3 ${tc.success ? 'bg-nexus-emerald/5 border border-nexus-emerald/20' : 'bg-destructive/5 border border-destructive/20'}`}
                    >
                      <div className="flex items-center justify-between text-meta mb-1">
                        <span className="font-medium text-foreground">{tc.tool}</span>
                        <span className={tc.success ? 'text-nexus-emerald' : 'text-destructive'}>
                          {tc.success ? 'OK' : 'Falha'} · {tc.latency_ms}ms
                        </span>
                      </div>
                      <p className="text-meta text-muted-foreground">
                        Input: {JSON.stringify(tc.input)}
                      </p>
                      <p className="text-meta text-muted-foreground">
                        Output: {JSON.stringify(tc.output)}
                      </p>
                    </div>
                  ))}
                </div>
              </CollapsibleCard>
            )}

            {selected.guardrails_triggered.length > 0 && (
              <CollapsibleCard
                title={`🛡️ Guardrails Acionados (${selected.guardrails_triggered.length})`}
              >
                <div className="space-y-2">
                  {selected.guardrails_triggered.map((gr, i) => (
                    <div
                      key={i}
                      className="rounded-lg bg-nexus-orange/5 border border-nexus-orange/20 p-3"
                    >
                      <div className="flex items-center justify-between text-meta">
                        <span className="font-medium text-foreground">{gr.id}</span>
                        <span className="text-nexus-orange uppercase text-meta">{gr.action}</span>
                      </div>
                      <p className="text-meta text-muted-foreground mt-1">{gr.reason}</p>
                    </div>
                  ))}
                </div>
              </CollapsibleCard>
            )}

            <CollapsibleCard title="📤 Output Final">
              <p className="text-body-sm text-foreground bg-muted/30 rounded-lg p-3 whitespace-pre-wrap">
                {selected.final_output}
              </p>
            </CollapsibleCard>

            {selected.error_details && (
              <CollapsibleCard title="❌ Detalhes do Erro">
                <p className="text-body-sm text-destructive bg-destructive/5 rounded-lg p-3">
                  {selected.error_details}
                </p>
              </CollapsibleCard>
            )}

            {/* Summary bar */}
            <div className="flex items-center gap-4 rounded-lg bg-muted/20 border border-border p-3 text-meta text-muted-foreground">
              <span>
                Tokens: <strong className="text-foreground">{selected.total_tokens}</strong>
              </span>
              <span>
                Custo:{' '}
                <strong className="text-foreground">${selected.total_cost.toFixed(4)}</strong>
              </span>
              <span>
                Latência: <strong className="text-foreground">{selected.latency_ms}ms</strong>
              </span>
              <span>
                Status:{' '}
                <strong className="text-foreground">{STATUS_CONFIG[selected.status]?.label ?? STATUS_CONFIG.unknown.label}</strong>
              </span>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function MetricBox({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 text-center">
      <div className="flex justify-center mb-2">{icon}</div>
      <p className="text-title-sm font-bold text-foreground">{value}</p>
      <p className="text-meta text-muted-foreground">{label}</p>
    </div>
  );
}

function AbTestPanel({ agentId }: { agentId: string; currentVersion?: number }) {
  const queryClient = useQueryClient();
  const [testName, setTestName] = useState('');
  const [split, setSplit] = useState('50');
  const [creating, setCreating] = useState(false);

  // Load existing A/B tests
  const { data: tests = [], isLoading, error, refetch} = useQuery({
    queryKey: ['prompt_ab_tests', agentId],
    queryFn: async () => {
      if (!agentId) return [];
      const { data, error } = await fromTable('prompt_ab_tests')
        .select('*')
        .eq('agent_id', agentId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!agentId,
  });
  const erroConsulta = error;
  const recarregar = refetch;

  // Load prompt versions for selection
  const {
    data: versionsResult,
    error: erroVersoes,
    refetch: recarregarVersoes,
  } = useQuery({
    queryKey: ['prompt_versions_for_ab', agentId],
    queryFn: async () => {
      if (!agentId) return { data: [], total: 0 };
      return listPromptVersions(agentId, 100);
    },
    enabled: !!agentId,
  });
  const versions = versionsResult?.data ?? [];

  const handleCreate = async () => {
    if (!testName.trim()) {
      toast.error('Nome é obrigatório');
      return;
    }
    if (erroVersoes) {
      toast.error('Não foi possível ler as versões de prompt. Tente de novo.');
      return;
    }
    if (versions.length < 2) {
      toast.error('Precisa de pelo menos 2 versões de prompt');
      return;
    }
    setCreating(true);
    try {
      const { error } = await fromTable('prompt_ab_tests').insert({
        ...(await carimboDoPai('agents', agentId)),
        agent_id: agentId,
        name: testName.trim(),
        variant_a_prompt_id: versions[0]?.id,
        variant_b_prompt_id: versions[1]?.id,
        traffic_split: parseFloat(split) / 100,
        status: 'running',
        started_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      toast.success('Teste A/B criado!');
      setTestName('');
      queryClient.invalidateQueries({ queryKey: ['prompt_ab_tests'] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro inesperado');
    } finally {
      setCreating(false);
    }
  };

  const handleStop = async (id: string) => {
    const { data, error } = await fromTable('prompt_ab_tests')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('id', id)
      .select('id');
    if (error || !data?.length) {
      toast.error(error?.message ?? 'Você não tem permissão para encerrar este teste');
      return;
    }
    queryClient.invalidateQueries({ queryKey: ['prompt_ab_tests'] });
    toast.success('Teste encerrado');
  };

  const handleDelete = async (id: string) => {
    const { data, error } = await fromTable('prompt_ab_tests').delete().eq('id', id).select('id');
    if (error || !data?.length) {
      toast.error(error?.message ?? 'Você não tem permissão para remover este teste');
      return;
    }
    queryClient.invalidateQueries({ queryKey: ['prompt_ab_tests'] });
    toast.success('Teste removido');
  };

  return (
    <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 space-y-3">
      <p className="text-meta font-semibold text-foreground">A/B Testing — Gerenciamento</p>

      {/* Create form */}
      <div className="flex gap-2 items-end">
        <div className="flex-1">
          <label htmlFor="ab-test-name" className="text-meta text-muted-foreground">
            Nome do teste
          </label>
          <Input
            id="ab-test-name"
            value={testName}
            onChange={(e) => setTestName(e.target.value)}
            placeholder="Ex: Teste tom formal vs informal"
            className="bg-secondary/50 text-meta h-8"
          />
        </div>
        <div className="w-20">
          <label htmlFor="ab-test-split" className="text-meta text-muted-foreground">
            Split A%
          </label>
          <Input
            id="ab-test-split"
            type="number"
            value={split}
            onChange={(e) => setSplit(e.target.value)}
            min="10"
            max="90"
            className="bg-secondary/50 text-meta h-8"
          />
        </div>
        <Button
          size="sm"
          onClick={handleCreate}
          disabled={creating}
          className="h-8 text-meta gap-1"
        >
          {creating ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}{' '}
          Criar
        </Button>
      </div>

      {erroVersoes && (
        <QueryErrorState
          variant="inline"
          title="Não foi possível ler as versões de prompt"
          error={erroVersoes}
          onRetry={recarregarVersoes}
        />
      )}
      <p className="text-meta text-muted-foreground">
        Variante A: v{versions[0]?.version || '?'} ({versions[0]?.change_summary || 'atual'}) •
        Variante B: v{versions[1]?.version || '?'} ({versions[1]?.change_summary || 'anterior'}) •
        {versions.length} versões disponíveis
      </p>

      {/* Existing tests */}
      {erroConsulta ? (
        <QueryErrorState error={erroConsulta} onRetry={recarregar} />
      ) : isLoading ? (
        <Loader2 className="h-4 w-4 animate-spin mx-auto" />
      ) : (
        tests.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-border/30">
            {tests.map((t: Record<string, unknown>) => (
              <div key={String(t.id)} className="flex items-center justify-between text-meta py-1">
                <div>
                  <span className="font-medium text-foreground">{String(t.name)}</span>
                  <span className="text-muted-foreground ml-2">
                    Split: {((Number(t.traffic_split) || 0.5) * 100).toFixed(0)}/
                    {(100 - (Number(t.traffic_split) || 0.5) * 100).toFixed(0)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={t.status === 'running' ? 'default' : 'outline'}
                    className="text-meta"
                  >
                    {String(t.status)}
                  </Badge>
                  {t.status === 'running' && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 text-meta"
                      onClick={() => handleStop(String(t.id))}
                    >
                      Encerrar
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-5 w-5 text-destructive"
                    onClick={() => handleDelete(String(t.id))}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
