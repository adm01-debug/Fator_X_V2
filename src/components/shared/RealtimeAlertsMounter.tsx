/**
 * RealtimeAlertsMounter — os quatro alertas globais de realtime num canal só.
 *
 * Etapa 271: eram quatro componentes, cada um abrindo o próprio websocket, com
 * o mesmo esqueleto e o mesmo destino (toast). O `supabase-js` aceita vários
 * `.on()` no mesmo canal antes do `.subscribe()`, então um canal cobre os quatro.
 *
 * O cliente é o de autenticação (`@/integrations/supabase/client`) porque é o
 * que os quatro usavam e é o projeto onde as tabelas existem: em produção o
 * build referencia só `qdlnzopxrlsoljcrcmzv`, que é o banco externo (ADR 006).
 * Trocá-lo por `supabaseExternal` aqui não muda nada quando as variáveis
 * `VITE_EXTERNAL_*` estão definidas, e mudaria o alvo quando não estão.
 *
 * Cada `toast` abaixo é mensagem ao usuário: texto, severidade e duração são
 * os mesmos dos quatro componentes originais.
 */
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { logger } from '@/lib/logger';

export function RealtimeAlertsMounter() {
  const { user } = useAuth();
  // Identidade, nao o objeto: o refresh de token entrega um `user` novo com o
  // mesmo id, e o efeito remontaria (etapa 270).
  const userId = user?.id;
  const navigate = useNavigate();

  useEffect(() => {
    if (!userId) return;

    const channel = supabase
      .channel('global-alerts')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'synthetic_results',
          filter: 'success=eq.false',
        },
        (payload) => {
          const row = payload.new as {
            check_id: string;
            error_message: string | null;
            latency_ms: number | null;
          };
          toast.error('Synthetic check falhou', {
            description: row.error_message ?? `Latência ${row.latency_ms}ms acima do threshold`,
            duration: 8000,
          });
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'cost_alerts' },
        (payload) => {
          const row = payload.new as {
            severity: string;
            scope_label: string | null;
            observed_cost_usd: number;
            baseline_cost_usd: number;
            z_score: number;
          };
          const label = row.scope_label ?? 'Workspace';
          const desc = `Custo observado $${Number(row.observed_cost_usd).toFixed(2)} vs baseline $${Number(row.baseline_cost_usd).toFixed(2)} (z=${Number(row.z_score).toFixed(1)})`;
          if (row.severity === 'critical') {
            toast.error(`Anomalia crítica de custo — ${label}`, {
              description: desc,
              duration: 10000,
            });
          } else {
            toast.warning(`Anomalia de custo — ${label}`, { description: desc, duration: 8000 });
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'budget_events' },
        (payload) => {
          const row = payload.new as {
            event_type: string;
            period: string;
            period_spend_usd: number;
            period_limit_usd: number;
            pct_used: number;
          };
          const desc = `Gasto $${Number(row.period_spend_usd).toFixed(2)} de $${Number(row.period_limit_usd).toFixed(2)} (${row.pct_used}%) — período ${row.period === 'daily' ? 'diário' : 'mensal'}`;
          switch (row.event_type) {
            case 'hard_block':
              toast.error('Orçamento esgotado — chamadas bloqueadas', {
                description: desc,
                duration: 12000,
              });
              break;
            case 'agent_paused':
              toast.error('Agentes pausados automaticamente', {
                description: desc,
                duration: 12000,
              });
              break;
            case 'soft_warning':
              toast.warning('Aviso de orçamento', { description: desc, duration: 8000 });
              break;
            case 'reset':
              toast.success('Orçamento reiniciado', { duration: 5000 });
              break;
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'incident_runs' },
        (payload) => {
          const run = payload.new as { id: string; triggered_by?: string };
          toast('🚨 Playbook disparado', {
            description: `Origem: ${run.triggered_by ?? 'sistema'}`,
            action: {
              label: 'Ver',
              onClick: () => {
                navigate('/observability/playbooks');
              },
            },
          });
        },
      )
      // Etapa 272: dentro do Router, a troca de rota nao recarrega o bundle.
      .subscribe((status) => {
        // Era o unico dos quatro que logava erro de canal; agora cobre os quatro.
        if (status === 'CHANNEL_ERROR') logger.error('global alerts channel error');
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, navigate]);

  return null;
}
