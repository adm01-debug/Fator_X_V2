/**
 * Context Tiers Service — L0/L1/L2 hierarchical context management
 * Inspired by OpenViking (ByteDance, 20K+ stars)
 *
 * L0 (Abstract): ~100 tokens — one-sentence summary for relevance check
 * L1 (Overview): ~2K tokens — structure and key points for planning
 * L2 (Details): Full content — loaded on demand
 *
 * chunks.l0_abstract / l1_overview existem no banco e sao alimentadas pelo
 * trigger trg_chunks_fill_context_tiers; search_context_l0 devolve os tres tiers.
 */

import { supabaseExternal } from '@/integrations/supabase/externalClient';

export interface ContextTier {
  chunk_id: string;
  document_id: string;
  collection_id: string;
  l0_abstract: string;
  l1_overview: string;
  l2_content: string;
  token_count: number;
  relevance_score?: number;
}

// Phase 1: Search L0 abstracts for quick relevance filtering
export async function searchL0(query: string, collectionId?: string, limit = 20): Promise<ContextTier[]> {
  const { data, error } = await (supabaseExternal.rpc as (fn: string, params: Record<string, unknown>) => ReturnType<typeof supabaseExternal.rpc>)(
    'search_context_l0', {
      p_query: query,
      p_collection_id: collectionId || null,
      p_limit: limit,
    }
  );
  if (error) throw error;
  return (data ?? []) as unknown as ContextTier[];
}

/**
 * Lote de ids por requisição. O PostgREST monta o `.in()` na URL; com algumas
 * centenas de ids a URL estoura o limite do servidor e volta 414 — a busca
 * semântica falha inteira. Fatiar mantém o resultado completo (a união dos
 * lotes é o conjunto pedido) e torna o 414 impossível.
 */
const ID_BATCH = 200;

async function fetchChunksByIds(
  chunkIds: string[],
  columns: string,
): Promise<Array<Record<string, unknown>>> {
  const unique = Array.from(new Set(chunkIds.filter((id) => typeof id === 'string' && id.length > 0)));
  if (unique.length === 0) return [];

  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += ID_BATCH) {
    batches.push(unique.slice(i, i + ID_BATCH));
  }
  const results = await Promise.all(
    batches.map(async (batch) => {
      const { data, error } = await supabaseExternal.from('chunks').select(columns).in('id', batch);
      if (error) throw error;
      return (data ?? []) as unknown as Array<Record<string, unknown>>;
    }),
  );
  // `flat()` preserva todos os itens; a ordem entre lotes não importa para um
  // contexto de RAG, mas a união dos conjuntos tem de ser exatamente a pedida.
  return results.flat();
}

function toTier(
  c: Record<string, unknown>,
  incluirConteudo: boolean,
): ContextTier {
  return {
    chunk_id: String(c.id ?? ''),
    document_id: (c.document_id as string) ?? '',
    collection_id: ((c.metadata as Record<string, unknown>)?.collection_id as string) ?? '',
    // Colunas preenchidas por trg_chunks_fill_context_tiers: os tiers vêm do banco.
    l0_abstract: (c.l0_abstract as string) ?? '',
    l1_overview: (c.l1_overview as string) ?? '',
    l2_content: incluirConteudo ? ((c.content as string) ?? '') : '',
    token_count: (c.token_count as number) ?? 0,
  };
}

// Phase 2: Load L1 overviews for top-K results (planning phase)
export async function loadL1(chunkIds: string[]): Promise<ContextTier[]> {
  // Sem `content`: o L1 é o resumo, não o chunk inteiro cortado no navegador.
  const rows = await fetchChunksByIds(
    chunkIds,
    'id, document_id, token_count, metadata, l0_abstract, l1_overview',
  );
  return rows.map((c) => toTier(c, false));
}

// Phase 3: Load L2 full content for final context (only what's needed)
export async function loadL2(chunkIds: string[]): Promise<ContextTier[]> {
  const rows = await fetchChunksByIds(
    chunkIds,
    'id, document_id, content, token_count, metadata, l0_abstract, l1_overview',
  );
  return rows.map((c) => toTier(c, true));
}

// Tiered search: L0 filter → L1 plan → L2 detail (saves ~80% tokens)
export async function tieredSearch(
  query: string,
  collectionId?: string,
  options?: { l0Limit?: number; l1Limit?: number; l2Limit?: number }
): Promise<{ l0Results: number; l1Results: number; l2Results: ContextTier[]; tokensSaved: number }> {
  const { l0Limit = 20, l1Limit = 10, l2Limit = 5 } = options || {};

  const l0 = await searchL0(query, collectionId, l0Limit);
  const topIds = l0.slice(0, l1Limit).map(c => c.chunk_id);
  const l1 = topIds.length > 0 ? await loadL1(topIds) : [];
  const finalIds = l1.slice(0, l2Limit).map(c => c.chunk_id);
  const l2 = finalIds.length > 0 ? await loadL2(finalIds) : [];

  const totalTokensWithoutTiers = l0.reduce((sum, c) => sum + (c.token_count || 500), 0);
  const totalTokensWithTiers = l2.reduce((sum, c) => sum + c.token_count, 0) +
    l1.length * 200 + l0.length * 10;
  const tokensSaved = Math.max(0, totalTokensWithoutTiers - totalTokensWithTiers);

  return { l0Results: l0.length, l1Results: l1.length, l2Results: l2, tokensSaved };
}

export async function generateTiers(content: string): Promise<{ l0: string; l1: string }> {
  const sentences = content.split(/[.!?]+/).filter(s => s.trim().length > 10);
  const l0 = sentences[0]?.trim().substring(0, 200) || content.substring(0, 200);
  const l1 = sentences.slice(0, 10).join('. ').substring(0, 2000);
  return { l0, l1 };
}
