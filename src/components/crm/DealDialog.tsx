/**
 * DealDialog — criar, editar, mover de estágio e excluir negócio.
 *
 * Consome o CRUD canônico de `crmService`: `createDeal`, `updateDeal`,
 * `moveDealToStage` (que já registra a mudança na timeline), `softDeleteDeal`,
 * `listPipelines`, `listActivities` e `logActivity`.
 */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from '@/hooks/use-toast';
import { Trash2, Loader2 } from 'lucide-react';
import {
  createDeal,
  updateDeal,
  moveDealToStage,
  softDeleteDeal,
  listPipelines,
  listActivities,
  logActivity,
  type CrmDeal,
  type CrmStage,
  type CrmContact,
  type CrmCompany,
  type DealStatus,
} from '@/services/crmService';

interface DealDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** `null` = criar; objeto = editar. */
  deal: CrmDeal | null;
  stages: CrmStage[];
  companies: CrmCompany[];
  contacts: CrmContact[];
}

const NONE = 'none';

const STATUS_LABEL: Record<DealStatus, string> = {
  open: 'Aberto',
  won: 'Ganho',
  lost: 'Perdido',
};

const ACTIVITY_LABEL: Record<string, string> = {
  note: 'Anotação',
  email: 'E-mail',
  call: 'Ligação',
  message: 'Mensagem',
  stage_change: 'Mudança de estágio',
  task: 'Tarefa',
  system: 'Sistema',
};

/** `YYYY-MM-DD` (input date) a partir de um ISO completo. */
function toDateInput(value: string | null): string {
  if (!value) return '';
  return value.slice(0, 10);
}

