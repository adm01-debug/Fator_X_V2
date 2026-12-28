import { useState, useEffect } from 'react';
import { ShieldAlert, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getRateLimitStats } from '@/services/securityService';
import { QueryErrorState } from '@/components/shared/QueryErrorState';

export function RateLimitingPanel() {
  const [limits, setLimits] = useState<
    Array<{ name: string; current: number; max?: number; unit: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    getRateLimitStats()
      .then(setLimits)
      .catch(setError)
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
  }, []);

  if (error) return <QueryErrorState error={error} onRetry={load} />;
  if (loading && limits.length === 0)
    return (
      <div className="nexus-card flex items-center justify-center py-8">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );

  return (
    <div className="p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-primary" /> Atividade na trilha de auditoria
        </h3>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-meta gap-1"
          onClick={load}
          disabled={loading}
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Atualizar
        </Button>
      </div>
      <div className="grid gap-3">
        {limits.map((l) => {
          const pct = l.max && l.max > 0 ? (l.current / l.max) * 100 : null;
          const isHigh = pct !== null && pct > 80;
          return (
            <div key={l.name} className="p-3 rounded-lg bg-secondary/20 border border-border/30">
              <p className="text-meta font-medium text-foreground">{l.name}</p>
              <p className="text-title-sm font-heading font-bold text-foreground mt-1">
                {l.current}
                <span className="text-meta font-normal text-muted-foreground">
                  {l.max ? `/${l.max}` : ''} {l.unit}
                </span>
              </p>
              {pct !== null && (
                <div className="mt-2 h-1.5 rounded-full bg-secondary overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${isHigh ? 'bg-nexus-amber' : 'bg-nexus-emerald'}`}
                    style={{ width: `${Math.min(pct, 100)}%` }}
                  />
                </div>
              )}
              {isHigh && <p className="text-meta text-nexus-amber mt-1">Próximo do limite</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
