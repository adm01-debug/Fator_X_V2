/**
 * Nexus Agents Studio — Super Cérebro Service
 * Enterprise Memory Layer: collections, graph, facts, health.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { soMemoriaAtiva } from '@/lib/memory/tiers';
import { supabase } from '@/integrations/supabase/client';
import { readStoredWorkspaceId } from '@/lib/activeWorkspace';
import { tieredSearch } from './contextTiersService';

/** Hierarchical search via Context Tiers */
export async function queryTiered(
  query: string,
  options?: { collectionId?: string; l0Limit?: number; l1Limit?: number; l2Limit?: number },
) {
  return tieredSearch(query, options?.collectionId, options);
}
export async function getHealthScore() {
  const chunkCount = () =>
    supabaseExternal.from('chunks').select('*', { count: 'exact', head: true });
  const [docsResult, chunksResult, collectionsResult, activeResult, embeddedResult] =
    await Promise.all([
      supabaseExternal.from('documents').select('*', { count: 'exact', head: true }),
      chunkCount(),
      supabaseExternal.from('collections').select('*', { count: 'exact', head: true }),
      chunkCount().eq('is_active', true),
      chunkCount().eq('is_active', true).eq('embedding_status', 'done'),
    ]);

  // Sem isto, falha do banco vira score 0 ("Crítico") como se o Cérebro estivesse vazio.
  const falha =
    docsResult.error ??
    chunksResult.error ??
    collectionsResult.error ??
    activeResult.error ??
    embeddedResult.error;
  if (falha) throw falha;

  const docs = docsResult.count || 0;
  const chunks = chunksResult.count || 0;
  const collections = collectionsResult.count || 0;

  // Saúde = fração dos chunks ativos que já têm embedding (os demais não entram na
  // busca semântica). Sem chunk ativo não há o que medir.
  const active = activeResult.count || 0;
  const score = active > 0 ? Math.floor(((embeddedResult.count || 0) / active) * 100) : null;

  return { score, docs, chunks, collections };
}

export async function queryBrain(query: string, options?: Record<string, unknown>) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error('Not authenticated');

  const stream = options?.stream === true;

  const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/cerebro-query`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({ query, ...options }),
  });

  if (!resp.ok) throw new Error('Brain query failed');
  if (stream) return resp.body;
  return resp.json();
}

export async function getMemories(options?: { type?: string; limit?: number }) {
  let query = supabaseExternal
    .from('agent_memories')
    .select('*')
    .or(soMemoriaAtiva())
    .order('created_at', { ascending: false })
    .limit(options?.limit || 50);

  if (options?.type) query = query.eq('memory_type', options.type);

  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

/** Invoke cerebro-brain edge function */
export async function invokeCerebroBrain(body: Record<string, unknown>) {
  // Workspace escolhido no `WorkspaceSwitcher`; a edge valida a filiação.
  const workspaceId = readStoredWorkspaceId();
  const { data, error } = await supabaseExternal.functions.invoke('cerebro-brain', {
    body,
    ...(workspaceId ? { headers: { 'x-workspace-id': workspaceId } } : {}),
  });
  if (error) throw error;
  return data;
}

/** Invoke cerebro-query edge function */
export async function invokeCerebroQuery(body: Record<string, unknown>) {
  if (body.stream) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) throw new Error('Not authenticated');
    const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/cerebro-query`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify(body),
    });
    if (!resp.ok) throw new Error('Cerebro Query failed');
    return resp.body;
  }
  const { data, error } = await supabaseExternal.functions.invoke('cerebro-query', { body });
  if (error) throw error;
  return data;
}

// ============================================================================
// KNOWLEDGE AREAS — domain breakdown for SuperCerebro KnowledgeAreasTab
// ============================================================================

export interface KnowledgeAreaStats {
  domain: string;
  documents: number;
  chunks: number;
  knowledge_bases: number;
  last_updated_at: string | null;
}

/**
 * Aggregates documents/chunks/KBs by domain (knowledge area) so the
 * SuperCerebro KnowledgeAreasTab shows real numbers instead of static
 * placeholders. Maps the 8 canonical Promo Brindes domains.
 *
 * Throws on any query error so the tab shows an error state instead of zeros.
 * `documents` has no `knowledge_base_id`: the link goes through `collections`.
 *
 * A base belongs to an area when its name is the area's, ignoring case and accents
 * ("Jurídico", "RH"): `knowledge_bases` has no domain column.
 */
export async function getKnowledgeAreaStats(): Promise<Record<string, KnowledgeAreaStats>> {
  const domains = [
    'processos',
    'dados',
    'rh',
    'financeiro',
    'compras',
    'produtos',
    'comercial',
    'juridico',
  ];

  const result: Record<string, KnowledgeAreaStats> = {};

  const { data: bases, error: basesError } = await supabaseExternal
    .from('knowledge_bases')
    .select('id, name, metadata');
  if (basesError) throw basesError;
  const areaPeloNome = (name: string | null) =>
    (name ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();

  for (const domain of domains) {
    // Base da área: marcada em `metadata.domain` (campo "Área" de Nova base) ou com o nome dela.
    const kbIds = (bases ?? [])
      .filter((b) => {
        const marcada = (b.metadata as { domain?: unknown } | null)?.domain;
        return marcada ? marcada === domain : areaPeloNome(b.name) === domain;
      })
      .map((b) => b.id);

    let docCount = 0;
    let chunkCount = 0;
    let lastUpdated: string | null = null;

    if (kbIds.length > 0) {
      const { count: dCount, error: dError } = await supabaseExternal
        .from('documents')
        .select('id, collections!inner(knowledge_base_id)', { count: 'exact', head: true })
        .in('collections.knowledge_base_id', kbIds);
      if (dError) throw dError;
      docCount = dCount ?? 0;

      const { count: cCount, error: cError } = await supabaseExternal
        .from('chunks')
        .select('*', { count: 'exact', head: true })
        .in('knowledge_base_id', kbIds);
      if (cError) throw cError;
      chunkCount = cCount ?? 0;

      const { data: latestDoc, error: latestError } = await supabaseExternal
        .from('documents')
        .select('updated_at, collections!inner(knowledge_base_id)')
        .in('collections.knowledge_base_id', kbIds)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestError) throw latestError;
      lastUpdated = (latestDoc as { updated_at?: string } | null)?.updated_at ?? null;
    }

    result[domain] = {
      domain,
      documents: docCount,
      chunks: chunkCount,
      knowledge_bases: kbIds.length,
      last_updated_at: lastUpdated,
    };
  }

  return result;
}
