/**
 * Nexus — Entity Resolution Service (T07)
 * Detects duplicate or near-duplicate agent memories. Uses lightweight
 * client-side similarity (normalized string + token overlap) so it
 * works without an extra Edge Function.
 *
 * Strategy:
 *  1. Normalize text (lowercase, strip punctuation, collapse spaces)
 *  2. Compute token-overlap Jaccard similarity
 *  3. Group entries with similarity >= threshold (default 0.7)
 *  4. Return clusters with canonical pick (longest content as canonical)
 */
import { logger } from '@/lib/logger';
import { getWorkspaceId } from '@/lib/agentService';
import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { marcaDeArquivada, soMemoriaAtiva } from '@/lib/memory/tiers';

export interface EntityCandidate {
  id: string;
  content: string;
  source?: string | null;
  created_at?: string | null;
  memory_type?: string | null;
}

export interface EntityCluster {
  /** The cluster's canonical entry (longest content / highest signal) */
  canonical: EntityCandidate;
  /** All other entries that resolve to the same entity */
  duplicates: EntityCandidate[];
  /** Average similarity inside the cluster (0..1) */
  avg_similarity: number;
  /** Total members count */
  size: number;
}

export interface EntityResolutionReport {
  total_scanned: number;
  cluster_count: number;
  duplicates_found: number;
  clusters: EntityCluster[];
}

/**
 * Normalizes a string for fuzzy comparison.
 *  - Lowercase
 *  - Remove diacritics (NFD + strip combining marks)
 *  - Strip punctuation
 *  - Collapse whitespace
 */
export function normalizeForCompare(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Tokenizes a normalized string into words. Returns a Set for fast
 * intersection ops.
 */
function tokenize(s: string): Set<string> {
  return new Set(
    normalizeForCompare(s)
      .split(' ')
      .filter((t) => t.length >= 3),
  );
}

/**
 * Jaccard similarity between two strings based on word tokens.
 * Returns 0..1 (1 = identical token sets).
 */
export function jaccardSimilarity(a: string, b: string): number {
  const ta = tokenize(a);
  const tb = tokenize(b);
  if (ta.size === 0 && tb.size === 0) return 1;
  if (ta.size === 0 || tb.size === 0) return 0;
  let intersection = 0;
  for (const t of ta) {
    if (tb.has(t)) intersection++;
  }
  const union = ta.size + tb.size - intersection;
  return intersection / union;
}

/**
 * Groups candidates into entity clusters using greedy nearest-neighbor.
 * Each candidate is compared against the canonical of every existing
 * cluster. If similarity >= threshold the candidate joins that cluster.
 * Otherwise a new cluster is created.
 */
export function clusterCandidates(candidates: EntityCandidate[], threshold = 0.7): EntityCluster[] {
  const clusters: EntityCluster[] = [];

  for (const cand of candidates) {
    let bestCluster: EntityCluster | null = null;
    let bestSim = 0;

    for (const c of clusters) {
      const sim = jaccardSimilarity(cand.content, c.canonical.content);
      if (sim >= threshold && sim > bestSim) {
        bestCluster = c;
        bestSim = sim;
      }
    }

    if (bestCluster) {
      bestCluster.duplicates.push(cand);
      // Update running average similarity
      const prevTotal = bestCluster.avg_similarity * (bestCluster.size - 1);
      bestCluster.size++;
      bestCluster.avg_similarity = (prevTotal + bestSim) / (bestCluster.size - 1);

      // If this candidate has longer content, promote it as canonical
      if (cand.content.length > bestCluster.canonical.content.length) {
        bestCluster.duplicates.push(bestCluster.canonical);
        bestCluster.canonical = cand;
        bestCluster.duplicates = bestCluster.duplicates.filter((d) => d.id !== cand.id);
      }
    } else {
      clusters.push({
        canonical: cand,
        duplicates: [],
        avg_similarity: 1,
        size: 1,
      });
    }
  }

  // Only keep clusters with at least one duplicate
  return clusters.filter((c) => c.duplicates.length > 0);
}

/**
 * Loads up to `limit` recent memories and runs entity resolution
 * over their content. Returns clusters of likely duplicates.
 */
export async function resolveMemoryEntities(
  limit = 200,
  threshold = 0.7,
): Promise<EntityResolutionReport> {
  try {
    const { data, error } = await supabaseExternal
      .from('agent_memories')
      .select('id, content, source, created_at, memory_type')
      .or(soMemoriaAtiva())
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      logger.error('resolveMemoryEntities query failed', { error: error.message });
      return { total_scanned: 0, cluster_count: 0, duplicates_found: 0, clusters: [] };
    }

    const candidates = ((data ?? []) as EntityCandidate[]).filter(
      (c) => c.content && c.content.length >= 10,
    );

    const clusters = clusterCandidates(candidates, threshold);
    const duplicatesFound = clusters.reduce((acc, c) => acc + c.duplicates.length, 0);

    return {
      total_scanned: candidates.length,
      cluster_count: clusters.length,
      duplicates_found: duplicatesFound,
      clusters: clusters.sort((a, b) => b.size - a.size),
    };
  } catch (e) {
    logger.error('resolveMemoryEntities threw', {
      error: e instanceof Error ? e.message : String(e),
    });
    return { total_scanned: 0, cluster_count: 0, duplicates_found: 0, clusters: [] };
  }
}

