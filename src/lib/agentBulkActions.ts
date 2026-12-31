import type { Database } from '@/integrations/supabase/types';
import { supabaseExternal } from '@/integrations/supabase/externalClient';

type AgentStatus = Database['public']['Enums']['agent_status'];

// A RLS filtra a linha sem permissão e não devolve erro: sem conferir o retorno,
// o lote "dá certo" sem mudar nada.
function assertAllAffected(ids: string[], rows: unknown[] | null, verb: string): void {
  const affected = rows?.length ?? 0;
  if (affected < ids.length) {
    throw new Error(
      `${affected} de ${ids.length} agente(s) ${verb}. Os demais você não tem permissão para alterar ou já não existem; recarregue a página.`,
    );
  }
}

export async function bulkUpdateStatus(ids: string[], status: AgentStatus): Promise<void> {
  const { data, error } = await supabaseExternal
    .from('agents')
    .update({ status })
    .in('id', ids)
    .select('id');
  if (error) throw error;
  assertAllAffected(ids, data, 'atualizado(s)');
}

export async function bulkDelete(ids: string[]): Promise<void> {
  const { data, error } = await supabaseExternal.from('agents').delete().in('id', ids).select('id');
  if (error) throw error;
  assertAllAffected(ids, data, 'removido(s)');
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
