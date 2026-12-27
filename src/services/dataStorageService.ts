/**
 * Nexus Agents Studio — Data Storage Service
 * Aggregates real-time row counts across the main domain tables.
 * Used by DataStoragePage to show storage utilization at a glance.
 */
import { fromTable } from '@/lib/supabaseExtended';
import { logger } from '@/lib/logger';

/** `null` = a contagem falhou; zero é medição. */
export interface DataStorageStats {
  agents: number | null;
  knowledgeBases: number | null;
  traces: number | null;
  evaluations: number | null;
  prompts: number | null;
  total: number | null;
}

async function countTable(tableName: string): Promise<number | null> {
  const { count, error } = await fromTable(tableName)
    .select('id', { count: 'exact', head: true });
  if (error) {
    logger.error(`Failed to count ${tableName}`, { error: error.message });
    return null;
  }
  return count ?? 0;
}

/**
 * Returns row counts for the 5 main domain tables in parallel.
 * A table that fails to count comes back as `null` so a single missing table
 * does not blank the entire dashboard nor pass as a measured zero. The total
 * is only known when every table was counted.
 */
export async function getDataStorageStats(): Promise<DataStorageStats> {
  const [agents, knowledgeBases, traces, evaluations, prompts] = await Promise.all([
    countTable('agents'),
    countTable('knowledge_bases'),
    countTable('agent_traces'),
    countTable('evaluation_runs'),
    countTable('prompt_versions'),
  ]);
  const contagens = [agents, knowledgeBases, traces, evaluations, prompts];
  return {
    agents,
    knowledgeBases,
    traces,
    evaluations,
    prompts,
    total: contagens.includes(null) ? null : contagens.reduce<number>((s, n) => s + (n ?? 0), 0),
  };
}
