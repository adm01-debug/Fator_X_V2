import { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Bot,
  Loader2,
  GitCompare,
  GitBranch,
  Activity,
  Bell,
  Play,
  Undo2,
  AlertTriangle,
  MessageSquare,
  Wrench,
  Cpu,
} from 'lucide-react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import {
  getAgentById,
  getAgentVersions,
  getAgentDetailTraces,
  restoreAgentVersion,
  type AgentTrace,
  type AgentVersion,
} from '@/services/agentsService';
import { VersionDiffDialog } from '@/components/agents/VersionDiffDialog';
import { AgentCardViewer } from '@/components/agents/AgentCardViewer';
import { AgentRichMetrics } from '@/components/agents/detail/AgentRichMetrics';
import { AgentSandboxTab } from '@/components/agents/detail/AgentSandboxTab';
import { SimulationResultDialog } from '@/components/agents/detail/SimulationResultDialog';
import { SavedTestRunsPanel } from '@/components/agents/detail/SavedTestRunsPanel';
import { RestoreDiffPreview } from '@/components/agents/detail/RestoreDiffPreview';
import { BehaviorImpactPanel } from '@/components/agents/detail/BehaviorImpactPanel';
import {
  RestoreChangelogEditor,
  buildAutoSummary,
} from '@/components/agents/detail/RestoreChangelogEditor';
import { RestoreSummaryShare } from '@/components/agents/detail/RestoreSummaryShare';
import { HighRiskAcknowledge } from '@/components/agents/detail/HighRiskAcknowledge';
import { computeRestoreDiff } from '@/components/agents/detail/restoreDiffHelpers';
import { validateRestore } from '@/components/agents/detail/restoreValidation';
import { RestoreValidationPanel } from '@/components/agents/detail/RestoreValidationPanel';
import { RestoreHistorySection } from '@/components/agents/detail/RestoreHistorySection';
import { summarizeRestoreOptions } from '@/components/agents/detail/restoreHelpers';
import { RestorePresetMenu } from '@/components/agents/detail/RestorePresetMenu';
import {
  simulateAgentRun,
  testarAgenteDeVerdade,
  type SimulationSummary,
} from '@/services/agentTestSimulationService';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { useAvisoNotificacao } from '@/hooks/useAvisoNotificacao';
import type { DbRow } from '@/types/dbRow';

/** Taxa de sucesso e latência das execuções lidas; nulo quando não há o que medir. */
function resumirSaude(traces: AgentTrace[]): {
  taxaDeSucesso: number | null;
  latenciaMedia: number | null;
} {
  const latencias = traces.flatMap((t) => (t.latency_ms === null ? [] : [t.latency_ms]));
  const falhas = traces.filter((t) => t.level === 'error').length;
  return {
    taxaDeSucesso: traces.length ? ((traces.length - falhas) / traces.length) * 100 : null,
    latenciaMedia: latencias.length
      ? latencias.reduce((soma, ms) => soma + ms, 0) / latencias.length
      : null,
  };
}

