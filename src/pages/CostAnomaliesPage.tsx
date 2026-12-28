/**
 * Cost Anomalies Page — Sprint 30
 */
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, CheckCircle2, RefreshCw, Eye } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  listAlerts,
  acknowledgeAlert,
  runDetectionNow,
  type CostAlert,
} from '@/services/costAnomalyService';
import { CostBaselinePanel } from '@/components/cost/CostBaselinePanel';
import { PageHeader } from '@/components/shared/PageHeader';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { formatDateTimeCompact, formatMoney } from '@/lib/format';

const severityVariant: Record<string, 'destructive' | 'warning' | 'secondary'> = {
  critical: 'destructive',
  warning: 'warning',
  info: 'secondary',
};

export default function CostAnomaliesPage() {
  const qc = useQueryClient();
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [showAck, setShowAck] = useState(false);

  const {
    data: alerts,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['cost-alerts', severityFilter, showAck],
    queryFn: () =>
      listAlerts({
        onlyActive: !showAck,
        severity:
          severityFilter === 'all'
            ? undefined
            : (severityFilter as 'info' | 'warning' | 'critical'),
      }),
  });

  const ackMut = useMutation({
    mutationFn: acknowledgeAlert,
    onSuccess: () => {
      toast.success('Alerta marcado como tratado');
      qc.invalidateQueries({ queryKey: ['cost-alerts'] });
    },
  });

  const detectMut = useMutation({
    mutationFn: runDetectionNow,
    onSuccess: (r) => {
      toast.success(`Detecção executada — ${r.alerts_created} anomalia(s) encontrada(s)`);
      qc.invalidateQueries({ queryKey: ['cost-alerts'] });
    },
  });

  return (
    <div className="container mx-auto p-6 space-y-6 page-enter">
      <PageHeader
        title="Anomalias de Custo"
        description="Detecção proativa de spikes anormais de spend (z-score > 2σ)"
        actions={
          <Button
            onClick={() => detectMut.mutate()}
            disabled={detectMut.isPending}
            variant="outline"
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${detectMut.isPending ? 'animate-spin' : ''}`} />
            Detectar agora
          </Button>
        }
      />

      <div className="flex gap-3 flex-wrap">
        <Select value={severityFilter} onValueChange={setSeverityFilter}>
          <SelectTrigger className="w-48" aria-label="Filtro de severidades">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas severidades</SelectItem>
            <SelectItem value="critical">Crítico</SelectItem>
            <SelectItem value="warning">Atenção</SelectItem>
            <SelectItem value="info">Info</SelectItem>
          </SelectContent>
        </Select>
        <Button
          variant={showAck ? 'default' : 'outline'}
          size="sm"
          onClick={() => setShowAck((v) => !v)}
        >
          {showAck ? 'Mostrando tratados' : 'Apenas ativos'}
        </Button>
      </div>

      {isLoading ? (
        <div className="grid gap-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      ) : isError ? (
        <QueryErrorState
          error={error}
          onRetry={() => refetch()}
          title="Não foi possível carregar as anomalias"
        />
      ) : !alerts || alerts.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center">
            <CheckCircle2 className="h-12 w-12 text-success mx-auto mb-4" />
            <p className="text-title-sm font-medium">Sem anomalias detectadas</p>
            <p className="text-body-sm text-muted-foreground mt-1">Custos dentro do esperado ✅</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {alerts.map((alert) => (
            <AlertCard key={alert.id} alert={alert} onAck={(id) => ackMut.mutate(id)} />
          ))}
        </div>
      )}

      <CostBaselinePanel />
    </div>
  );
}

function AlertCard({ alert, onAck }: { alert: CostAlert; onAck: (id: string) => void }) {
  const delta = alert.observed_cost_usd - alert.baseline_cost_usd;
  const pct = alert.baseline_cost_usd > 0 ? (delta / alert.baseline_cost_usd) * 100 : 0;
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <AlertTriangle
              className={`mt-0.5 h-5 w-5 shrink-0 ${alert.severity === 'critical' ? 'text-destructive' : 'text-warning'}`}
            />
            <div className="min-w-0">
              <p className="truncate text-body-sm font-medium text-foreground">
                {alert.scope_label ?? `${alert.scope}`}
              </p>
              <p className="text-meta text-muted-foreground">
                Disparado {formatDateTimeCompact(new Date(alert.triggered_at))} · z-score{' '}
                <span className="tabular-nums">{alert.z_score.toFixed(1)}σ</span>
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {alert.acknowledged_at && <Badge variant="secondary">Tratado</Badge>}
            <Badge variant={severityVariant[alert.severity]}>
              {alert.severity === 'critical' ? 'Crítico' : 'Atenção'}
            </Badge>
          </div>
        </div>

        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-title font-semibold tabular-nums text-foreground">
            +{formatMoney(delta)}
          </span>
          <span className="text-title tabular-nums text-muted-foreground">
            {pct > 0 ? '+' : ''}
            {pct.toFixed(0)}%
          </span>
          <span className="text-meta text-muted-foreground">
            acima do esperado para esta hora/dia
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
          <span className="tabular-nums">Observado {formatMoney(alert.observed_cost_usd)}</span>
          <span aria-hidden>·</span>
          <span className="tabular-nums">Esperado {formatMoney(alert.baseline_cost_usd)}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!alert.acknowledged_at && (
            <Button size="xs" variant="outline" onClick={() => onAck(alert.id)}>
              <CheckCircle2 className="h-3 w-3" />
              Marcar como tratado
            </Button>
          )}
          {alert.scope === 'agent' && alert.scope_id && (
            <Button size="xs" variant="ghost" asChild>
              <Link to={`/traces?agent_id=${alert.scope_id}`}>
                <Eye className="h-3 w-3" />
                Investigar traces
              </Link>
            </Button>
          )}
          {alert.acknowledged_at && (
            <span className="text-meta text-muted-foreground">
              ✓ Tratado em {formatDateTimeCompact(new Date(alert.acknowledged_at))}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
