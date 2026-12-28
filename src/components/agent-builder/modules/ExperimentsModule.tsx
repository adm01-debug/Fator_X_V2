import { useState } from 'react';
import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import { SectionTitle, NexusBadge, EmptyState } from '../ui';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Loader2, Plus, Play, Pause, CheckCircle, Trash2, Trophy, FlaskConical, Activity, DollarSign, Clock, Star } from 'lucide-react';
import {
  useExperiments,
  useExperimentRuns,
  useCreateExperiment,
  useUpdateExperimentStatus,
  useDeclareWinner,
  useDeleteExperiment,
  useRunExperiment,
  computeVariantStats,
  type AgentExperiment,
  type ExperimentVariant,
} from '@/hooks/useAgentExperiments';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { toast } from 'sonner';

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  draft: { label: 'Rascunho', className: 'bg-muted text-muted-foreground' },
  running: { label: 'Executando', className: 'bg-nexus-emerald/10 text-nexus-emerald border-nexus-emerald/30' },
  paused: { label: 'Pausado', className: 'bg-nexus-amber/10 text-nexus-amber border-nexus-amber/30' },
  completed: { label: 'Concluído', className: 'bg-primary/10 text-primary border-primary/30' },
};

export function ExperimentsModule() {
  const agent = useAgentBuilderStore((s) => s.agent);
  const updateAgent = useAgentBuilderStore((s) => s.updateAgent);
  const agentId = agent.id as string | undefined;

  const { data: experiments = [], isLoading, error, refetch } = useExperiments(agentId);
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selected = experiments.find((e) => e.id === selectedId) ?? experiments[0];

  const handleApplyWinner = (exp: AgentExperiment) => {
    if (!exp.winner) return;
    const cfg = exp.winner === 'a' ? exp.variant_a_config : exp.variant_b_config;
    updateAgent(cfg as Partial<typeof agent>);
    toast.success(`Configuração da Variante ${exp.winner.toUpperCase()} aplicada ao agente`);
  };

  if (!agentId) {
    return (
      <div className="space-y-6">
        <SectionTitle icon="🧪" title="Experimentos A/B" subtitle="Compare duas variantes do agente." />
        <EmptyState
          icon="🧪"
          title="Salve o agente primeiro"
          description="Você precisa salvar o agente antes de criar experimentos."
        />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section>
        <div className="flex items-start justify-between gap-4 mb-4">
          <SectionTitle
            icon="🧪"
            title="Experimentos A/B"
            subtitle="Compare duas variantes do agente com split de tráfego e métricas."
            badge={<NexusBadge color="blue">{experiments.length} experimentos</NexusBadge>}
          />
          <Button onClick={() => setCreateOpen(true)} className="gap-1.5 shrink-0">
            <Plus className="h-4 w-4" /> Novo experimento
          </Button>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : error ? (
          <QueryErrorState error={error} onRetry={refetch} />
        ) : experiments.length === 0 ? (
          <EmptyState
            icon="⚗️"
            title="Nenhum experimento ainda"
            description="Crie seu primeiro teste A/B para comparar variantes do agente."
            actionLabel="Criar experimento"
            onAction={() => setCreateOpen(true)}
          />
        ) : (
          <div className="space-y-2">
            {experiments.map((exp) => {
              const st = STATUS_STYLES[exp.status];
              const isActive = selected?.id === exp.id;
              return (
                <button
                  key={exp.id}
                  onClick={() => setSelectedId(exp.id)}
                  className={`w-full text-left rounded-lg border px-4 py-3 transition-all ${
                    isActive ? 'border-primary bg-primary/5' : 'border-border bg-card hover:border-primary/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-body-sm font-medium text-foreground truncate">{exp.name}</p>
                        <Badge variant="outline" className={`text-meta ${st.className}`}>
                          {st.label}
                        </Badge>
                        {exp.winner && (
                          <Badge className="text-meta gap-1 bg-nexus-amber/15 text-nexus-amber border-nexus-amber/30">
                            <Trophy className="h-3 w-3" /> Vencedor: {exp.winner.toUpperCase()}
                          </Badge>
                        )}
                      </div>
                      {exp.description && (
                        <p className="text-meta text-muted-foreground truncate mt-0.5">{exp.description}</p>
                      )}
                    </div>
                    <span className="text-meta text-muted-foreground shrink-0">
                      Split A {exp.traffic_split}% / B {100 - exp.traffic_split}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {selected && (
        <ExperimentDetail experiment={selected} onApplyWinner={handleApplyWinner} />
      )}

      <CreateExperimentDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        agentId={agentId}
        currentConfig={agent as unknown as Record<string, unknown>}
      />
    </div>
  );
}

function ExperimentDetail({
  experiment,
  onApplyWinner,
}: {
  experiment: AgentExperiment;
  onApplyWinner: (e: AgentExperiment) => void;
}) {
  const { data: runs = [], isLoading, error, refetch } = useExperimentRuns(experiment.id);
  const runExperiment = useRunExperiment();
  const [testInput, setTestInput] = useState('');
  const updateStatus = useUpdateExperimentStatus();
  const declareWinner = useDeclareWinner();
  const del = useDeleteExperiment();

  const statsA = computeVariantStats(runs, 'a');
  const statsB = computeVariantStats(runs, 'b');
  const totalRuns = statsA.runs + statsB.runs;
  const pctA = totalRuns ? (statsA.runs / totalRuns) * 100 : 0;

  const canRun = experiment.status === 'draft' || experiment.status === 'paused';
  const canPause = experiment.status === 'running';
  const canComplete = experiment.status === 'running' || experiment.status === 'paused';

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <SectionTitle icon="📊" title="Detalhes do Experimento" subtitle={experiment.name} />
        <div className="flex items-center gap-2">
          {canRun && (
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={() => updateStatus.mutate({ id: experiment.id, status: 'running', agent_id: experiment.agent_id })}
            >
              <Play className="h-3.5 w-3.5" /> Iniciar
            </Button>
          )}
          {canPause && (
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={() => updateStatus.mutate({ id: experiment.id, status: 'paused', agent_id: experiment.agent_id })}
            >
              <Pause className="h-3.5 w-3.5" /> Pausar
            </Button>
          )}
          {canComplete && !experiment.winner && (
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={() => updateStatus.mutate({ id: experiment.id, status: 'completed', agent_id: experiment.agent_id })}
            >
              <CheckCircle className="h-3.5 w-3.5" /> Concluir
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            onClick={() => {
              if (confirm('Remover este experimento?')) del.mutate({ id: experiment.id, agent_id: experiment.agent_id });
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {error && (
        <QueryErrorState
          variant="inline"
          title="Não foi possível ler as execuções"
          error={error}
          onRetry={refetch}
        />
      )}

      {/* Cada execução passa pelo agente de verdade e grava a medição da variante sorteada. */}
      {experiment.status === 'running' ? (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const input = testInput.trim();
            if (!input) return;
            runExperiment.mutate({ experiment, input }, { onSuccess: () => setTestInput('') });
          }}
        >
          <Input
            value={testInput}
            onChange={(e) => setTestInput(e.target.value)}
            placeholder="Pergunta para o agente responder com a variante sorteada"
            aria-label="Pergunta de teste do experimento"
            className="text-body-sm"
          />
          <Button
            type="submit"
            size="sm"
            className="gap-1.5 shrink-0"
            disabled={runExperiment.isPending || !testInput.trim()}
          >
            {runExperiment.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            Executar teste
          </Button>
        </form>
      ) : (
        totalRuns === 0 &&
        !isLoading &&
        !error && (
          <p className="text-meta text-muted-foreground">
            Nenhuma execução registrada. Inicie o experimento e envie perguntas de teste para medir
            as variantes.
          </p>
        )
      )}

      {/* Traffic split visualization */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-2">
        <div className="flex justify-between text-meta text-muted-foreground">
          <span>Distribuição de execuções</span>
          <span>{totalRuns} runs totais</span>
        </div>
        <div className="flex h-3 rounded-full overflow-hidden bg-muted">
          <div className="bg-primary transition-all" style={{ width: `${pctA}%` }} />
          <div
            className="bg-nexus-orange transition-all"
            style={{ width: `${totalRuns ? 100 - pctA : 0}%` }}
          />
        </div>
        <div className="flex justify-between text-meta">
          <span className="text-primary font-medium">A · {statsA.runs} runs</span>
          <span className="text-nexus-orange font-medium">B · {statsB.runs} runs</span>
        </div>
      </div>

      {/* Side-by-side metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <VariantPanel
          variant="a"
          label="Variante A (Controle)"
          color="primary"
          stats={statsA}
          totalRuns={totalRuns}
          isWinner={experiment.winner === 'a'}
          experiment={experiment}
          onDeclare={() => declareWinner.mutate({ id: experiment.id, winner: 'a', agent_id: experiment.agent_id })}
          onApply={() => onApplyWinner(experiment)}
        />
        <VariantPanel
          variant="b"
          label="Variante B (Teste)"
          color="nexus-orange"
          stats={statsB}
          totalRuns={totalRuns}
          isWinner={experiment.winner === 'b'}
          experiment={experiment}
          onDeclare={() => declareWinner.mutate({ id: experiment.id, winner: 'b', agent_id: experiment.agent_id })}
          onApply={() => onApplyWinner(experiment)}
        />
      </div>

      {isLoading && (
        <div className="flex justify-center py-4">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      )}
    </section>
  );
}

function VariantPanel({
  variant,
  label,
  color,
  stats,
  totalRuns,
  isWinner,
  experiment,
  onDeclare,
  onApply,
}: {
  variant: ExperimentVariant;
  label: string;
  color: 'primary' | 'nexus-orange';
  stats: ReturnType<typeof computeVariantStats>;
  totalRuns: number;
  isWinner: boolean;
  experiment: AgentExperiment;
  onDeclare: () => void;
  onApply: () => void;
}) {
  const config = (variant === 'a' ? experiment.variant_a_config : experiment.variant_b_config) as Record<string, unknown>;
  const sharePct = totalRuns > 0 ? (stats.runs / totalRuns) * 100 : 0;

  return (
    <div
      className={`rounded-xl border p-4 space-y-3 ${
        isWinner ? 'border-nexus-amber/50 bg-nexus-amber/5' : 'border-border bg-card'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className={`text-meta font-semibold text-${color}`}>{label}</p>
          {isWinner && (
            <Badge className="mt-1 gap-1 bg-nexus-amber/15 text-nexus-amber border-nexus-amber/30 text-meta">
              <Trophy className="h-3 w-3" /> Vencedor
            </Badge>
          )}
        </div>
        <span className="text-meta text-muted-foreground">{sharePct.toFixed(0)}%</span>
      </div>

      <Progress value={sharePct} className="h-1.5" />

      <div className="grid grid-cols-2 gap-2">
        <Metric icon={<Activity className="h-3.5 w-3.5" />} label="Runs" value={String(stats.runs)} />
        <Metric icon={<Clock className="h-3.5 w-3.5" />} label="Latência" value={stats.avgLatency ? `${stats.avgLatency}ms` : '—'} />
        <Metric icon={<DollarSign className="h-3.5 w-3.5" />} label="Custo méd." value={stats.avgCost ? `$${stats.avgCost.toFixed(4)}` : '—'} />
        <Metric icon={<Star className="h-3.5 w-3.5" />} label="Score méd." value={stats.avgScore ? stats.avgScore.toFixed(2) : '—'} />
      </div>

      {/* Config preview */}
      {Object.keys(config).length > 0 && (
        <details className="text-meta">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
            Ver configuração ({Object.keys(config).length} campos)
          </summary>
          <pre className="mt-2 p-2 rounded bg-muted/30 overflow-auto max-h-32 text-meta">
            {JSON.stringify(config, null, 2)}
          </pre>
        </details>
      )}

      <div className="flex gap-2 pt-1">
        {!experiment.winner && experiment.status !== 'draft' && stats.runs > 0 && (
          <Button size="sm" variant="outline" className="flex-1 text-meta gap-1" onClick={onDeclare}>
            <Trophy className="h-3 w-3" /> Declarar vencedor
          </Button>
        )}
        {isWinner && (
          <Button size="sm" className="flex-1 text-meta gap-1" onClick={onApply}>
            Aplicar ao agente
          </Button>
        )}
      </div>
    </div>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted/30 p-2">
      <div className="flex items-center gap-1 text-muted-foreground text-meta mb-0.5">
        {icon} {label}
      </div>
      <p className="text-body-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}

function CreateExperimentDialog({
  open,
  onOpenChange,
  agentId,
  currentConfig,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  agentId: string;
  currentConfig: Record<string, unknown>;
}) {
  const create = useCreateExperiment();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [split, setSplit] = useState(50);
  const [variantField, setVariantField] = useState<'model' | 'system_prompt' | 'temperature'>('model');
  const [valueA, setValueA] = useState('');
  const [valueB, setValueB] = useState('');

  const handleCreate = async () => {
    if (!name.trim()) {
      toast.error('Nome é obrigatório');
      return;
    }
    const a = valueA.trim() || String(currentConfig[variantField] ?? '');
    const b = valueB.trim();
    if (!b) {
      toast.error('Defina um valor para a Variante B');
      return;
    }

    const parseValue = (v: string) =>
      variantField === 'temperature' ? Number(v) : v;

    await create.mutateAsync({
      agent_id: agentId,
      name: name.trim(),
      description: description.trim(),
      traffic_split: split,
      variant_a_config: { [variantField]: parseValue(a) },
      variant_b_config: { [variantField]: parseValue(b) },
    });
    setName('');
    setDescription('');
    setValueA('');
    setValueB('');
    setSplit(50);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-primary" /> Novo experimento A/B
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-meta">Nome</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Modelo flash vs pro"
              className="text-body-sm"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-meta">Descrição (opcional)</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Hipótese a ser testada..."
              className="text-body-sm min-h-[60px]"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-meta">Campo a comparar</Label>
            <Select value={variantField} onValueChange={(v) => setVariantField(v as typeof variantField)}>
              <SelectTrigger className="text-body-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="model">Modelo (model)</SelectItem>
                <SelectItem value="system_prompt">System prompt</SelectItem>
                <SelectItem value="temperature">Temperatura</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-meta text-primary">Variante A (controle)</Label>
              {variantField === 'system_prompt' ? (
                <Textarea
                  value={valueA}
                  onChange={(e) => setValueA(e.target.value)}
                  placeholder={String(currentConfig[variantField] ?? '(atual)')}
                  className="text-meta min-h-[80px]"
                />
              ) : (
                <Input
                  value={valueA}
                  onChange={(e) => setValueA(e.target.value)}
                  placeholder={String(currentConfig[variantField] ?? '(atual)')}
                  className="text-body-sm"
                />
              )}
            </div>
            <div className="space-y-1.5">
              <Label className="text-meta text-nexus-orange">Variante B (teste)</Label>
              {variantField === 'system_prompt' ? (
                <Textarea
                  value={valueB}
                  onChange={(e) => setValueB(e.target.value)}
                  placeholder="Novo valor..."
                  className="text-meta min-h-[80px]"
                />
              ) : (
                <Input
                  value={valueB}
                  onChange={(e) => setValueB(e.target.value)}
                  placeholder="Novo valor..."
                  className="text-body-sm"
                />
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-meta">
              <Label>Split de tráfego</Label>
              <span className="text-muted-foreground">
                A {split}% / B {100 - split}%
              </span>
            </div>
            <Slider value={[split]} onValueChange={(v) => setSplit(v[0])} min={10} max={90} step={5} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleCreate} disabled={create.isPending} className="gap-1.5">
            {create.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Criar experimento
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