export default function AgentDetailPage() {
  const aviso = useAvisoNotificacao();
  const { id } = useParams();
  const navigate = useNavigate();

  const queryClient = useQueryClient();
  const [simOpen, setSimOpen] = useState(false);
  const [simRunning, setSimRunning] = useState(false);
  const [simSummary, setSimSummary] = useState<SimulationSummary | null>(null);

  const {
    data: agent,
    isLoading,
    error,
  } = useQuery({
    queryKey: ['agent', id],
    queryFn: () => getAgentById(id!),
    enabled: !!id,
  });

  // Mesma consulta de `AgentRichMetrics`: os números do topo e os do painel saem da mesma amostra.
  const { data: amostra, isError: amostraFalhou } = useQuery({
    queryKey: ['agent_traces_rich', id],
    queryFn: () => getAgentDetailTraces(id!, 200),
    enabled: !!id,
  });
  const saude = useMemo(() => resumirSaude(amostra ?? []), [amostra]);
  const semDado = amostraFalhou ? 'Falha na leitura' : amostra ? 'Sem medição' : '…';

  // Abre o diálogo sem rodar — o usuário decide o prompt e dispara dentro do modal.
  const handleOpenSimulator = () => {
    if (!agent || !id) return;
    setSimSummary(null);
    setSimOpen(true);
  };

  const handleRunSimulation = async (
    customInput: string,
    count: number,
    modo: 'real' | 'estimativa',
  ) => {
    if (!agent || !id) return;
    setSimRunning(true);
    setSimSummary(null);
    try {
      if (modo === 'real') {
        const summary = await testarAgenteDeVerdade(id, count, { customInput });
        setSimSummary(summary);
        setSimRunning(false);
        aviso(
          summary.failed ? 'agent.error' : 'agent.status',
          summary.failed ? 'error' : 'success',
          `Teste concluído: ${summary.passed}/${summary.total} respondidas`,
        );
        return;
      }
      let traces = queryClient.getQueryData<AgentTrace[]>(['agent_traces_rich', id]) ?? [];
      if (traces.length === 0) {
        traces = await queryClient.fetchQuery({
          queryKey: ['agent_traces_rich', id],
          queryFn: () => getAgentDetailTraces(id, 200),
        });
      }
      // Escala o "tempo de simulação" levemente com a contagem para dar feedback visual.
      const delay = Math.min(2000, 600 + count * 30);
      setTimeout(() => {
        const summary = simulateAgentRun(
          { id: agent.id, name: agent.name, model: agent.model },
          traces,
          count,
          { customInput },
        );
        setSimSummary(summary);
        setSimRunning(false);
        aviso(
          'agent.status',
          'success',
          `Estimativa concluída: ${summary.passed}/${summary.total} previstas como aprovadas`,
        );
      }, delay);
    } catch (e) {
      setSimRunning(false);
      aviso('agent.error', 'error', e instanceof Error ? e.message : 'Erro ao simular');
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!agent || error) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] text-center">
        <Bot className="h-12 w-12 text-muted-foreground mb-4" />
        <h2 className="text-title-sm font-semibold text-foreground mb-1">Agente não encontrado</h2>
        <p className="text-body-sm text-muted-foreground mb-4">O agente pode ter sido removido.</p>
        <Button onClick={() => navigate('/agents')}>Voltar para agentes</Button>
      </div>
    );
  }

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title={agent.name}
        description={agent.mission || 'Sem descrição'}
        backTo="/agents"
        actions={
          <div className="flex items-center gap-2">
            <AgentCardViewer agentId={agent.id} agentName={agent.name} />
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate(`/agents/${agent.id}/traces`)}
            >
              <Activity className="h-3.5 w-3.5 mr-1.5" /> Ver traces
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate(`/agents/${agent.id}/alerts`)}
            >
              <Bell className="h-3.5 w-3.5 mr-1.5" /> Alertas
            </Button>
            <Button variant="outline" size="sm" onClick={handleOpenSimulator} disabled={simRunning}>
              <Play className="h-3.5 w-3.5 mr-1.5" /> Testar agente
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate(`/builder/${agent.id}`)}>
              Editar no Builder
            </Button>
          </div>
        }
      />

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 bg-card border border-border p-6 rounded-2xl">
        <div className="flex items-center gap-4">
          <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-primary/15 to-accent/10 flex items-center justify-center text-3xl shadow-nexus-sm">
            {agent.avatar_emoji || '🤖'}
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-bold text-foreground">{agent.name}</h1>
              <StatusBadge status={agent.status || 'draft'} />
            </div>
            <div className="flex items-center gap-3 mt-1.5 text-meta text-muted-foreground">
              <span className="flex items-center gap-1 bg-secondary/50 px-2 py-0.5 rounded text-meta font-mono">
                <Cpu className="h-3 w-3" /> {String(agent.model ?? '')}
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <MessageSquare className="h-3 w-3" /> {String(agent.persona ?? '')}
              </span>
              <span>•</span>
              <span className="flex items-center gap-1 font-mono">
                <GitBranch className="h-3 w-3" /> v{String(agent.version ?? '1')}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-6 border-l border-border/50 pl-6 hidden md:flex">
          <div className="text-center">
            <p className="text-meta text-muted-foreground uppercase font-bold tracking-wider mb-1">
              Taxa de sucesso
            </p>
            <p className="text-xl font-bold text-nexus-emerald">
              {saude.taxaDeSucesso === null ? semDado : `${saude.taxaDeSucesso.toFixed(1)}%`}
            </p>
          </div>
          <div className="text-center">
            <p className="text-meta text-muted-foreground uppercase font-bold tracking-wider mb-1">
              Execuções lidas
            </p>
            <p className="text-xl font-bold text-nexus-blue">{amostra ? amostra.length : semDado}</p>
          </div>
          <div className="text-center">
            <p className="text-meta text-muted-foreground uppercase font-bold tracking-wider mb-1">
              Latência média
            </p>
            <p className="text-xl font-bold text-foreground">
              {saude.latenciaMedia === null ? semDado : `${Math.round(saude.latenciaMedia)}ms`}
            </p>
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-card border border-border p-5 rounded-xl shadow-nexus-sm hover:shadow-nexus-md transition-shadow">
          <div className="flex items-center gap-2 mb-4">
            <Wrench className="h-4 w-4 text-primary" />
            <h3 className="text-body-sm font-bold text-foreground">Configuração</h3>
          </div>
          <div className="grid grid-cols-2 gap-x-8 gap-y-3 text-meta">
            <div className="flex justify-between border-b border-border/50 pb-1.5">
              <span className="text-muted-foreground uppercase font-bold text-[9px]">Modelo</span>
              <span className="text-foreground font-mono">{String(agent.model ?? '—')}</span>
            </div>
            <div className="flex justify-between border-b border-border/50 pb-1.5">
              <span className="text-muted-foreground uppercase font-bold text-[9px]">Persona</span>
              <span className="text-foreground">{String(agent.persona ?? '—')}</span>
            </div>
            <div className="flex justify-between border-b border-border/50 pb-1.5">
              <span className="text-muted-foreground uppercase font-bold text-[9px]">
                Raciocínio
              </span>
              <span className="text-foreground">{String(agent.reasoning ?? '—')}</span>
            </div>
            <div className="flex justify-between border-b border-border/50 pb-1.5">
              <span className="text-muted-foreground uppercase font-bold text-[9px]">Versão</span>
              <span className="text-foreground font-mono">v{String(agent.version ?? '1')}</span>
            </div>
          </div>
        </div>
        <div className="bg-card border border-border p-5 rounded-xl shadow-nexus-sm hover:shadow-nexus-md transition-shadow">
          <div className="flex items-center gap-2 mb-4">
            <Bot className="h-4 w-4 text-nexus-purple" />
            <h3 className="text-body-sm font-bold text-foreground">Taxonomia & Tags</h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(agent.tags ?? []).map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 rounded-md bg-nexus-purple/10 text-nexus-purple text-meta font-bold border border-nexus-purple/20"
              >
                {tag}
              </span>
            ))}
            {(agent.tags ?? []).length === 0 && (
              <p className="text-meta text-muted-foreground italic">Nenhuma tag atribuída</p>
            )}
          </div>
        </div>
      </div>

      {/* Agent Metrics — rich panel with charts, SLO and daily history */}
      <AgentRichMetrics agentId={id!} agentName={agent.name} days={14} />
      <AgentSandboxTab agentId={id!} agentName={agent.name} />
      <SavedTestRunsPanel agentId={id!} agentName={agent.name} />
      <VersionHistory agentId={id!} />

      <SimulationResultDialog
        open={simOpen}
        onOpenChange={setSimOpen}
        summary={simSummary}
        running={simRunning}
        onRun={handleRunSimulation}
        agentName={agent.name}
        agentId={id}
      />
    </div>
  );
}