export function DealDialog({
  open,
  onOpenChange,
  deal,
  stages,
  companies,
  contacts,
}: DealDialogProps) {
  const queryClient = useQueryClient();
  const isEdit = Boolean(deal);

  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [stageId, setStageId] = useState('');
  const [companyId, setCompanyId] = useState(NONE);
  const [contactId, setContactId] = useState(NONE);
  const [expectedCloseAt, setExpectedCloseAt] = useState('');
  const [status, setStatus] = useState<DealStatus>('open');
  const [note, setNote] = useState('');

  // Reabrir o diálogo sempre parte do estado real do negócio (ou em branco).
  useEffect(() => {
    if (!open) return;
    setTitle(deal?.title ?? '');
    setAmount(deal ? String(deal.amount) : '');
    setStageId(deal?.stage_id ?? '');
    setCompanyId(deal?.company_id ?? NONE);
    setContactId(deal?.contact_id ?? NONE);
    setExpectedCloseAt(toDateInput(deal?.expected_close_at ?? null));
    setStatus(deal?.status ?? 'open');
    setNote('');
  }, [open, deal]);

  const pipelinesQuery = useQuery({
    queryKey: ['crm', 'pipelines'],
    queryFn: () => listPipelines(),
    enabled: open,
    staleTime: 60_000,
  });

  const activitiesQuery = useQuery({
    queryKey: ['crm', 'activities', deal?.id],
    queryFn: () => listActivities({ dealId: deal?.id }),
    enabled: open && isEdit,
    staleTime: 15_000,
  });

  const selectedStage = useMemo(
    () => stages.find((s) => s.id === stageId) ?? null,
    [stages, stageId],
  );

  /** O funil vem do estágio escolhido; sem estágio, cai no funil padrão. */
  const pipelineId = useMemo(() => {
    if (selectedStage) return selectedStage.pipeline_id;
    const pipelines = pipelinesQuery.data ?? [];
    return (pipelines.find((p) => p.is_default) ?? pipelines[0])?.id ?? null;
  }, [selectedStage, pipelinesQuery.data]);

  const stageOptions = useMemo(
    () => (pipelineId ? stages.filter((s) => s.pipeline_id === pipelineId) : stages),
    [stages, pipelineId],
  );

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['crm'] });

  const saveDeal = useMutation({
    mutationFn: async () => {
      const parsedAmount = Number(amount.replace(',', '.'));
      const closedAt = status === 'open' ? null : new Date().toISOString();
      const base = {
        title: title.trim(),
        amount: Number.isFinite(parsedAmount) ? parsedAmount : 0,
        company_id: companyId === NONE ? null : companyId,
        contact_id: contactId === NONE ? null : contactId,
        expected_close_at: expectedCloseAt ? new Date(expectedCloseAt).toISOString() : null,
        status,
        closed_at: closedAt,
      };

      if (!deal) {
        await createDeal({
          ...base,
          currency: 'BRL',
          pipeline_id: pipelineId,
          stage_id: stageId,
        });
      } else {
        await updateDeal(deal.id, base);
        if ((deal.stage_id ?? '') !== stageId) {
          await moveDealToStage(deal.id, stageId, {
            fromStageId: deal.stage_id,
            stageName: selectedStage?.name,
          });
        }
      }

      if (note.trim() && deal) {
        await logActivity({ deal_id: deal.id, activity_type: 'note', body: note.trim() });
      }
    },
    onSuccess: () => {
      toast({
        title: isEdit ? 'Negócio atualizado' : 'Negócio criado',
        description: title.trim(),
      });
      invalidate();
      onOpenChange(false);
    },
    onError: (error: unknown) =>
      toast({
        title: isEdit ? 'Falha ao salvar negócio' : 'Falha ao criar negócio',
        description: error instanceof Error ? error.message : String(error),
        variant: 'destructive',
      }),
  });

  const removeDeal = useMutation({
    mutationFn: async () => {
      if (!deal) return;
      await softDeleteDeal(deal.id);
    },
    onSuccess: () => {
      toast({ title: 'Negócio excluído', description: deal?.title ?? '' });
      invalidate();
      onOpenChange(false);
    },
    onError: (error: unknown) =>
      toast({
        title: 'Falha ao excluir negócio',
        description: error instanceof Error ? error.message : String(error),
        variant: 'destructive',
      }),
  });

  const canSave = title.trim().length > 0 && stageId.length > 0 && !saveDeal.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Editar negócio' : 'Novo negócio'}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'Alterar dados, mover de estágio ou registrar uma anotação na timeline.'
              : 'Registre um negócio no funil. O estágio define a probabilidade usada no resumo.'}
          </DialogDescription>
        </DialogHeader>

        {pipelinesQuery.isError && (
          <QueryErrorState
            variant="inline"
            title="Não foi possível carregar os funis"
            error={pipelinesQuery.error}
            onRetry={() => void pipelinesQuery.refetch()}
          />
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2 space-y-2">
            <Label htmlFor="deal-title">Título</Label>
            <Input
              id="deal-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Brindes campanha de fim de ano — Cliente X"
              maxLength={200}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="deal-amount">Valor (BRL)</Label>
            <Input
              id="deal-amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              placeholder="0,00"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="deal-stage">Estágio</Label>
            <Select value={stageId} onValueChange={setStageId}>
              <SelectTrigger id="deal-stage" aria-label="Estágio do negócio">
                <SelectValue
                  placeholder={stageOptions.length ? 'Selecione' : 'Crie o funil padrão'}
                />
              </SelectTrigger>
              <SelectContent>
                {stageOptions.map((stage) => (
                  <SelectItem key={stage.id} value={stage.id}>
                    {stage.name} · {stage.win_probability}%
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="deal-status">Situação</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as DealStatus)}>
              <SelectTrigger id="deal-status" aria-label="Situação do negócio">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(STATUS_LABEL) as DealStatus[]).map((value) => (
                  <SelectItem key={value} value={value}>
                    {STATUS_LABEL[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="deal-close">Fechamento previsto</Label>
            <Input
              id="deal-close"
              type="date"
              value={expectedCloseAt}
              onChange={(e) => setExpectedCloseAt(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="deal-company">Empresa</Label>
            <Select value={companyId} onValueChange={setCompanyId}>
              <SelectTrigger id="deal-company" aria-label="Empresa do negócio">
                <SelectValue placeholder="Nenhuma" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Nenhuma</SelectItem>
                {companies.map((company) => (
                  <SelectItem key={company.id} value={company.id}>
                    {company.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="deal-contact">Contato</Label>
            <Select value={contactId} onValueChange={setContactId}>
              <SelectTrigger id="deal-contact" aria-label="Contato do negócio">
                <SelectValue placeholder="Nenhum" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Nenhum</SelectItem>
                {contacts.map((contact) => (
                  <SelectItem key={contact.id} value={contact.id}>
                    {contact.full_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {isEdit && (
            <div className="sm:col-span-2 space-y-2">
              <Label htmlFor="deal-note">Anotação na timeline</Label>
              <Textarea
                id="deal-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ex.: cliente pediu amostra do produto X"
                rows={2}
                maxLength={1000}
              />
            </div>
          )}
        </div>

        {isEdit && (
          <>
            <Separator />
            <div className="space-y-3">
              <h3 className="text-body-sm font-medium">Timeline</h3>
              {activitiesQuery.isLoading ? (
                <p className="text-meta text-muted-foreground">Carregando timeline…</p>
              ) : activitiesQuery.isError ? (
                <QueryErrorState
                  variant="inline"
                  title="Não foi possível carregar a timeline"
                  error={activitiesQuery.error}
                  onRetry={() => void activitiesQuery.refetch()}
                />
              ) : (activitiesQuery.data ?? []).length === 0 ? (
                <p className="text-meta text-muted-foreground">Nenhuma atividade registrada ainda.</p>
              ) : (
                <ul className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {(activitiesQuery.data ?? []).map((activity) => (
                    <li
                      key={activity.id}
                      className="flex flex-wrap items-center gap-2 text-meta text-muted-foreground"
                    >
                      <Badge variant="secondary">
                        {ACTIVITY_LABEL[activity.activity_type] ?? activity.activity_type}
                      </Badge>
                      <span className="text-foreground">{activity.body ?? '—'}</span>
                      <span className="ml-auto tabular-nums">
                        {new Date(activity.occurred_at).toLocaleString('pt-BR')}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          {isEdit ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" className="gap-2" disabled={removeDeal.isPending}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Excluir
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Excluir este negócio?</AlertDialogTitle>
                  <AlertDialogDescription>
                    O registro sai do funil e das listagens. A timeline é preservada para auditoria.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction onClick={() => removeDeal.mutate()}>
                    Excluir negócio
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button onClick={() => saveDeal.mutate()} disabled={!canSave} className="gap-2">
              {saveDeal.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              {isEdit ? 'Salvar' : 'Criar negócio'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
