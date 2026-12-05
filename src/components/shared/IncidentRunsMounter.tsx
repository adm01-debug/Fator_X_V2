/**
 * Sprint 33 — Realtime mount: toast on new incident runs.
 */
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { logger } from '@/lib/logger';

export function IncidentRunsMounter() {
  const { user } = useAuth();
  // Identidade, nao o objeto: o refresh de token entrega um `user` novo com o
  // mesmo id, e o efeito remontaria (etapa 270).
  const userId = user?.id;
  // Etapa 272: navegacao client-side dentro do Router, sem recarregar o bundle.
  const navigate = useNavigate();

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel('incident-runs-global')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'incident_runs' },
        (payload) => {
          const run = payload.new as { id: string; triggered_by?: string };
          toast('🚨 Playbook disparado', {
            description: `Origem: ${run.triggered_by ?? 'sistema'}`,
            action: {
              label: 'Ver',
              onClick: () => { navigate('/observability/playbooks'); },
            },
          });
        },
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR') logger.error('incident runs channel error');
      });

    return () => { supabase.removeChannel(channel); };
  }, [userId, navigate]);

  return null;
}
