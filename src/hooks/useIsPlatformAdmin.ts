import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabaseExternal } from '@/integrations/supabase/externalClient';

/**
 * Admin da plataforma (`is_platform_admin`), distinto de admin de um workspace.
 * `null` enquanto a resposta não chega; falha na consulta vale como `false`.
 */
export function useIsPlatformAdmin(): boolean | null {
  const { user } = useAuth();
  const userId = user?.id;
  const [resposta, setResposta] = useState<{ userId: string; valor: boolean } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void supabaseExternal
      .rpc('is_platform_admin', { _user_id: userId })
      .then(({ data, error }) => {
        if (!cancelled) setResposta({ userId, valor: !error && data === true });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (!userId) return false;
  return resposta?.userId === userId ? resposta.valor : null;
}
