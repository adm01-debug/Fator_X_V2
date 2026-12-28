/**
 * Risk Register — enterprise GRC page.
 * Manages workspace-scoped risks with 5x5 heatmap, treatment tracking and review scheduling.
 */
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Plus,
  ShieldAlert,
  TrendingUp,
  CheckCircle2,
  ClipboardCheck,
  Clock,
} from 'lucide-react';
import { useWorkspaceId } from '@/hooks/use-data';
import {
  closeRisk,
  getRiskSummary,
  listRiskReviews,
  listRisks,
  registerRisk,
  reviewRisk,
  setRiskStatus,
  type RiskCategory,
  type RiskListItem,
  type RiskStatus,
  type RiskTreatment,
} from '@/services/riskService';
import { PageHeader } from '@/components/shared/PageHeader';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import type { DbRow } from '@/types/dbRow';
import { MetricCard } from '@/components/shared/MetricCard';
import { formatDateTimeCompact } from '@/lib/format';

const CATEGORIES: RiskCategory[] = [
  'strategic',
  'operational',
  'technical',
  'security',
  'compliance',
  'financial',
  'reputational',
];
const TREATMENTS: RiskTreatment[] = ['accept', 'mitigate', 'transfer', 'avoid'];
const STATUSES: RiskStatus[] = ['identified', 'assessed', 'treated', 'monitored', 'closed'];

const statusColor: Record<RiskStatus, string> = {
  identified: 'bg-nexus-muted/40 text-foreground',
  assessed: 'bg-nexus-info/20 text-nexus-info',
  treated: 'bg-warning/20 text-warning',
  monitored: 'bg-primary/20 text-primary',
  closed: 'bg-success/20 text-success',
};

function scoreColor(score: number): string {
  if (score >= 20) return 'bg-destructive/80 text-white';
  if (score >= 12) return 'bg-destructive/50 text-white';
  if (score >= 6) return 'bg-warning/60 text-foreground';
  return 'bg-success/40 text-foreground';
}

