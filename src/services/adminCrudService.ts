/**
 * Nexus Agents Studio — Admin CRUD Service
 * Generic list/delete with hardcoded table whitelist for security.
 */
import { logger } from '@/lib/logger';
import { supabaseExternal } from '@/integrations/supabase/externalClient';

export const ALLOWED_ADMIN_TABLES = [
  'agents',
  'agent_traces',
  'knowledge_bases',
  'prompt_versions',
  'evaluation_runs',
  'oracle_history',
] as const;

export type AdminTable = typeof ALLOWED_ADMIN_TABLES[number];

function assertAllowed(table: string): asserts table is AdminTable {
  if (!ALLOWED_ADMIN_TABLES.includes(table as AdminTable)) {
    const msg = `Table "${table}" is not in the admin whitelist`;
    logger.error('Admin operation denied', { table, reason: 'not_in_whitelist' });
    throw new Error(msg);
  }
}

/** `busca` filtra no banco: na tela, só alcançaria as linhas que já vieram no recorte. */
export async function listAdminRows(
  table: string,
  limit = 200,
  busca?: { termo: string; colunas: readonly string[] },
): Promise<Record<string, unknown>[]> {
  assertAllowed(table);
  let consulta = supabaseExternal.from(table).select('*');
  // Vírgula, parêntese, aspas, barra e curinga têm significado no filtro do PostgREST.
  const termo = busca?.termo.replace(/[,()"\\%*]/g, ' ').trim();
  if (termo && busca?.colunas.length) {
    consulta = consulta.or(busca.colunas.map((c) => `${c}.ilike.%${termo}%`).join(','));
  }
  const { data, error } = await consulta.order('created_at', { ascending: false }).limit(limit);
  if (error) {
    logger.error('Failed to list admin rows', { table, error: error.message });
    throw error;
  }
  return (data ?? []) as Record<string, unknown>[];
}

export async function deleteAdminRow(table: string, id: string): Promise<void> {
  assertAllowed(table);
  const { data, error } = await supabaseExternal
    .from(table)
    .delete()
    .eq('id', id)
    .select('id');
  if (error) {
    logger.error('Failed to delete admin row', { table, id, error: error.message });
    throw error;
  }
  if (!data?.length) {
    throw new Error('Nada foi removido: registro inexistente ou sem permissão para excluir');
  }
}