/**
 * Registra o merge em `audit_events` antes de arquivar; sem o registro, nada é
 * arquivado. Só ids: a trilha é lida por todo o workspace e a memória pode ser privada.
 */
async function registrarMerge(
  canonicalId: string,
  duplicateIds: string[],
  contentUpdated: boolean,
): Promise<void> {
  const { data: auth, error: authErr } = await supabase.auth.getUser();
  if (authErr || !auth.user) throw new Error('Não autenticado');

  const { data, error } = await supabaseExternal
    .from('agent_memories')
    .select('id, workspace_id')
    .in('id', duplicateIds)
    .limit(duplicateIds.length);
  if (error) throw new Error(error.message);

  // Um evento por workspace: o dono de vários não vaza ids de um para outro.
  const porWorkspace = new Map<string, string[]>();
  for (const row of (data ?? []) as Array<{ id: string; workspace_id: string | null }>) {
    const ws = row.workspace_id ?? (await getWorkspaceId());
    porWorkspace.set(ws, [...(porWorkspace.get(ws) ?? []), row.id]);
  }
  if (porWorkspace.size === 0) return;

  const { error: logErr } = await supabaseExternal.from('audit_events').insert(
    [...porWorkspace].map(([workspaceId, archivedIds]) => ({
      workspace_id: workspaceId,
      user_id: auth.user.id,
      event_type: 'memory.merge',
      resource_type: 'agent_memory',
      resource_id: canonicalId,
      action: 'merge',
      metadata: { archived_ids: archivedIds, content_updated: contentUpdated },
    })),
  );
  if (logErr) {
    logger.error('registrarMerge failed', { error: logErr.message });
    throw new Error(`Merge cancelado: não foi possível registrar o log (${logErr.message})`);
  }
}

/**
 * Merges a cluster: arquiva as duplicatas e mantém só a canônica nas listas ativas.
 * Devolve quantas linhas o banco aceitou arquivar.
 */
export async function mergeEntityCluster(cluster: EntityCluster): Promise<number> {
  if (cluster.duplicates.length === 0) return 0;
  const duplicadas = cluster.duplicates.map((d) => d.id);
  await registrarMerge(cluster.canonical.id, duplicadas, false);

  const { data, error } = await supabaseExternal
    .from('agent_memories')
    .update(marcaDeArquivada())
    .in('id', duplicadas)
    .select('id');

  if (error) {
    logger.error('mergeEntityCluster failed', { error: error.message });
    throw new Error(error.message);
  }

  return data?.length ?? 0;
}

/**
 * Merge manual (wizard):
 *  - `canonicalId`: id da entrada que permanecerá.
 *  - `canonicalContent`: conteúdo final da entrada canônica (após edição).
 *  - `duplicateIds`: ids que serão arquivados. Não devem incluir `canonicalId`.
 *
 * Executa update do canônico (se conteúdo mudou) e arquiva as duplicatas
 * em duas operações consecutivas. Retorna `{ updated, deleted }`.
 */
export async function mergeEntitiesManually(params: {
  canonicalId: string;
  canonicalContent: string;
  duplicateIds: string[];
  originalContent?: string;
}): Promise<{ updated: boolean; deleted: number }> {
  const { canonicalId, canonicalContent, duplicateIds, originalContent } = params;

  if (!canonicalId) throw new Error('canonicalId é obrigatório');
  if (duplicateIds.includes(canonicalId)) {
    throw new Error('canonicalId não pode estar em duplicateIds');
  }

  let updated = false;
  if (originalContent !== undefined && canonicalContent !== originalContent) {
    const { data: atualizadas, error: upErr } = await supabaseExternal
      .from('agent_memories')
      .update({ content: canonicalContent })
      .eq('id', canonicalId)
      .select('id');
    if (upErr) {
      logger.error('mergeEntitiesManually update failed', { error: upErr.message });
      throw new Error(upErr.message);
    }
    // Zero linhas = a canônica sumiu ou é de outro: não arquiva as duplicatas dela.
    if (!atualizadas?.length) {
      throw new Error('A entrada canônica não existe mais ou você não pode alterá-la');
    }
    updated = true;
  }

  let deleted = 0;
  if (duplicateIds.length > 0) {
    await registrarMerge(canonicalId, duplicateIds, updated);
    const { data: arquivadas, error: delErr } = await supabaseExternal
      .from('agent_memories')
      .update(marcaDeArquivada())
      .in('id', duplicateIds)
      .select('id');
    if (delErr) {
      logger.error('mergeEntitiesManually archive failed', { error: delErr.message });
      throw new Error(delErr.message);
    }
    deleted = arquivadas?.length ?? 0;
  }

  return { updated, deleted };
}
