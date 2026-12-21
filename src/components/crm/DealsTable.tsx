import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { EmptyState } from '@/components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { LeadScoreBadge } from './LeadScoreBadge';
import { Briefcase, Gauge, Loader2, Plus } from 'lucide-react';
import { formatCurrency, type CrmDeal, type CrmStage } from '@/services/crmService';

interface DealsTableProps {
  deals: CrmDeal[];
  stages: CrmStage[];
  isLoading: boolean;
  onSelect?: (deal: CrmDeal) => void;
  onCreate?: () => void;
  /** Recalcula o score de um único negócio (o card que acabou de mudar). */
  onRescore?: (deal: CrmDeal) => void;
  /** Id do negócio cujo score está sendo recalculado, para o spinner da linha. */
  rescoringId?: string | null;
}

const STATUS_LABEL: Record<CrmDeal['status'], string> = {
  open: 'Aberto',
  won: 'Ganho',
  lost: 'Perdido',
};

const STATUS_VARIANT: Record<CrmDeal['status'], 'default' | 'secondary' | 'destructive'> = {
  open: 'secondary',
  won: 'default',
  lost: 'destructive',
};

function formatDate(value: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('pt-BR');
}

export function DealsTable({
  deals,
  stages,
  isLoading,
  onSelect,
  onCreate,
  onRescore,
  rescoringId,
}: DealsTableProps) {
  const stageName = new Map(stages.map((s) => [s.id, s.name]));

  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (deals.length === 0) {
    return (
      <EmptyState
        icon={Briefcase}
        title="Nenhum negócio ainda"
        description="Cadastre manualmente ou crie pela automação de CRM (gatilho crm_event) para popular a base."
        actionLabel={onCreate ? 'Novo negócio' : undefined}
        onAction={onCreate}
      />
    );
  }

  return (
    <div className="space-y-2">
      {onCreate && (
        <div className="flex justify-end">
          <Button size="sm" variant="outline" onClick={onCreate} className="gap-2">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Novo negócio
          </Button>
        </div>
      )}
      <div className="rounded-lg border border-border overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Negócio</TableHead>
              <TableHead>Estágio</TableHead>
              <TableHead className="text-right">Valor</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead>Score</TableHead>
              <TableHead>Fechamento previsto</TableHead>
              {onRescore && (
                <TableHead className="w-10">
                  <span className="sr-only">Recalcular score</span>
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {deals.map((deal) => (
              <TableRow
                key={deal.id}
                className="cursor-pointer"
                onClick={() => onSelect?.(deal)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onSelect?.(deal);
                }}
              >
                <TableCell className="font-medium">{deal.title}</TableCell>
                <TableCell className="text-muted-foreground">
                  {deal.stage_id ? (stageName.get(deal.stage_id) ?? '—') : '—'}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatCurrency(deal.amount, deal.currency)}
                </TableCell>
                <TableCell>
                  <Badge variant={STATUS_VARIANT[deal.status]}>{STATUS_LABEL[deal.status]}</Badge>
                </TableCell>
                <TableCell>
                  <LeadScoreBadge score={deal.lead_score} scoreReason={deal.score_reason} />
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {formatDate(deal.expected_close_at)}
                </TableCell>
                {onRescore && (
                  <TableCell className="text-right">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-muted-foreground hover:text-foreground"
                      title="Recalcular score deste negócio"
                      aria-label={`Recalcular score de ${deal.title}`}
                      disabled={rescoringId === deal.id}
                      onClick={(e) => {
                        // A linha inteira abre o negócio; sem isto, recalcular abriria o modal.
                        e.stopPropagation();
                        onRescore(deal);
                      }}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      {rescoringId === deal.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Gauge className="h-4 w-4" aria-hidden="true" />
                      )}
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
