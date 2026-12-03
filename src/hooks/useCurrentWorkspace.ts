/**
 * useCurrentWorkspace — resolve o workspace_id do usuário logado.
 *
 * Etapa 100 do `docs/qa/04-PLANO.md` (RBAC-04). Este arquivo é o resolvedor
 * canônico — 17 arquivos o consomem — e `resolveWorkspaceId` é a função pura que
 * serviços chamam, porque serviço não é componente e não pode usar hook. Criar um
 * hook novo deixaria dois resolvedores concorrentes, que é o defeito que esta
 * etapa fecha.
 *
 * A escolha é determinística: `invited_at` (nulos primeiro) e depois `id`. Sem
 * `order()`, o Postgres não garante ordem em `SELECT … LIMIT 1`, e quem participa
 * de mais de um workspace podia receber permissões de um workspace diferente a
 * cada carregamento da página. `id` é o único desempate garantido: é a única
 * coluna NOT NULL e única da tabela — `invited_at` e `created_at` são anuláveis
 * (medido no schema de produção em 02/12).
 */
import { useEffect, useState } from 'react';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { useAuth } from '@/contexts/AuthContext';
import { logger } from '@/lib/logger';

/**
 * Resolve, de forma determinística, qual workspace responde pelo usuário.
 * Lança o erro do banco em vez de engolir: quem chama decide o que fazer.
 */
export async function resolveWorkspaceId(userId: string): Promise<string | null> {
  const { data, error } = await supabaseExternal
    .from('workspace_members')
    .select('workspace_id')
    .eq('user_id', userId)
    .order('invited_at', { ascending: true, nullsFirst: true })
    .order('id', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data?.workspace_id as string | undefined) ?? null;
}

export function useCurrentWorkspace(): { workspaceId: string | null; loading: boolean } {
  const { user } = useAuth();
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user?.id) {
      setWorkspaceId(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const resolvido = await resolveWorkspaceId(user.id);
        if (cancelled) return;
        setWorkspaceId(resolvido);
      } catch (e) {
        if (!cancelled) {
          logger.error('useCurrentWorkspace failed', {
            error: e instanceof Error ? e.message : String(e),
          });
          setWorkspaceId(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  return { workspaceId, loading };
}
