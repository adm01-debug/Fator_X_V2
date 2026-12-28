import { useEffect, useMemo, useState } from 'react';
import {
  History,
  Trash2,
  Eye,
  GitCompare,
  FlaskConical,
  ArrowUp,
  ArrowDown,
  Minus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  listSavedRuns,
  deleteRun,
  subscribeSavedRuns,
  type SavedTestRun,
} from '@/services/savedTestRunsStore';
import { SimulationResultDialog } from './SimulationResultDialog';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { formatNumber, formatPercent } from '@/lib/format';

interface Props {
  agentId: string;
  agentName: string;
}

function formatCost(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return 'sem preço';
  if (v >= 1) return `$${formatNumber(v, 2)}`;
  return `$${formatNumber(v, 4)}`;
}

function successColor(rate: number): string {
  if (rate >= 90) return 'text-nexus-emerald';
  if (rate >= 70) return 'text-nexus-amber';
  return 'text-destructive';
}

export function SavedTestRunsPanel({ agentId, agentName }: Props) {
  const [runs, setRuns] = useState<SavedTestRun[]>(() => listSavedRuns(agentId));
  const [viewing, setViewing] = useState<SavedTestRun | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  useEffect(() => {
    setRuns(listSavedRuns(agentId));
    return subscribeSavedRuns(agentId, () => setRuns(listSavedRuns(agentId)));
  }, [agentId]);

  const compareSelected = useMemo(
    () => compareIds.map((id) => runs.find((r) => r.id === id)).filter(Boolean) as SavedTestRun[],
    [compareIds, runs],
  );

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) {
        toast.info('Selecione no máximo 2 runs para comparar');
        return prev;
      }
      return [...prev, id];
    });
  };

  const handleDelete = (run: SavedTestRun) => {
    deleteRun(agentId, run.id);
    setCompareIds((prev) => prev.filter((x) => x !== run.id));
    toast.success('Run excluído');
  };

  if (runs.length === 0) {
    return (
      <div className="p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
            <History className="h-4 w-4 text-primary" aria-hidden="true" />
            Test Runs salvos
          </h3>
        </div>
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <FlaskConical className="h-8 w-8 text-muted-foreground mb-2" aria-hidden="true" />
          <p className="text-meta text-muted-foreground">
            Nenhum run salvo ainda. Use{' '}
            <span className="font-medium text-foreground">Simular run</span> e salve o resultado
            para comparar depois.
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="bg-card border border-border rounded-xl shadow-nexus-sm overflow-hidden">
        <div className="flex items-center justify-between p-6 border-b border-border/50 flex-wrap gap-2 bg-secondary/5">
          <h3 className="text-body-sm font-bold text-foreground flex items-center gap-2">
            <History className="h-4 w-4 text-primary" aria-hidden="true" />
            Histórico de Testes & Simulações
            <span className="text-meta bg-secondary px-1.5 py-0.5 rounded-full font-mono text-muted-foreground">
              {runs.length}
            </span>
          </h3>
          <div className="flex items-center gap-2">
            {compareIds.length > 0 && (
              <span className="text-meta text-muted-foreground">
                {compareIds.length}/2 selecionados
              </span>
            )}
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-meta gap-1.5"
              disabled={compareSelected.length !== 2}
              onClick={() => setCompareOpen(true)}
            >
              <GitCompare className="h-3 w-3" /> Comparar
            </Button>
          </div>
        </div>
        <div className="p-6">
          <div className="rounded-xl border border-border/50 overflow-hidden shadow-nexus-inner">
            <div className="max-h-[320px] overflow-y-auto">
              <Table className="w-full text-meta">
                <TableHeader className="bg-secondary/40 sticky top-0">
                  <TableRow className="text-left text-muted-foreground border-b border-border/50">
                    <TableHead scope="col" className="py-2 px-2 font-medium w-8"></TableHead>
                    <TableHead scope="col" className="py-2 px-2 font-medium">
                      Nome
                    </TableHead>
                    <TableHead scope="col" className="py-2 px-2 font-medium">
                      Data
                    </TableHead>
                    <TableHead scope="col" className="py-2 px-2 font-medium text-right">
                      Runs
                    </TableHead>
                    <TableHead scope="col" className="py-2 px-2 font-medium text-right">
                      Sucesso
                    </TableHead>
                    <TableHead scope="col" className="py-2 px-2 font-medium text-right">
                      Latência
                    </TableHead>
                    <TableHead scope="col" className="py-2 px-2 font-medium text-right">
                      Custo
                    </TableHead>
                    <TableHead scope="col" className="py-2 px-2 font-medium w-20"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {runs.map((run) => {
                    const checked = compareIds.includes(run.id);
                    return (
                      <TableRow
                        key={run.id}
                        className="border-b border-border/30 last:border-0 hover:bg-secondary/20"
                      >
                        <TableCell className="py-1.5 px-2">
                          <Input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCompare(run.id)}
                            className="h-3.5 w-3.5 cursor-pointer"
                            aria-label={`Selecionar ${run.name} para comparação`}
                          />
                        </TableCell>
                        <TableCell
                          className="py-1.5 px-2 text-foreground font-medium truncate max-w-[200px]"
                          title={run.name}
                        >
                          {run.name}
                        </TableCell>
                        <TableCell className="py-1.5 px-2 text-muted-foreground tabular-nums">
                          {new Date(run.savedAt).toLocaleString('pt-BR', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </TableCell>
                        <TableCell className="py-1.5 px-2 text-right tabular-nums text-muted-foreground">
                          {run.summary.total}
                        </TableCell>
                        <TableCell
                          className={`py-1.5 px-2 text-right tabular-nums font-semibold ${successColor(run.summary.successRate)}`}
                        >
                          {formatPercent(run.summary.successRate, 0, 'cem')}%
                        </TableCell>
                        <TableCell className="py-1.5 px-2 text-right tabular-nums text-muted-foreground">
                          {run.summary.avgLatency}ms
                        </TableCell>
                        <TableCell className="py-1.5 px-2 text-right tabular-nums text-muted-foreground">
                          {formatCost(run.summary.totalCost)}
                        </TableCell>
                        <TableCell className="py-1.5 px-2 text-right">
                          <div className="flex items-center justify-end gap-0.5">
                            <button
                              type="button"
                              onClick={() => setViewing(run)}
                              className="p-1 rounded hover:bg-secondary/60 text-muted-foreground hover:text-foreground transition-colors"
                              aria-label={`Ver detalhes de ${run.name}`}
                              title="Ver detalhes"
                            >
                              <Eye className="h-3 w-3" aria-hidden="true" />
                            </button>
                            <ConfirmDialog
                              trigger={
                                <button
                                  type="button"
                                  className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                                  aria-label={`Excluir ${run.name}`}
                                  title="Excluir"
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                </button>
                              }
                              title={`Excluir o run “${run.name}”?`}
                              description="Os resultados salvos deste teste saem do histórico de comparação. Não dá para desfazer."
                              confirmLabel="Excluir"
                              variant="destructive"
                              onConfirm={() => handleDelete(run)}
                            />
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>

          <p className="text-meta text-muted-foreground/70 mt-2">
            Marque até 2 runs nas caixas e clique em Comparar para ver as diferenças. Salvos
            localmente neste navegador.
          </p>
        </div>
      </div>

      {/* Visualizar detalhes — reusa o diálogo de simulação em modo somente leitura */}
      {viewing && (
        <SimulationResultDialog
          open={!!viewing}
          onOpenChange={(o) => !o && setViewing(null)}
          summary={viewing.summary}
          running={false}
          onRun={() => toast.info('Use “Simular run” no header para nova execução.')}
          agentName={agentName}
          readOnlyTitle={`${viewing.name} · salvo em ${new Date(viewing.savedAt).toLocaleString('pt-BR')}`}
          hideRunControls
        />
      )}

      {/* Comparação lado a lado */}
      {compareSelected.length === 2 && (
        <CompareDialog
          open={compareOpen}
          onOpenChange={setCompareOpen}
          a={compareSelected[0]}
          b={compareSelected[1]}
        />
      )}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────
function CompareDialog({
  open,
  onOpenChange,
  a,
  b,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  a: SavedTestRun;
  b: SavedTestRun;
}) {
  // Garante ordem cronológica: mais antigo (base) → mais recente (atual)
  const [base, current] = a.savedAt < b.savedAt ? [a, b] : [b, a];

  // `number | null` porque custo pode ser desconhecido (modelo sem preço em
  // `model_pricing`); o delta vira "—" em vez de NaN nesse caso.
  const rows: Array<{
    label: string;
    baseVal: number | null;
    currVal: number | null;
    format: (v: number | null) => string;
    higherIsBetter: boolean;
    suffix?: string;
    precision?: number;
  }> = [
    {
      label: 'Taxa de sucesso',
      baseVal: base.summary.successRate,
      currVal: current.summary.successRate,
      format: (v) => (v === null ? '—' : `${formatPercent(v, 1, 'cem')}`),
      higherIsBetter: true,
      suffix: 'pp',
      precision: 2,
    },
    {
      label: 'Latência média',
      baseVal: base.summary.avgLatency,
      currVal: current.summary.avgLatency,
      format: (v) => (v === null ? '—' : `${Math.round(v)}ms`),
      higherIsBetter: false,
      suffix: 'ms',
    },
    {
      label: 'p95 latência',
      baseVal: base.summary.p95Latency,
      currVal: current.summary.p95Latency,
      format: (v) => (v === null ? '—' : `${Math.round(v)}ms`),
      higherIsBetter: false,
      suffix: 'ms',
    },
    {
      label: 'Custo total',
      baseVal: base.summary.totalCost,
      currVal: current.summary.totalCost,
      format: formatCost,
      higherIsBetter: false,
      suffix: '$',
      precision: 4,
    },
    {
      label: 'Tokens totais',
      baseVal: base.summary.totalTokens,
      currVal: current.summary.totalTokens,
      format: (v) => (v === null ? '—' : Math.round(v).toLocaleString('pt-BR')),
      higherIsBetter: false,
      suffix: '',
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-primary" aria-hidden="true" />
            Comparar Test Runs
          </DialogTitle>
          <DialogDescription>
            Variação calculada de <span className="font-medium text-foreground">{base.name}</span>{' '}
            (base) → <span className="font-medium text-foreground">{current.name}</span> (atual).
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <RunMiniCard run={base} label="Base" />
          <RunMiniCard run={current} label="Atual" />
        </div>

        <div className="rounded-lg border border-border/50 overflow-hidden">
          <Table className="w-full text-meta">
            <TableHeader className="bg-secondary/40">
              <TableRow className="text-left text-muted-foreground border-b border-border/50">
                <TableHead scope="col" className="py-2 px-3 font-medium">
                  Métrica
                </TableHead>
                <TableHead scope="col" className="py-2 px-3 font-medium text-right">
                  Base
                </TableHead>
                <TableHead scope="col" className="py-2 px-3 font-medium text-right">
                  Atual
                </TableHead>
                <TableHead scope="col" className="py-2 px-3 font-medium text-right">
                  Variação
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const isSuccessRate = r.label === 'Taxa de sucesso';
                const semCusto = r.baseVal === null || r.currVal === null;
                const deltaAbs = semCusto ? 0 : (r.currVal as number) - (r.baseVal as number);
                // Para taxa de sucesso usamos pp (diferença absoluta). Outros usam % relativo.
                const deltaDisplay = semCusto
                  ? '—'
                  : isSuccessRate
                    ? `${deltaAbs >= 0 ? '+' : ''}${formatNumber(deltaAbs, 2)}pp`
                    : r.baseVal === 0
                      ? deltaAbs === 0
                        ? '—'
                        : deltaAbs > 0
                          ? '+∞'
                          : '-∞'
                      : `${deltaAbs >= 0 ? '+' : ''}${((deltaAbs / (r.baseVal as number)) * 100).toFixed(1)}%`;

                const threshold = isSuccessRate
                  ? 0.1
                  : Math.max(0.01, Math.abs(r.baseVal ?? 0) * 0.005);
                const isFlat = Math.abs(deltaAbs) < threshold;
                const improved = !isFlat && (r.higherIsBetter ? deltaAbs > 0 : deltaAbs < 0);
                const tone = isFlat
                  ? 'text-muted-foreground'
                  : improved
                    ? 'text-nexus-emerald'
                    : 'text-destructive';
                const Icon = isFlat ? Minus : deltaAbs > 0 ? ArrowUp : ArrowDown;

                return (
                  <TableRow key={r.label} className="border-b border-border/30 last:border-0">
                    <TableCell className="py-2 px-3 text-foreground">{r.label}</TableCell>
                    <TableCell className="py-2 px-3 text-right tabular-nums text-muted-foreground">
                      {r.format(r.baseVal)}
                    </TableCell>
                    <TableCell className="py-2 px-3 text-right tabular-nums text-foreground font-medium">
                      {r.format(r.currVal)}
                    </TableCell>
                    <TableCell
                      className={`py-2 px-3 text-right tabular-nums font-semibold ${tone}`}
                    >
                      <span className="inline-flex items-center gap-1 justify-end">
                        <Icon className="h-3 w-3" aria-hidden="true" />
                        {deltaDisplay}
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RunMiniCard({ run, label }: { run: SavedTestRun; label: string }) {
  return (
    <div className="rounded-lg border border-border/50 bg-card/50 p-3">
      <p className="text-meta uppercase tracking-wider text-muted-foreground mb-1">{label}</p>
      <p className="text-body-sm font-semibold text-foreground truncate" title={run.name}>
        {run.name}
      </p>
      <p className="text-meta text-muted-foreground tabular-nums mt-0.5">
        {new Date(run.savedAt).toLocaleString('pt-BR')} · {run.summary.total} runs
      </p>
      {run.prompt && (
        <p
          className="text-meta text-muted-foreground/80 mt-1 truncate font-mono"
          title={run.prompt}
        >
          “{run.prompt}”
        </p>
      )}
    </div>
  );
}
