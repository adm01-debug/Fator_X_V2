import { DollarSign, Clock, Hash, Zap } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { CostEstimateResult } from '@/hooks/useCostEstimate';
import { cn } from '@/lib/utils';
import { MetricCard } from '@/components/shared/MetricCard';
import { formatMoney } from '@/lib/format';

interface CostEstimateCardProps {
  estimate: CostEstimateResult;
  compact?: boolean;
  className?: string;
}

export function CostEstimateCard({ estimate, compact = false, className }: CostEstimateCardProps) {
  // `null` = modelo sem preço em `model_pricing`: mostra "sem preço", não "$0".
  const formatUsd = (v: number | null) =>
    v === null || !Number.isFinite(v)
      ? 'sem preço'
      : v < 0.0001
        ? '<$0.0001'
        : formatMoney(v, 'USD', 4);
  const formatBrl = (v: number | null) =>
    v === null || !Number.isFinite(v) ? 'sem preço' : formatMoney(v, 'BRL', 4);

  if (compact) {
    return (
      <div
        className={cn(
          'flex items-center gap-3 px-3 py-2 rounded-lg bg-secondary/40 border border-border/50 text-meta',
          className,
        )}
      >
        <Badge variant="outline" className="h-5 text-meta gap-1">
          <DollarSign className="h-3 w-3" /> Estimativa
        </Badge>
        <span className="flex items-center gap-1 text-muted-foreground">
          <Hash className="h-3 w-3" /> ~{estimate.totalTokens} tok
        </span>
        <span className="flex items-center gap-1 text-foreground font-medium">
          {formatUsd(estimate.costUsd)}
        </span>
        <span className="text-muted-foreground">·</span>
        <span className="text-muted-foreground">{formatBrl(estimate.costBrl)}</span>
        <span className="text-muted-foreground">·</span>
        <span className="flex items-center gap-1 text-muted-foreground">
          <Clock className="h-3 w-3" /> ~{(estimate.estLatencyMs / 1000).toFixed(1)}s
        </span>
      </div>
    );
  }

  return (
    <div className={cn('rounded-xl border border-border bg-card p-4 space-y-3', className)}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <DollarSign className="h-4 w-4 text-primary" />
          <h4 className="text-body-sm font-semibold">Estimativa de Custo</h4>
        </div>
        <Badge variant="outline" className="text-meta">
          {estimate.pricing?.label ?? 'preço não cadastrado'}
        </Badge>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <MetricCard
          compact
          iconNode={<Hash className="h-3 w-3" />}
          title="Input tokens"
          value={`~${estimate.inputTokens}`}
        />
        <MetricCard
          compact
          iconNode={<Hash className="h-3 w-3" />}
          title="Output tokens"
          value={`~${estimate.outputTokens}`}
        />
        <MetricCard
          compact
          iconNode={<DollarSign className="h-3 w-3" />}
          title="Custo USD"
          value={formatUsd(estimate.costUsd)}
        />
        <MetricCard
          compact
          iconNode={<DollarSign className="h-3 w-3" />}
          title="Custo BRL"
          value={formatBrl(estimate.costBrl)}
        />
        <MetricCard
          compact
          iconNode={<Clock className="h-3 w-3" />}
          title="Latência"
          value={`~${(estimate.estLatencyMs / 1000).toFixed(1)}s`}
        />
        <MetricCard
          compact
          iconNode={<Zap className="h-3 w-3" />}
          title="Janela"
          value={estimate.pricing ? `${(estimate.pricing.context_window / 1000).toFixed(0)}K` : '—'}
        />
      </div>
    </div>
  );
}