function VersionHistory({ agentId }: { agentId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [diffOpen, setDiffOpen] = useState(false);
  const [rollbackOpen, setRollbackOpen] = useState(false);
  // Granular: usuário escolhe quais grupos copiar do snapshot anterior.
  const [copyPrompt, setCopyPrompt] = useState(true);
  const [copyTools, setCopyTools] = useState(true);
  const [copyModel, setCopyModel] = useState(true);
  // Garante que o preset padrão é aplicado apenas uma vez por abertura — evita
  // sobrescrever ajustes manuais que o usuário fez depois.
  const [presetAutoApplied, setPresetAutoApplied] = useState(false);
  // Changelog editável: texto controlado + flag indicando se foi customizado.
  const [summaryDraft, setSummaryDraft] = useState('');
  const [summaryEdited, setSummaryEdited] = useState(false);
  // Acknowledge para riscos high/critical — força o usuário a marcar
  // explicitamente que revisou os itens em vermelho/âmbar.
  const [riskAck, setRiskAck] = useState(false);
  // Overrides aplicados via "correções rápidas" das validações — repassados
  // para `restoreAgentVersion` via `configOverrides` / `modelOverride`.
  const [fixOverrides, setFixOverrides] = useState<{
    config: Partial<{
      temperature: number | null;
      max_tokens: number | null;
      reasoning: string | null;
      tools: DbRow[] | null;
    }>;
    model?: string | null;
  }>({ config: {} });

  // Reset das opções a cada abertura do diálogo. O default volta para "tudo
  // marcado" — se o usuário tiver um preset padrão, o `RestorePresetMenu` o
  // aplica automaticamente via `onPresetsLoaded` assim que a query resolver.
  useEffect(() => {
    if (rollbackOpen) {
      setCopyPrompt(true);
      setCopyTools(true);
      setCopyModel(true);
      setSummaryEdited(false);
      setSummaryDraft('');
      setPresetAutoApplied(false);
      setRiskAck(false);
      setFixOverrides({ config: {} });
    }
  }, [rollbackOpen]);

  // Reset do acknowledge e dos overrides sempre que mudar a versão de
  // origem ou os campos selecionados — qualquer mudança invalida a
  // revisão e as correções rápidas anteriores.
  useEffect(() => {
    setRiskAck(false);
    setFixOverrides({ config: {} });
  }, [copyPrompt, copyTools, copyModel]);

  const { data: versions = [], isLoading } = useQuery({
    queryKey: ['agent_versions', agentId],
    queryFn: () => getAgentVersions(agentId, 20),
  });

  // Reusa o cache do parent — evita refetch só para pegar o nome.
  const cachedAgent = queryClient.getQueryData<{ name?: string }>(['agent', agentId]);
  const agentName = cachedAgent?.name ?? 'Agente';

  const current: AgentVersion | undefined = versions[0];
  const previous: AgentVersion | undefined = versions[1];
  const nextVersionNumber = (current?.version ?? 0) + 1;

  // Memoizado: o objeto literal mudava a cada render e invalidava os useMemo abaixo.
  const restoreOptions = useMemo(
    () => ({ copyPrompt, copyTools, copyModel }),
    [copyPrompt, copyTools, copyModel],
  );
  const hasAnyOptionSelected = copyPrompt || copyTools || copyModel;

  // Diff calculado uma vez para alimentar tanto o preview quanto o changelog.
  // Memoizado para evitar cálculos pesados a cada re-render do componente pai.
  const restoreDiff = useMemo(() => {
    if (!previous || !current || !hasAnyOptionSelected) return null;
    return computeRestoreDiff(current, previous, restoreOptions);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: run-on-mount/derived deps; adding unstable deps would loop
  }, [current, previous, restoreOptions]);

  // Validação pré-restore — sempre revalida quando muda a origem, os campos
  // selecionados ou quando uma correção rápida (fixOverrides) é aplicada.
  const validation = useMemo(() => {
    if (!previous) return null;
    return validateRestore(current, previous, restoreOptions, fixOverrides);
  }, [current, previous, restoreOptions, fixOverrides]);

  const restoreBlocked = !!validation?.blocked;

  // Gate adicional: rollbacks high/critical exigem ack explícito do usuário.
  const requiresHighRiskAck = useMemo(() => {
    return (
      !!restoreDiff &&
      (restoreDiff.overallRisk === 'high' || restoreDiff.overallRisk === 'critical')
    );
  }, [restoreDiff]);

  const ackBlocked = requiresHighRiskAck && !riskAck;

  const rollbackMut = useMutation({
    mutationFn: () =>
      restoreAgentVersion(agentId, previous!, current, {
        ...restoreOptions,
        customSummary:
          summaryEdited &&
          summaryDraft.trim() &&
          summaryDraft.trim() !== buildAutoSummary(previous!.version, restoreOptions)
            ? summaryDraft.trim()
            : undefined,
        configOverrides:
          Object.keys(fixOverrides.config).length > 0 ? fixOverrides.config : undefined,
        modelOverride: fixOverrides.model !== undefined ? fixOverrides.model : undefined,
      }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['agent_versions', agentId] });
      queryClient.invalidateQueries({ queryKey: ['agent', agentId] });
      setRollbackOpen(false);
      // Toast com ação para abrir a timeline já destacando a nova versão.
      const shortSummary = summarizeRestoreOptions(restoreOptions);
      toast.success(`Rollback: ${shortSummary}`, {
        description: `v${data.version} criada a partir de v${previous!.version}.`,
        action: {
          label: 'Ver na timeline',
          onClick: () => navigate(`/agents/${agentId}/versions/v/${data.id}`),
        },
        duration: 6000,
      });
    },
    onError: (e: Error) => toast.error(e.message || 'Falha no rollback'),
  });

  if (isLoading || versions.length === 0) return null;

  const canRollback = !!previous && !!current;

  return (
    <>
      <div className="nexus-card">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-body-sm font-heading font-semibold text-foreground">
            Histórico de Versões
          </h3>
          <div className="flex items-center gap-1.5">
            {canRollback && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-meta h-7 border-nexus-amber/40 text-nexus-amber hover:bg-nexus-amber/10 hover:text-nexus-amber"
                onClick={() => setRollbackOpen(true)}
                disabled={rollbackMut.isPending}
                title={`Restaurar v${previous.version} criando v${nextVersionNumber}`}
              >
                {rollbackMut.isPending ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Undo2 className="h-3 w-3" />
                )}
                Rollback v{previous.version}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-meta h-7"
              onClick={() => navigate(`/agents/${agentId}/versions`)}
            >
              <GitBranch className="h-3 w-3" /> Gerenciar versões
            </Button>
            {versions.length >= 2 && (
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 text-meta h-7"
                onClick={() => setDiffOpen(true)}
              >
                <GitCompare className="h-3 w-3" /> Comparar
              </Button>
            )}
          </div>
        </div>
        <div className="space-y-2 max-h-[250px] overflow-y-auto">
          {versions.map((v, i) => (
            <div
              key={v.id}
              className={`flex items-center justify-between py-2 px-3 rounded-lg text-meta ${i === 0 ? 'bg-primary/10 border border-primary/20' : 'bg-secondary/30'}`}
            >
              <div className="flex items-center gap-3">
                <span className="font-mono font-bold text-foreground">v{v.version}</span>
                <span className="text-muted-foreground">{String(v.model ?? '')}</span>
                {v.change_summary && (
                  <span className="text-muted-foreground truncate max-w-[200px]">
                    {String(v.change_summary)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground text-meta">
                  {new Date(v.created_at).toLocaleDateString('pt-BR')}
                </span>
              </div>
            </div>
          ))}
        </div>
        <VersionDiffDialog
          open={diffOpen}
          onOpenChange={setDiffOpen}
          agentId={agentId}
          versions={
            versions as unknown as Array<{
              id: string;
              version: number;
              model: string | null;
              persona: string | null;
              mission: string | null;
              config: Record<string, unknown>;
              change_summary: string | null;
              created_at: string;
            }>
          }
        />

        <AlertDialog open={rollbackOpen} onOpenChange={setRollbackOpen}>
          <AlertDialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <Undo2 className="h-4 w-4 text-nexus-amber" aria-hidden />
                Rollback rápido para v{previous?.version}
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-3 text-body-sm">
                  <p>
                    Será criada uma nova versão{' '}
                    <span className="font-mono font-semibold text-foreground">
                      v{nextVersionNumber}
                    </span>{' '}
                    copiando os campos selecionados de{' '}
                    <span className="font-mono font-semibold text-foreground">
                      v{previous?.version}
                    </span>
                    .
                  </p>
                  <div className="rounded-lg bg-secondary/40 p-3 text-meta space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Atual</span>
                      <span className="font-mono text-foreground">
                        v{current?.version} · {String(current?.model ?? '—')}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Origem do rollback</span>
                      <span className="font-mono text-foreground">
                        v{previous?.version} · {String(previous?.model ?? '—')}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Nova versão</span>
                      <span className="font-mono text-nexus-emerald">v{nextVersionNumber}</span>
                    </div>
                  </div>

                  {/* Seleção granular de campos a copiar — desmarcar tudo bloqueia o rollback */}
                  <fieldset className="rounded-lg border border-border bg-card/40 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 px-1">
                      <legend className="text-meta font-semibold uppercase tracking-wider text-foreground p-0">
                        Campos a copiar
                      </legend>
                      {/* Presets: aplica/salva combinações em 1 clique. O onPresetsLoaded
                        roda só uma vez por abertura para auto-aplicar o default. */}
                      <RestorePresetMenu
                        current={restoreOptions}
                        onApply={(p) => {
                          setCopyPrompt(p.copyPrompt);
                          setCopyTools(p.copyTools);
                          setCopyModel(p.copyModel);
                        }}
                        onPresetsLoaded={(list) => {
                          if (presetAutoApplied) return;
                          setPresetAutoApplied(true);
                          const def = list.find((p) => p.is_default);
                          if (def) {
                            setCopyPrompt(def.copy_prompt);
                            setCopyTools(def.copy_tools);
                            setCopyModel(def.copy_model);
                          }
                        }}
                        disabled={rollbackMut.isPending}
                      />
                    </div>
                    <RestoreOptionRow
                      id="opt-prompt"
                      icon={MessageSquare}
                      label="Prompt"
                      description="System prompt, prompt legado e missão"
                      checked={copyPrompt}
                      onChange={setCopyPrompt}
                      disabled={rollbackMut.isPending}
                    />
                    <RestoreOptionRow
                      id="opt-tools"
                      icon={Wrench}
                      label="Ferramentas"
                      description="Lista de tools/functions ativas"
                      checked={copyTools}
                      onChange={setCopyTools}
                      disabled={rollbackMut.isPending}
                    />
                    <RestoreOptionRow
                      id="opt-model"
                      icon={Cpu}
                      label="Modelo & parâmetros"
                      description="Modelo, persona, temperature, max_tokens, reasoning"
                      checked={copyModel}
                      onChange={setCopyModel}
                      disabled={rollbackMut.isPending}
                    />
                    {!hasAnyOptionSelected && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-meta text-destructive"
                      >
                        <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" aria-hidden />
                        <span>
                          Selecione ao menos um campo para restaurar — sem nada marcado o rollback
                          não tem efeito.
                        </span>
                      </div>
                    )}
                  </fieldset>

                  {/* Validação pré-restore — sempre visível quando há origem e ao menos
                    um campo marcado, para que o usuário veja erros antes de tudo. */}
                  {previous && hasAnyOptionSelected && validation && (
                    <RestoreValidationPanel
                      validation={validation}
                      onApplyFix={(fix) => {
                        // Cada quick-fix mapeia para 1) toggle de checkbox de
                        // grupo OU 2) registro de override (config/model) que
                        // será aplicado pelo `restoreAgentVersion`.
                        switch (fix.kind) {
                          case 'uncheck-prompt':
                            setCopyPrompt(false);
                            break;
                          case 'uncheck-tools':
                            setCopyTools(false);
                            break;
                          case 'uncheck-model':
                            setCopyModel(false);
                            break;
                          case 'set-temperature':
                            setFixOverrides((prev) => ({
                              ...prev,
                              config: { ...prev.config, temperature: fix.value },
                            }));
                            break;
                          case 'set-max-tokens':
                            setFixOverrides((prev) => ({
                              ...prev,
                              config: { ...prev.config, max_tokens: fix.value },
                            }));
                            break;
                          case 'clear-reasoning':
                            setFixOverrides((prev) => ({
                              ...prev,
                              config: { ...prev.config, reasoning: null },
                            }));
                            break;
                          case 'set-model':
                          case 'suggest-model':
                            setFixOverrides((prev) => ({ ...prev, model: fix.value }));
                            break;
                        }
                      }}
                    />
                  )}

                  {previous && hasAnyOptionSelected && restoreDiff && (
                    <>
                      <RestoreDiffPreview
                        current={current}
                        source={previous}
                        options={restoreOptions}
                      />
                      {/* Etapa extra de confirmação para risco high/critical:
                        lista os badges vermelho/âmbar e exige checkbox de revisão. */}
                      <HighRiskAcknowledge
                        diff={restoreDiff}
                        acknowledged={riskAck}
                        onAcknowledgedChange={setRiskAck}
                        disabled={rollbackMut.isPending}
                      />
                      {/* Impacto operacional — traduz a diff de configuração em
                        consequências reais (sessões afetadas, tools em uso,
                        métricas de modelo) puxando traces dos últimos 7d. */}
                      <BehaviorImpactPanel
                        agentId={agentId}
                        diff={restoreDiff}
                        options={restoreOptions}
                      />
                      <RestoreChangelogEditor
                        sourceVersion={previous.version}
                        nextVersion={nextVersionNumber}
                        diff={restoreDiff}
                        options={restoreOptions}
                        value={summaryDraft}
                        onChange={setSummaryDraft}
                        edited={summaryEdited}
                        onEditedChange={setSummaryEdited}
                        disabled={rollbackMut.isPending}
                      />
                      {/* Resumo copiável para alinhar com o time antes de confirmar.
                        Gera markdown com antes/depois, top riscos e validações. */}
                      <RestoreSummaryShare
                        agentName={agentName}
                        current={current}
                        source={previous}
                        nextVersion={nextVersionNumber}
                        diff={restoreDiff}
                        options={restoreOptions}
                        validation={validation}
                      />
                    </>
                  )}
                  <p className="text-meta text-muted-foreground">
                    Nenhum histórico será apagado — o rollback é não destrutivo.
                  </p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={rollbackMut.isPending}>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  rollbackMut.mutate();
                }}
                disabled={
                  rollbackMut.isPending || !hasAnyOptionSelected || restoreBlocked || ackBlocked
                }
                className="gap-1.5"
                title={
                  !hasAnyOptionSelected
                    ? 'Selecione ao menos um campo'
                    : restoreBlocked
                      ? `Resolva ${validation?.errors.length ?? 0} erro(s) de validação para continuar`
                      : ackBlocked
                        ? 'Revise e confirme os itens de risco alto/crítico'
                        : undefined
                }
              >
                {rollbackMut.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Undo2 className="h-3.5 w-3.5" />
                )}
                {restoreBlocked
                  ? 'Bloqueado por validação'
                  : ackBlocked
                    ? 'Revisão de risco pendente'
                    : 'Confirmar rollback'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      <RestoreHistorySection agentId={agentId} versions={versions as AgentVersion[]} />
    </>
  );
}

interface RestoreOptionRowProps {
  id: string;
  icon: typeof MessageSquare;
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}

function RestoreOptionRow({
  id,
  icon: Icon,
  label,
  description,
  checked,
  onChange,
  disabled,
}: RestoreOptionRowProps) {
  return (
    <label
      htmlFor={id}
      className={`flex items-start gap-2.5 rounded-md border px-2.5 py-2 text-meta cursor-pointer transition-colors ${
        checked
          ? 'border-primary/40 bg-primary/5 hover:bg-primary/10'
          : 'border-border bg-background/40 hover:bg-secondary/40'
      } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
    >
      <Checkbox
        id={id}
        checked={checked}
        onCheckedChange={(v) => onChange(v === true)}
        disabled={disabled}
        className="mt-0.5"
      />
      <Icon
        className={`h-3.5 w-3.5 mt-0.5 shrink-0 ${checked ? 'text-primary' : 'text-muted-foreground'}`}
        aria-hidden
      />
      <div className="min-w-0">
        <p className="font-medium text-foreground">{label}</p>
        <p className="text-meta text-muted-foreground leading-snug">{description}</p>
      </div>
    </label>
  );
}
