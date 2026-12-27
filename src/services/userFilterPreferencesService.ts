/**
 * User filter preferences — persists per-user, per-scope filter state in Cloud.
 * Falls back gracefully (caller manages localStorage fallback).
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';
import { asJson } from '@/lib/supabaseExtended';

export type FilterScope =
  | 'agent_traces'
  | 'skills_marketplace'
  | 'skill_demand'
  | 'notification_matrix'
  | 'workspace_general';

/**
 * `null` = nada salvo. Falha de leitura também vira `null`, a menos que quem chama
 * peça `lancarErro` porque precisa distinguir as duas coisas.
 */
export async function getUserFilters<T = Record<string, unknown>>(
  scope: FilterScope,
  { lancarErro = false }: { lancarErro?: boolean } = {},
): Promise<T | null> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) {
    if (lancarErro) throw new Error('Sessão expirada');
    return null;
  }
  try {
    const { data, error } = await supabaseExternal
      .from('user_filter_preferences')
      .select('filters')
      .eq('user_id', userId)
      .eq('scope', scope)
      .maybeSingle();
    if (error) throw error;
    return (data?.filters ?? null) as T | null;
  } catch (e) {
    logger.warn('[userFilterPreferences] read failed', e);
    if (lancarErro) throw e;
    return null;
  }
}

export async function saveUserFilters<T = Record<string, unknown>>(
  scope: FilterScope,
  filters: T,
): Promise<boolean> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) return false;
  try {
    const { error } = await supabaseExternal
      .from('user_filter_preferences')
      .upsert(asJson({ user_id: userId, scope, filters, updated_at: new Date().toISOString() }), {
        onConflict: 'user_id,scope',
      });
    if (error) throw error;
    return true;
  } catch (e) {
    logger.warn('[userFilterPreferences] save failed', e);
    return false;
  }
}

export async function deleteUserFilters(scope: FilterScope): Promise<boolean> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) return false;
  try {
    const { error } = await supabaseExternal
      .from('user_filter_preferences')
      .delete()
      .eq('user_id', userId)
      .eq('scope', scope);
    if (error) throw error;
    return true;
  } catch (e) {
    logger.warn('[userFilterPreferences] delete failed', e);
    return false;
  }
}
