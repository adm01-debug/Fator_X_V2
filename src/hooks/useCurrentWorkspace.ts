/**
 * useCurrentWorkspace — resolve o workspace_id do usuário logado.
 *
 * Etapa 100 do `docs/qa/04-PLANO.md` (RBAC-04). Este arquivo é o resolvedor
 * canônico — 17 arquivos o consomem — e `resolveWorkspaceId` é a função pura que
 * serviços chamam, porque serviço não é componente e não pode usar hook. Criar um
 * hook novo deixaria dois resolvedores concorrentes, que é o defeito que esta
 * etapa fecha.
 *
 * Vale primeiro o workspace escolhido no `WorkspaceSwitcher`, se o usuário ainda for
 * membro dele. Sem escolha válida, a resolução é determinística: `invited_at` (nulos primeiro)
 * e depois `id`, e o resultado vira o ativo, para `agentService` seguir o mesmo. Sem
 * `order()`, o Postgres não garante ordem em `SELECT … LIMIT 1`, e quem participa
 * de mais de um workspace podia receber permissões de um workspace diferente a
 * cada carregamento da página. `id` é o único desempate garantido: é a única
 * coluna NOT NULL e única da tabela — `invited_at` e `created_at` são anuláveis
 * (medido no schema de produção em 02/12).
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  readStoredWorkspaceId,
  storeWorkspaceId,
  subscribeActiveWorkspace,
} from '@/lib/activeWorkspace';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';

export { EVENTO_WORKSPACE_ATIVO } from '@/lib/activeWorkspace';

/**
 * Resolve, de forma determinística, qual workspace responde pelo usuário.
 * Lança o erro do banco em vez de engolir: quem chama decide o que fazer.
 */
export async function resolveWorkspaceId(userId: string): Promise<string | null> {
  const escolhido = readStoredWorkspaceId();
  if (escolhido) {
    const { data, error } = await supabaseExternal
      .from('workspace_members')
      .select('workspace_id')
      .eq('user_id', userId)
      .eq('workspace_id', escolhido)
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (data) return escolhido;
  }
  const { data, error } = await supabaseExternal
    .from('workspace_members')
    .select('workspace_id')
    .eq('user_id', userId)
    .order('invited_at', { ascending: true, nullsFirst: true })
    .order('id', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  // Outra resolução terminou primeiro e já fixou o ativo (só grava o que conferiu): vale ela.
  const jaFixado = readStoredWorkspaceId();
  if (jaFixado && jaFixado !== escolhido) return jaFixado;
  const resolvido = (data?.workspace_id as string | undefined) ?? null;
  if (resolvido) storeWorkspaceId(resolvido);
  return resolvido;
}

/**
 * Mesma resolução, para quem não tem o `userId` em mão: pega o usuário
 * autenticado e devolve o workspace dele. Etapa 101 — os três pontos de
 * `monitoringService`/`knowledgeService` consultavam `workspace_members` SEM
 * nenhum filtro de usuário, então o workspace saía arbitrário entre todas as
 * linhas que a consulta enxergasse.
 */
export async function resolveWorkspaceIdAtual(): Promise<string | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.id) return null;
  return resolveWorkspaceId(user.id);
}

export function useCurrentWorkspace(): { workspaceId: string | null; loading: boolean } {
  const { user } = useAuth();
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const escolhido = useSyncExternalStore(subscribeActiveWorkspace, readStoredWorkspaceId);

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
  }, [user?.id, escolhido]);

  return { workspaceId, loading };
}
