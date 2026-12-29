import { useState, useEffect } from 'react';
import { ShieldAlert, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getRateLimitStats } from '@/services/securityService';
<<<<<<< HEAD
import { QueryErrorState } from '@/components/shared/QueryErrorState';

export function RateLimitingPanel() {
  const [limits, setLimits] = useState<Array<{ name: string; current: number; unit: string }>>([]);
=======

export function RateLimitingPanel() {
  const [limits, setLimits] = useState<
    Array<{ name: string; current: number; max: number; unit: string }>
  >([]);
>>>>>>> 822493b62 (feat(design): unifica os cartoes de numero das paginas e paineis no MetricCard (E062-E064))
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const load = () => {
    setLoading(true);
<<<<<<< HEAD
    setError(null);
    getRateLimitStats()
      .then(setLimits)
      .catch(setError)
=======
    getRateLimitStats()
      .then(setLimits)
      .catch(() => setLimits([]))
>>>>>>> 822493b62 (feat(design): unifica os cartoes de numero das paginas e paineis no MetricCard (E062-E064))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
  }, []);

<<<<<<< HEAD
  if (error) return <QueryErrorState error={error} onRetry={load} />;
  if (loading && limits.length === 0)
    return (
      <div className="nexus-card flex items-center justify-center py-8">
=======
  if (loading && limits.length === 0)
    return (
      <div className="flex items-center justify-center py-8">
>>>>>>> 822493b62 (feat(design): unifica os cartoes de numero das paginas e paineis no MetricCard (E062-E064))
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
<<<<<<< HEAD
      <div className="grid gap-3">
        {limits.map((l) => (
          <div key={l.name} className="p-3 rounded-lg bg-secondary/20 border border-border/30">
            <p className="text-meta font-medium text-foreground">{l.name}</p>
            <p className="text-title-sm font-heading font-bold text-foreground mt-1">
              {l.current}
              <span className="text-meta font-normal text-muted-foreground"> {l.unit}</span>
            </p>
          </div>
        ))}
=======
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {limits.map((l) => {
          const pct = l.max > 0 ? (l.current / l.max) * 100 : 0;
          const isHigh = pct > 80;
          return (
            <div key={l.name} className="p-3 rounded-lg bg-secondary/20 border border-border/30">
              <p className="text-meta font-medium text-foreground">{l.name}</p>
              <p className="text-title-sm font-heading font-bold text-foreground mt-1">
                {l.current}
                <span className="text-meta font-normal text-muted-foreground">
                  /{l.max} {l.unit}
                </span>
              </p>
              <div className="mt-2 h-1.5 rounded-full bg-secondary overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${isHigh ? 'bg-nexus-amber' : 'bg-nexus-emerald'}`}
                  style={{ width: `${Math.min(pct, 100)}%` }}
                />
              </div>
              {isHigh && <p className="text-meta text-nexus-amber mt-1">Próximo do limite</p>}
            </div>
          );
        })}
>>>>>>> 822493b62 (feat(design): unifica os cartoes de numero das paginas e paineis no MetricCard (E062-E064))
      </div>
    </div>
  );
}
