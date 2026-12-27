/**
 * Nexus — Knowledge Decay Detection Service (T08)
 * Identifies stale, outdated, or low-confidence knowledge that should
 * be refreshed or pruned. Uses simple heuristics:
 *  - Age (days since last update)
 *  - Access frequency (read_count, if available)
 *  - Importance score (relevance_score)
 *
 * Decay score = combined signal where higher = more decayed (worse).
 * Recommendations: 'fresh', 'review', 'refresh', 'archive'.
 */
import { logger } from '@/lib/logger';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { marcaDeArquivada, soMemoriaAtiva } from '@/lib/memory/tiers';

export type DecayLevel = 'fresh' | 'review' | 'refresh' | 'archive';

export interface DecayItem {
  id: string;
  type: 'memory' | 'knowledge_base' | 'document';
  name: string;
  content_preview?: string | null;
  age_days: number;
  importance: number | null;
  decay_score: number;
  level: DecayLevel;
  last_updated: string | null;
  recommendation: string;
}

export interface DecayReport {
  total_scanned: number;
  /** Memórias que existem na base; maior que `total_scanned` quando o limite cortou. */
  total_available: number;
  /** Memórias já arquivadas: fora da análise, mas ainda na base. */
  archived_count: number;
  fresh_count: number;
  review_count: number;
  refresh_count: number;
  archive_count: number;
  items: DecayItem[];
}

const RECOMMENDATIONS: Record<DecayLevel, string> = {
  fresh: 'Conhecimento atualizado — nenhuma ação necessária',
  review: 'Considere validar este conteúdo nas próximas semanas',
  refresh: 'Conteúdo desatualizado — atualize com fontes recentes',
  archive: 'Muito antigo e baixa relevância — considere arquivar',
};

/**
 * Computes decay score and level for an item based on age + importance.
 *
 * Score formula:
 *  - Age component: min(1, age_days / 180)  → 0..1 over 6 months
 *  - Importance component: 1 - importance   → 0..1 (low importance hurts)
 *  - Final: weighted avg (60% age + 40% low-importance)
 */
export function computeDecayScore(
  ageDays: number,
  importance: number | null,
): {
  score: number;
  level: DecayLevel;
} {
  const ageComponent = Math.min(1, ageDays / 180);
  const lowImportanceComponent = 1 - (importance ?? 0.5);
  const score = 0.6 * ageComponent + 0.4 * lowImportanceComponent;

  let level: DecayLevel;
  if (score < 0.3) level = 'fresh';
  else if (score < 0.5) level = 'review';
  else if (score < 0.75) level = 'refresh';
  else level = 'archive';

  return { score: Number(score.toFixed(3)), level };
}

/**
 * Scans the `limit` least recently updated memories and computes decay metrics for each.
 * Returns a sorted report (most decayed first). Throws when the read fails: um relatório
 * zerado seria lido como "não há memórias".
 */
export async function detectKnowledgeDecay(limit = 200): Promise<DecayReport> {
  const {
    data: memData,
    error: memErr,
    count,
  } = await supabaseExternal
    .from('agent_memories')
    .select('id, content, source, created_at, updated_at, relevance_score, memory_type', {
      count: 'exact',
    })
    .or(soMemoriaAtiva())
    .order('updated_at', { ascending: true, nullsFirst: true })
    .limit(limit);

  if (memErr) {
    logger.error('detectKnowledgeDecay memories failed', { error: memErr.message });
    throw new Error(memErr.message);
  }

  const { count: arquivadas, error: erroArquivadas } = await supabaseExternal
    .from('agent_memories')
    .select('id', { count: 'exact', head: true })
    .lte('expires_at', new Date().toISOString());
  if (erroArquivadas) {
    logger.error('detectKnowledgeDecay archived count failed', { error: erroArquivadas.message });
    throw new Error(erroArquivadas.message);
  }

  const now = Date.now();
  const items: DecayItem[] = ((memData ?? []) as Array<Record<string, unknown>>).map((m) => {
    const ultimaEdicao = m.updated_at ?? m.created_at;
    const updatedAt = ultimaEdicao ? new Date(String(ultimaEdicao)) : null;
    const ageDays = updatedAt ? (now - updatedAt.getTime()) / (24 * 60 * 60 * 1000) : 0;
    const importance = typeof m.relevance_score === 'number' ? m.relevance_score : null;
    const { score, level } = computeDecayScore(ageDays, importance);
    const content = String(m.content ?? '');

    return {
      id: String(m.id),
      type: 'memory' as const,
      name: content.slice(0, 60) + (content.length > 60 ? '…' : ''),
      content_preview: content.slice(0, 200),
      age_days: Number(ageDays.toFixed(1)),
      importance,
      decay_score: score,
      level,
      last_updated: updatedAt ? updatedAt.toISOString() : null,
      recommendation: RECOMMENDATIONS[level],
    };
  });

  const sortedItems = items.sort((a, b) => b.decay_score - a.decay_score);

  return {
    total_scanned: items.length,
    total_available: count ?? items.length,
    archived_count: arquivadas ?? 0,
    fresh_count: items.filter((i) => i.level === 'fresh').length,
    review_count: items.filter((i) => i.level === 'review').length,
    refresh_count: items.filter((i) => i.level === 'refresh').length,
    archive_count: items.filter((i) => i.level === 'archive').length,
    items: sortedItems,
  };
}

/**
 * Arquiva memórias decaídas: agentes e listas deixam de usá-las, e elas continuam na base.
 * Devolve quantas o banco aceitou arquivar.
 */
export async function archiveDecayedItems(itemIds: string[]): Promise<number> {
  if (itemIds.length === 0) return 0;

  const { data, error } = await supabaseExternal
    .from('agent_memories')
    .update(marcaDeArquivada())
    .in('id', itemIds)
    .select('id');

  if (error) {
    logger.error('archiveDecayedItems failed', { error: error.message });
    throw new Error(error.message);
  }

  // A RLS filtra em silêncio: sem linha alterada, nada foi arquivado.
  if (!data?.length) {
    throw new Error('Nenhuma memória foi arquivada (sem permissão ou já removida).');
  }
  return data.length;
}
