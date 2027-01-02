import type { Database } from '@/integrations/supabase/types';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { PUBLISH_APPROVAL_MESSAGE } from '@/lib/agentAtivacao';

type AgentStatus = Database['public']['Enums']['agent_status'];

export async function bulkUpdateStatus(ids: string[], status: AgentStatus): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('agents')
    .update({ status })
    .in('id', ids)
    .select('id');
  if (error) throw error;
  // E131: o gatilho do banco nao falha, ele cancela a linha. Publicacao sem aprovacao
  // volta com menos ids do que foram pedidos; sem esta conferencia a lista dizia "ok".
  const gravados = new Set((data ?? []).map((linha) => linha.id as string));
  const recusados = ids.filter((id) => !gravados.has(id));
  if (recusados.length > 0) {
    const aviso = new Error(PUBLISH_APPROVAL_MESSAGE) as Error & { recusados?: string[] };
    aviso.recusados = recusados;
    throw aviso;
  }
}

export async function bulkDelete(ids: string[]): Promise<void> {
  const { error } = await supabaseExternal
    .from('agents')
    .delete()
    .in('id', ids);
  if (error) throw error;
}

export async function bulkAddTags(ids: string[], newTags: string[]): Promise<void> {
  // Fetch current tags for each agent, merge, and update
  const { data, error: fetchError } = await supabaseExternal
    .from('agents')
    .select('id, tags')
    .in('id', ids);
  if (fetchError) throw fetchError;

  for (const agent of data ?? []) {
    const merged = [...new Set([...(agent.tags ?? []), ...newTags])];
    const { error } = await supabaseExternal
      .from('agents')
      .update({ tags: merged })
      .eq('id', agent.id);
    if (error) throw error;
  }
}
