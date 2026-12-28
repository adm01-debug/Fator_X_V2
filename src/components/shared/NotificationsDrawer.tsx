import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Bell, AlertTriangle, XCircle, Info, CheckCircle2, FlaskConical } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { toast } from 'sonner';
import { useNotificationStore } from '@/stores/notificationStore';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import {
  avisoPermitido,
  carregarNotificacoes,
  notificarMudanca,
  observarNotificacoes,
  type ChaveNotificacao,
} from '@/lib/notifications/preferencias';

interface Notification {
  id: string;
  type: 'trace' | 'evaluation';
  title: string;
  description?: string;
  level: string;
  created_at: string;
  read: boolean;
}

/**
 * Lê a matriz de notificações (Settings › Notificações) e mantém em dia.
 * Sem isso a matriz era gravada e ignorada: o aviso chegava mesmo desligado.
 */
function usePreferenciasNotificacao() {
  // Ref, não state: `permitido` precisa ser estável, senão a chegada das
  // preferências derruba e recria os canais realtime, que ficam sem assinatura.
  const prefsRef = useRef<Record<ChaveNotificacao, boolean> | null>(null);
  useEffect(() => {
    let vivo = true;
    carregarNotificacoes().then((v) => {
      if (vivo) prefsRef.current = v;
    });
    const parar = observarNotificacoes((v) => {
      prefsRef.current = v;
    });
    return () => {
      vivo = false;
      parar();
    };
  }, []);
  const permitido = useCallback((evento: string) => avisoPermitido(evento, prefsRef.current), []);
  return { permitido, atualizar: notificarMudanca };
}

const alertIcons: Record<string, typeof XCircle> = {
  error: XCircle,
  critical: XCircle,
  warning: AlertTriangle,
  info: Info,
  debug: Info,
  success: CheckCircle2,
  evaluation: FlaskConical,
};
const alertColors: Record<string, string> = {
  error: 'text-nexus-rose bg-nexus-rose/10',
  critical: 'text-nexus-rose bg-nexus-rose/10',
  warning: 'text-nexus-amber bg-nexus-amber/10',
  info: 'text-nexus-cyan bg-nexus-cyan/10',
  debug: 'text-muted-foreground bg-secondary/50',
  success: 'text-nexus-emerald bg-nexus-emerald/10',
  evaluation: 'text-nexus-violet bg-nexus-violet/10',
};

