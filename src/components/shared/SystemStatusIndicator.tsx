import { useQuery } from '@tanstack/react-query';
import { ShieldCheck, Activity, Globe, Wifi, WifiOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { getSystemHealth, type HealthStatus } from '@/services/healthService';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

declare const __APP_VERSION__: string;

const ESTADOS: Record<HealthStatus, { texto: string; ponto: string; cor: string }> = {
  healthy: {
    texto: 'Sistema no ar',
    ponto: 'bg-nexus-emerald shadow-nexus-emerald/40 animate-pulse-slow',
    cor: 'text-nexus-emerald/80',
  },
  degraded: {
    texto: 'Sistema instável',
    ponto: 'bg-nexus-amber shadow-nexus-amber/40',
    cor: 'text-nexus-amber',
  },
  down: {
    texto: 'Sistema fora do ar',
    ponto: 'bg-destructive shadow-destructive/40',
    cor: 'text-destructive',
  },
  unknown: {
    texto: 'Sem medição',
    ponto: 'bg-muted-foreground/40',
    cor: 'text-muted-foreground',
  },
};
const INTERVALO_MS = 5 * 60_000;

/** Barra de rodapé: só mostra o que a verificação de saúde ou o próprio navegador mediram. */
export function SystemStatusIndicator() {
  const isOnline = useNetworkStatus();
  const { data: saude } = useQuery({
    queryKey: ['system-health'],
    queryFn: getSystemHealth,
    refetchInterval: INTERVALO_MS,
    staleTime: INTERVALO_MS / 2,
    enabled: isOnline,
  });
  const estado = isOnline
    ? (ESTADOS[saude?.status ?? 'unknown'] ?? ESTADOS.unknown)
    : { ...ESTADOS.down, texto: 'Offline' };
  const latency = saude?.checks?.database?.latency_ms ?? null;
  const cifrado = window.location.protocol === 'https:';

  return (
    <div className="flex items-center gap-4 px-4 py-2 bg-secondary/10 border-t border-border/40 text-meta font-bold uppercase tracking-widest text-muted-foreground">
      <div className="flex items-center gap-1.5 group cursor-help">
        <div
          className={cn(
            'h-2 w-2 rounded-full shadow-[0_0_8px_rgba(0,0,0,0.2)]',
            estado.ponto,
          )}
        />
        <span className={estado.cor}>{estado.texto}</span>
      </div>

      <div className="h-3 w-px bg-border/40" />

      <Tooltip>
        <TooltipTrigger asChild>
          <div className="flex items-center gap-1.5 hover:text-primary transition-colors cursor-default">
            <ShieldCheck className="h-3 w-3" />
            <span>{cifrado ? 'Conexão segura' : 'Conexão sem HTTPS'}</span>
          </div>
        </TooltipTrigger>
        <TooltipContent className="text-meta font-bold">
          {cifrado
            ? 'Este site está aberto por HTTPS'
            : 'Este endereço não usa HTTPS (ambiente local)'}
        </TooltipContent>
      </Tooltip>

      <div className="h-3 w-px bg-border/40" />

      <div className="flex items-center gap-1.5">
        <Globe className="h-3 w-3" />
        <span className="normal-case">{window.location.host}</span>
      </div>

      {latency !== null && isOnline && (
        <>
          <div className="h-3 w-px bg-border/40" />
          <div className="flex items-center gap-1.5">
            <Activity className="h-3 w-3" />
            <span>Banco {latency}ms</span>
          </div>
        </>
      )}

      <div className="flex-1" />

      <div className="flex items-center gap-2">
        {isOnline ? (
          <Wifi className="h-3 w-3 text-nexus-emerald/60" />
        ) : (
          <WifiOff className="h-3 w-3 text-destructive/60" />
        )}
        {saude?.timestamp && isOnline && (
          <span className="hidden sm:inline">
            verificado às {new Date(saude.timestamp).toLocaleTimeString('pt-BR')}
          </span>
        )}
        {typeof __APP_VERSION__ !== 'undefined' && (
          <span className="hidden sm:inline">v{__APP_VERSION__}</span>
        )}
      </div>
    </div>
  );
}