export default function RiskRegisterPage() {
  const { data: workspaceId } = useWorkspaceId();
  const qc = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);

  const {
    data: risks = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['risk_register', workspaceId],
    queryFn: async () => {
      return listRisks(workspaceId!);
    },
    enabled: !!workspaceId,
  });

  // Indicadores agregados no banco por get_risk_summary: severidade por
  // COALESCE(residual, inerente), revisões vencidas e encerrados.
  const { data: summary } = useQuery({
    queryKey: ['risk_summary', workspaceId],
    queryFn: () => getRiskSummary(workspaceId!),
    enabled: !!workspaceId,
  });

  const [reviewTarget, setReviewTarget] = useState<RiskListItem | null>(null);

  // Heatmap 5x5: matrix[likelihood - 1][impact - 1] = riscos abertos naquela célula
  const heatmap = useMemo(() => {
    const matrix: RiskListItem[][][] = Array.from({ length: 5 }, () =>
      Array.from({ length: 5 }, () => [] as RiskListItem[]),
    );
    for (const r of risks) {
      if (r.status === 'closed') continue;
      const l = Math.min(5, Math.max(1, r.likelihood)) - 1;
      const i = Math.min(5, Math.max(1, r.impact)) - 1;
      matrix[l][i].push(r);
    }
    return matrix;
  }, [risks]);

  const stats = useMemo(() => {
    const open = risks.filter((r) => r.status !== 'closed');
    const critical = open.filter((r) => r.inherent_score >= 15);
    const overdue = open.filter((r) => new Date(r.next_review_due) < new Date());
    return {
      total: risks.length,
      open: open.length,
      critical: critical.length,
      overdue: overdue.length,
    };
  }, [risks]);

  const createRisk = useMutation({
    // register_risk valida admin do workspace e grava o evento risk.registered
    // no audit_log — o insert direto deixava o registro sem trilha de auditoria.
    mutationFn: (input: DbRow) =>
      registerRisk({
        workspaceId: workspaceId!,
        title: input.title as string,
        description: (input.description as string) || undefined,
        category: input.category as RiskCategory,
        likelihood: input.likelihood as number,
        impact: input.impact as number,
        treatment: input.treatment as RiskTreatment,
        mitigationPlan: (input.mitigation_plan as string) || undefined,
      }),
    onSuccess: () => {
      toast.success('Risco registrado');
      qc.invalidateQueries({ queryKey: ['risk_register'] });
      qc.invalidateQueries({ queryKey: ['risk_summary'] });
      setDialogOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: RiskStatus }) => {
      // Encerrar tem RPC própria: seta closed_at e grava risk.closed na auditoria.
      if (status === 'closed') {
        await closeRisk(id);
        return;
      }
      await setRiskStatus(id, status);
    },
    onSuccess: () => {
      toast.success('Status atualizado');
      qc.invalidateQueries({ queryKey: ['risk_register'] });
      qc.invalidateQueries({ queryKey: ['risk_summary'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const review = useMutation({
    // review_risk grava em risk_review_events; o trigger do banco recalcula
    // residual_score, reagenda a revisão (30/90 dias) e promove identified→assessed.
    mutationFn: ({ id, score, notes }: { id: string; score: number; notes: string }) =>
      reviewRisk(id, score, notes || undefined),
    onSuccess: (_eventId, vars) => {
      toast.success('Revisão registrada');
      qc.invalidateQueries({ queryKey: ['risk_register'] });
      qc.invalidateQueries({ queryKey: ['risk_summary'] });
      qc.invalidateQueries({ queryKey: ['risk_reviews', vars.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const topRisks = [...risks].sort((a, b) => b.inherent_score - a.inherent_score).slice(0, 5);

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Registro de Riscos"
        description="Identifique, avalie e trate riscos operacionais, técnicos e de compliance com heatmap 5x5."
        actions={
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                Novo Risco
              </Button>
            </DialogTrigger>
            <NewRiskDialog
              onSubmit={(v) => createRisk.mutate(v)}
              isPending={createRisk.isPending}
            />
          </Dialog>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <MetricCard
          compact
          icon={ShieldAlert}
          title="Total"
          value={summary ? summary.total + summary.closed : stats.total}
          tone="default"
        />
        <MetricCard
          compact
          icon={AlertTriangle}
          title="Abertos"
          value={summary?.total ?? stats.open}
          tone="warning"
        />
        <MetricCard
          compact
          icon={TrendingUp}
          title="Críticos (≥15)"
          value={summary?.critical ?? stats.critical}
          tone="danger"
        />
        <MetricCard
          compact
          icon={Clock}
          title="Revisão Atrasada"
          value={summary?.overdue_reviews ?? stats.overdue}
          tone="warning"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-body">Riscos registrados</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-body-sm text-muted-foreground">Carregando...</p>
          ) : isError ? (
            <QueryErrorState
              error={error}
              onRetry={() => refetch()}
              title="Não foi possível carregar os riscos"
            />
          ) : risks.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">
              Nenhum risco registrado. Clique em "Novo Risco" para começar.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Título</TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead className="text-center">Score</TableHead>
                  <TableHead>Tratamento</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Revisão</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {risks.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.title}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="capitalize">
                        {r.category}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-center">
                      <span
                        className={cn(
                          'inline-flex items-center justify-center rounded-md px-2 py-1 text-meta font-bold min-w-[32px]',
                          scoreColor(r.inherent_score),
                        )}
                      >
                        {r.inherent_score}
                      </span>
                    </TableCell>
                    <TableCell className="capitalize text-body-sm">{r.treatment}</TableCell>
                    <TableCell>
                      <Badge className={cn('capitalize', statusColor[r.status])}>{r.status}</Badge>
                    </TableCell>
                    <TableCell className="text-meta text-muted-foreground">
                      {new Date(r.next_review_due).toLocaleDateString('pt-BR')}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"

                          className="w-8"
                          aria-label={`Revisar ${r.title}`}
                          title="Registrar revisão"
                          onClick={() => setReviewTarget(r)}
                        >
                          <ClipboardCheck className="h-4 w-4" />
                        </Button>
                        <Select
                          value={r.status}
                          onValueChange={(v) =>
                            updateStatus.mutate({ id: r.id, status: v as RiskStatus })
                          }
                        >
                          <SelectTrigger
                            className="w-32 h-8 text-meta"
                            aria-label="Status do risco"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {STATUSES.map((s) => (
                              <SelectItem key={s} value={s} className="capitalize">
                                {s}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-body">Matriz de risco</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="overflow-x-auto lg:col-span-7">
              <div
                className="inline-grid gap-1"
                style={{ gridTemplateColumns: 'auto repeat(5, minmax(36px, 1fr))' }}
              >
                <div />
                {[1, 2, 3, 4, 5].map((i) => (
                  <div
                    key={`h-${i}`}
                    className="whitespace-nowrap pb-1 text-center text-caption text-muted-foreground"
                  >
                    Impacto {i}
                  </div>
                ))}
                {[5, 4, 3, 2, 1].map((likelihood) => (
                  <>
                    <div
                      key={`l-${likelihood}`}
                      className="self-center whitespace-nowrap pr-2 text-caption text-muted-foreground"
                    >
                      Prob. {likelihood}
                    </div>
                    {[1, 2, 3, 4, 5].map((impact) => {
                      const cell = heatmap[likelihood - 1][impact - 1];
                      const score = likelihood * impact;
                      return (
                        <div
                          key={`${likelihood}-${impact}`}
                          className={cn(
                            'flex min-h-[40px] flex-col items-center justify-center rounded-md text-caption font-medium',
                            scoreColor(score),
                          )}
                          title={`Score ${score} — ${cell.length} risco(s)`}
                        >
                          <span className="text-body-sm font-bold tabular-nums">{cell.length}</span>
                        </div>
                      );
                    })}
                  </>
                ))}
              </div>
            </div>

            <div className="min-w-0 space-y-2 lg:col-span-5">
              <p className="text-meta font-medium text-muted-foreground">Maiores riscos</p>
              {topRisks.length === 0 ? (
                <p className="text-body-sm text-muted-foreground">Nenhum risco registrado.</p>
              ) : (
                <ul className="space-y-1.5">
                  {topRisks.map((r) => (
                    <li key={r.id} className="flex items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex min-w-[28px] items-center justify-center rounded px-1.5 py-0.5 text-caption font-bold tabular-nums',
                          scoreColor(r.inherent_score),
                        )}
                      >
                        {r.inherent_score}
                      </span>
                      <span className="truncate text-body-sm text-foreground">{r.title}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!reviewTarget} onOpenChange={(open) => !open && setReviewTarget(null)}>
        {reviewTarget && (
          <ReviewRiskDialog
            risk={reviewTarget}
            isPending={review.isPending}
            onSubmit={({ score, notes }) => review.mutate({ id: reviewTarget.id, score, notes })}
          />
        )}
      </Dialog>
    </div>
  );
}

interface NewRiskDialogProps {
  onSubmit: (v: DbRow) => void;
  isPending: boolean;
}

function NewRiskDialog({ onSubmit, isPending }: NewRiskDialogProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<RiskCategory>('technical');
  const [likelihood, setLikelihood] = useState(3);
  const [impact, setImpact] = useState(3);
  const [treatment, setTreatment] = useState<RiskTreatment>('mitigate');
  const [mitigationPlan, setMitigationPlan] = useState('');

  const submit = () => {
    if (!title.trim()) {
      toast.error('Título obrigatório');
      return;
    }
    onSubmit({
      title,
      description,
      category,
      likelihood,
      impact,
      treatment,
      mitigation_plan: mitigationPlan,
    });
  };

  return (
    <DialogContent className="max-w-2xl">
      <DialogHeader>
        <DialogTitle>Registrar Novo Risco</DialogTitle>
        <DialogDescription>
          Avalie probabilidade e impacto em escala 1-5. Score = probabilidade × impacto.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 py-2">
        <div className="grid gap-2">
          <Label htmlFor="riskregisterpage-titulo">Título</Label>
          <Input
            id="riskregisterpage-titulo"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex: Exposição de chaves de API em logs"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="riskregisterpage-descricao">Descrição</Label>
          <Textarea
            id="riskregisterpage-descricao"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
          />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="grid gap-2">
            <Label>Categoria</Label>
            <Select value={category} onValueChange={(v) => setCategory(v as RiskCategory)}>
              <SelectTrigger aria-label="Filtro de Categoria">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c} className="capitalize">
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>Probabilidade (1-5)</Label>
            <Select value={String(likelihood)} onValueChange={(v) => setLikelihood(Number(v))}>
              <SelectTrigger aria-label="Probabilidade (1-5)">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[1, 2, 3, 4, 5].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label>Impacto (1-5)</Label>
            <Select value={String(impact)} onValueChange={(v) => setImpact(Number(v))}>
              <SelectTrigger aria-label="Impacto (1-5)">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[1, 2, 3, 4, 5].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid gap-2">
          <Label>Tratamento</Label>
          <Select value={treatment} onValueChange={(v) => setTreatment(v as RiskTreatment)}>
            <SelectTrigger aria-label="Treatment">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TREATMENTS.map((t) => (
                <SelectItem key={t} value={t} className="capitalize">
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="riskregisterpage-plano-de-mitigacao">Plano de Mitigação</Label>
          <Textarea
            id="riskregisterpage-plano-de-mitigacao"
            value={mitigationPlan}
            onChange={(e) => setMitigationPlan(e.target.value)}
            rows={3}
          />
        </div>
        <div className="rounded-md bg-muted p-3 flex items-center gap-3">
          <CheckCircle2 className="h-4 w-4 text-primary" />
          <span className="text-body-sm">
            Score inerente:{' '}
            <strong className={cn('px-2 py-0.5 rounded', scoreColor(likelihood * impact))}>
              {likelihood * impact}
            </strong>
          </span>
        </div>
      </div>
      <DialogFooter>
        <Button onClick={submit} disabled={isPending}>
          {isPending ? 'Registrando...' : 'Registrar Risco'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

interface ReviewRiskDialogProps {
  risk: RiskListItem;
  onSubmit: (v: { score: number; notes: string }) => void;
  isPending: boolean;
}

function ReviewRiskDialog({ risk, onSubmit, isPending }: ReviewRiskDialogProps) {
  const [score, setScore] = useState<number>(risk.residual_score ?? risk.inherent_score);
  const [notes, setNotes] = useState('');
  const { data: reviews = [] } = useQuery({
    queryKey: ['risk_reviews', risk.id],
    queryFn: () => listRiskReviews(risk.id),
  });

  const submit = () => {
    if (!Number.isFinite(score) || score < 1 || score > 25) {
      toast.error('Score residual deve estar entre 1 e 25');
      return;
    }
    onSubmit({ score, notes });
  };

  return (
    <DialogContent className="max-w-xl">
      <DialogHeader>
        <DialogTitle>Revisar risco</DialogTitle>
        <DialogDescription>{risk.title}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 py-2">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-md bg-muted p-3">
            <p className="text-meta text-muted-foreground">Score inerente</p>
            <p className="font-bold">{risk.inherent_score}</p>
          </div>
          <div className="rounded-md bg-muted p-3">
            <p className="text-meta text-muted-foreground">Score residual atual</p>
            <p className="font-bold">{risk.residual_score ?? '—'}</p>
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="risk-residual-score">Novo score residual (1-25)</Label>
          <Input
            id="risk-residual-score"
            type="number"
            min={1}
            max={25}
            value={score}
            onChange={(e) => setScore(Number(e.target.value))}
          />
          <p className="text-meta text-muted-foreground">
            A próxima revisão é reagendada em 30 dias (score ≥15) ou 90 dias.
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="risk-review-notes">Notas da revisão</Label>
          <Textarea
            id="risk-review-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
          />
        </div>
        <div className="grid gap-2">
          <Label>Histórico de revisões</Label>
          {reviews.length === 0 ? (
            <p className="text-body-sm text-muted-foreground">Nenhuma revisão registrada.</p>
          ) : (
            <ul className="space-y-2 max-h-48 overflow-y-auto">
              {reviews.map((rev) => (
                <li key={rev.id} className="rounded-md border p-2 text-body-sm">
                  <span className="text-meta text-muted-foreground">
                    {formatDateTimeCompact(new Date(rev.reviewed_at))}
                  </span>
                  <span className="ml-2 font-medium">
                    {rev.previous_residual_score ?? '—'} → {rev.new_residual_score ?? '—'}
                  </span>
                  {rev.notes && <p className="text-meta text-muted-foreground">{rev.notes}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <DialogFooter>
        <Button onClick={submit} disabled={isPending}>
          {isPending ? 'Registrando...' : 'Registrar revisão'}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