/** Alertas e traces do banco não têm coluna de "lido": o que esta pessoa já viu fica neste navegador. */
const CHAVE_LIDAS = 'nexus:notificacoes-lidas';
const MAX_LIDAS = 200;
function lerLidas(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(CHAVE_LIDAS) ?? '[]');
    return Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function NotificationsDrawer() {
  const { permitido } = usePreferenciasNotificacao();
  const [open, setOpen] = useState(false);
  const [realtimeNotifs, setRealtimeNotifs] = useState<Notification[]>([]);
  const [lidas, setLidas] = useState<string[]>(lerLidas);
  const queryClient = useQueryClient();

  const {
    data: dbAlerts = [],
    error,
    refetch,
  } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      // Fetch warning/error traces
      const { data: traces, error: erroTraces } = await supabaseExternal
        .from('agent_traces')
        .select('id, event, level, created_at, metadata')
        .in('level', ['warning', 'error', 'critical'])
        .order('created_at', { ascending: false })
        .limit(20);
      if (erroTraces) throw erroTraces;
      const traceNotifs = (traces ?? []).map((a) => ({
        id: a.id,
        type: 'trace' as const,
        title: a.event ?? '',
        level: a.level || 'info',
        created_at: a.created_at ?? new Date().toISOString(),
        read: false,
      }));
      // Fetch unresolved alerts (budget, guardrails, etc)
      const { data: alerts, error: erroAlertas } = await supabaseExternal
        .from('alerts')
        .select('id, title, message, severity, is_resolved, created_at')
        .eq('is_resolved', false)
        .order('created_at', { ascending: false })
        .limit(20);
      if (erroAlertas) throw erroAlertas;
      const alertNotifs: Notification[] = (alerts ?? []).map((a) => ({
        id: `alert-${a.id}`,
        type: 'trace' as const,
        title: a.title ?? '',
        description: a.message || undefined,
        level: a.severity || 'warning',
        created_at: a.created_at || new Date().toISOString(),
        read: false,
      }));
      return [...alertNotifs, ...traceNotifs];
    },
    enabled: open,
  });
  const erroConsulta = error;
  const recarregar = refetch;

  // Subscribe to realtime agent failure traces
  useEffect(() => {
    const channel = supabaseExternal
      .channel('notifications-traces')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'agent_traces',
          filter: 'level=in.(error,critical,warning)',
        },
        (payload: { new?: Record<string, unknown>; old?: Record<string, unknown> }) => {
          const row = payload.new as Record<string, unknown>;
          const notif: Notification = {
            id: String(row.id ?? ''),
            type: 'trace',
            title: String(row.event ?? ''),
            level: String(row.level || 'error'),
            created_at: String(row.created_at ?? ''),
            read: false,
          };
          setRealtimeNotifs((prev) => [notif, ...prev.slice(0, 49)]);
          queryClient.invalidateQueries({ queryKey: ['notifications'] });

          // Show toast for errors/critical
          if ((row.level === 'error' || row.level === 'critical') && permitido('agent.error')) {
            toast.error(`⚠️ Falha no agente: ${row.event}`, { duration: 5000 });
          }
        },
      )
      .subscribe();

    return () => {
      supabaseExternal.removeChannel(channel);
    };
  }, [queryClient, permitido]);

  // Subscribe to agent status changes
  useEffect(() => {
    const channel = supabaseExternal
      .channel('notifications-agents')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'agents' },
        (payload: { new?: Record<string, unknown>; old?: Record<string, unknown> }) => {
          const row = payload.new as Record<string, unknown>;
          const old = payload.old as Record<string, unknown>;
          if (old.status && row.status && old.status !== row.status) {
            const isFailure = row.status === 'deprecated' || row.status === 'archived';
            const isPromotion = row.status === 'production' || row.status === 'monitoring';
            const notif: Notification = {
              id: `agent-status-${row.id}-${Date.now()}`,
              type: 'trace',
              title: `"${row.name}" → ${row.status}`,
              description: `Status alterado de ${old.status} para ${row.status}`,
              level: isFailure ? 'warning' : isPromotion ? 'success' : 'info',
              created_at: new Date().toISOString(),
              read: false,
            };
            setRealtimeNotifs((prev) => [notif, ...prev.slice(0, 49)]);
            if (!permitido('agent.status')) return;
            if (isPromotion) {
              toast.success(`🚀 "${row.name}" está em ${row.status}!`, { duration: 5000 });
            } else if (isFailure) {
              toast.warning(`⚠️ "${row.name}" foi ${row.status}`, { duration: 5000 });
            } else {
              toast.info(`🔄 "${row.name}" → ${row.status}`, { duration: 4000 });
            }
          }
        },
      )
      .subscribe();

    return () => {
      supabaseExternal.removeChannel(channel);
    };
  }, [permitido]);

  // Subscribe to evaluation completions
  useEffect(() => {
    const channel = supabaseExternal
      .channel('notifications-evals')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'evaluation_runs' },
        (payload: { new?: Record<string, unknown>; old?: Record<string, unknown> }) => {
          const row = payload.new as Record<string, unknown>;
          const old = payload.old as Record<string, unknown>;
          if (old.status !== 'completed' && row.status === 'completed') {
            const passRate = typeof row.pass_rate === 'number' ? row.pass_rate : null;
            const notif: Notification = {
              id: `eval-${String(row.id ?? '')}`,
              type: 'evaluation',
              title: `Avaliação "${String(row.name ?? '')}" concluída`,
              description:
                passRate != null ? `Taxa de aprovação: ${(passRate * 100).toFixed(0)}%` : undefined,
              level: 'evaluation',
              created_at: String(row.completed_at || new Date().toISOString()),
              read: false,
            };
            setRealtimeNotifs((prev) => [notif, ...prev.slice(0, 49)]);
            if (permitido('eval.completed')) {
              toast.success(`✅ Avaliação "${row.name}" concluída!`, { duration: 5000 });
            }
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'evaluation_runs' },
        (payload: { new?: Record<string, unknown>; old?: Record<string, unknown> }) => {
          const row = payload.new as Record<string, unknown>;
          if (row.status === 'completed') {
            const notif: Notification = {
              id: `eval-${String(row.id ?? '')}`,
              type: 'evaluation',
              title: `Avaliação "${String(row.name ?? '')}" concluída`,
              level: 'evaluation',
              created_at: String(row.created_at ?? ''),
              read: false,
            };
            setRealtimeNotifs((prev) => [notif, ...prev.slice(0, 49)]);
          }
        },
      )
      .subscribe();

    return () => {
      supabaseExternal.removeChannel(channel);
    };
  }, [permitido]);

  // Zustand store notifications
  const storeNotifs = useNotificationStore((s) => s.notifications);
  const markStoreRead = useNotificationStore((s) => s.markAllRead);

  // Merge store + realtime + db alerts, deduplicate by id
  const allNotifs = useCallback(() => {
    const map = new Map<string, Notification>();
    for (const sn of storeNotifs) {
      if (!map.has(sn.id))
        map.set(sn.id, {
          id: sn.id,
          type: 'trace',
          title: sn.title,
          description: sn.message,
          level:
            sn.type === 'error'
              ? 'error'
              : sn.type === 'warning'
                ? 'warning'
                : sn.type === 'success'
                  ? 'success'
                  : 'info',
          created_at: sn.createdAt,
          read: sn.read,
        });
    }
    for (const n of [...realtimeNotifs, ...dbAlerts]) {
      if (!map.has(n.id))
        map.set(n.id, { ...n, title: n.title ?? '', read: n.read || lidas.includes(n.id) });
    }
    return Array.from(map.values())
      .sort((a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime())
      .slice(0, 30);
  }, [realtimeNotifs, dbAlerts, storeNotifs, lidas]);

  const notifications = allNotifs();
  const uniqueUnread = new Set([
    ...notifications
      .filter(
        (n) =>
          !n.read && (n.level === 'error' || n.level === 'critical' || n.type === 'evaluation'),
      )
      .map((n) => n.id),
    ...realtimeNotifs.filter((n) => !n.read && !lidas.includes(n.id)).map((n) => n.id),
  ]).size;

  const markAllRead = () => {
    setRealtimeNotifs((prev) => prev.map((n) => ({ ...n, read: true })));
    markStoreRead();
    const proximas = [...new Set([...notifications.map((n) => n.id), ...lidas])].slice(0, MAX_LIDAS);
    setLidas(proximas);
    try {
      localStorage.setItem(CHAVE_LIDAS, JSON.stringify(proximas));
    } catch {
      /* navegador sem espaço: vale só até recarregar a página */
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) markAllRead();
      }}
    >
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative text-muted-foreground hover:text-foreground"
          aria-label={`Notificações${uniqueUnread > 0 ? ` (${uniqueUnread})` : ''}`}
        >
          <Bell className="h-4 w-4" aria-hidden="true" />
          {uniqueUnread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 h-4 w-4 rounded-full nexus-gradient-bg flex items-center justify-center text-meta font-bold text-primary-foreground">
              {uniqueUnread > 9 ? '9+' : uniqueUnread}
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent className="w-[400px] sm:w-[440px] p-0">
        <SheetHeader className="px-5 pt-5 pb-3 border-b border-border/50">
          <SheetTitle className="text-title-sm font-heading font-bold text-foreground flex items-center justify-between">
            Notificações
            {notifications.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="text-meta text-muted-foreground h-7"
                onClick={markAllRead}
              >
                Marcar como lidas
              </Button>
            )}
          </SheetTitle>
          <SheetDescription className="sr-only">
            Alertas de agentes, avaliações e eventos operacionais em tempo real.
          </SheetDescription>
        </SheetHeader>

        <div className="overflow-y-auto px-5 mt-3 space-y-2 max-h-[calc(100vh-80px)]">
          {erroConsulta && (
            <div className="py-4">
              <QueryErrorState error={erroConsulta} onRetry={recarregar} variant="inline" />
            </div>
          )}
          {!erroConsulta && notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <Bell className="h-10 w-10 text-muted-foreground mb-3" />
              <p className="text-body-sm text-muted-foreground">Nenhuma notificação</p>
              <p className="text-meta text-muted-foreground/60 mt-1">
                Alertas de agentes e avaliações aparecerão aqui em tempo real
              </p>
            </div>
          ) : (
            notifications.map((notif) => {
              const Icon = alertIcons[notif.level] || Info;
              const color = alertColors[notif.level] || alertColors.info;
              return (
                <div
                  key={notif.id}
                  className={`rounded-lg border border-border/50 p-3 hover:bg-secondary/30 transition-colors cursor-pointer ${!notif.read ? 'bg-secondary/20' : ''}`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${color}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <p className="text-meta font-semibold text-foreground truncate">
                          {notif.title}
                        </p>
                        <span className="text-meta text-muted-foreground shrink-0 ml-2">
                          {new Date(notif.created_at).toLocaleString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      {notif.description && (
                        <p className="text-meta text-muted-foreground mt-0.5">
                          {notif.description}
                        </p>
                      )}
                      <div className="flex items-center gap-1.5 mt-1">
                        <span
                          className={`inline-block text-meta px-1.5 py-0.5 rounded font-medium ${color}`}
                        >
                          {notif.level}
                        </span>
                        {notif.type === 'evaluation' && (
                          <span className="inline-block text-meta bg-primary/10 text-primary px-1.5 py-0.5 rounded font-medium">
                            avaliação
                          </span>
                        )}
                        {!notif.read && (
                          <span className="h-1.5 w-1.5 rounded-full nexus-gradient-bg" />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
