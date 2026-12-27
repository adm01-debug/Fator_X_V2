import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { fetchWithTimeout } from '../_shared/retry.ts';

/** Trecho candidato a entrar no prompt, no formato que o `rag-rerank` e as citações usam. */
export interface Trecho {
  id: string;
  content: string;
  document_id: string | null;
  document_title?: string;
  metadata?: Record<string, unknown> | null;
}

interface LinhaDeChunk extends Trecho {
  is_active: boolean | null;
}

const MAX_TRECHOS = 30;
const MAX_DOCUMENTOS = 200;
/** Tamanho de cada citação no prompt (ver `index.ts`). */
const TAMANHO_DA_CITACAO = 800;
const COLUNAS = 'id, content, document_id, metadata, is_active';

/**
 * Vetor da pergunta pela mesma edge que gera o dos trechos. Nulo sem provedor: o vetor
 * `degraded` é um hash, e a distância dele até os trechos não quer dizer nada.
 */
export async function vetorDaPergunta(
  supabaseUrl: string,
  headers: Record<string, string>,
  query: string,
): Promise<number[] | null> {
  try {
    const resp = await fetchWithTimeout(`${supabaseUrl}/functions/v1/rag-embed-v2`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ texts: [query.slice(0, 8000)], task: 'retrieval.query' }),
    });
    if (!resp.ok) return null;
    const dados = (await resp.json()) as { embeddings?: number[][]; degraded?: boolean };
    return dados.degraded ? null : (dados.embeddings?.[0] ?? null);
  } catch (e) {
    console.warn('recuperacao: sem vetor da pergunta:', e instanceof Error ? e.message : e);
    return null;
  }
}

/** Termos da pergunta ligados por OU, no formato de `to_tsquery`; nulo quando não sobra palavra. */
export function termosDaBusca(pergunta: string): string | null {
  const termos = pergunta.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return [...new Set(termos)].slice(0, 12).join(' | ') || null;
}

/** As notas do notebook não viram chunk: a própria nota escolhida como fonte é o material. */
async function trechosDasNotas(supabase: SupabaseClient, ids: string[]): Promise<Trecho[]> {
  const { data, error } = await supabase
    .from('notebook_notes')
    .select('id, title, body_md')
    .in('id', ids);
  if (error) throw error;
  return ((data ?? []) as Array<{ id: string; title: string | null; body_md: string | null }>)
    .flatMap((nota) =>
      ((nota.body_md ?? '').match(new RegExp(`[\\s\\S]{1,${TAMANHO_DA_CITACAO}}`, 'g')) ?? []).map(
        (content) => ({
          id: nota.id,
          content,
          document_id: null,
          document_title: nota.title ?? 'Nota sem título',
        }),
      ),
    )
    .slice(0, MAX_TRECHOS);
}

/**
 * Busca os trechos que respondem à pergunta: similaridade (`match_chunks`) primeiro e busca
 * textual completando. O notebook é uma `collections.id`, e o caminho até ele é
 * `chunks.document_id → documents.collection_id`; `chunks.knowledge_base_id` não é preenchido.
 *
 * Tudo com o client do usuário: a RLS decide o que ele enxerga.
 */
export async function recuperarTrechos(
  supabase: SupabaseClient,
  p: {
    pergunta: string;
    notebookId?: string | null;
    /** Coleções onde buscar; com `notebookId`, vale o notebook. */
    collectionIds?: string[];
    /** Similaridade mínima, de 0 a 1. */
    limiar?: number;
    knowledgeBaseId?: string | null;
    sourceIds?: string[];
    /** Vetor da pergunta; nulo quando não há provedor de embedding de verdade. */
    embedding: number[] | null;
  },
): Promise<Trecho[]> {
  const notas = p.sourceIds?.length ? await trechosDasNotas(supabase, p.sourceIds) : [];

  let documentos: Set<string> | null = null;
  if (p.notebookId || p.collectionIds?.length || p.sourceIds?.length) {
    let consulta = supabase.from('documents').select('id');
    if (p.notebookId) consulta = consulta.eq('collection_id', p.notebookId);
    else if (p.collectionIds?.length) consulta = consulta.in('collection_id', p.collectionIds);
    if (p.sourceIds?.length) consulta = consulta.in('id', p.sourceIds);
    const { data, error } = await consulta
      .order('created_at', { ascending: false })
      .limit(MAX_DOCUMENTOS);
    if (error) throw error;
    documentos = new Set(((data ?? []) as Array<{ id: string }>).map((d) => d.id));
    if (!documentos.size) return notas;
  }

  const achados = new Map<string, LinhaDeChunk>();
  const juntar = (linhas: LinhaDeChunk[]) => {
    // Rechunk guarda a versão antiga como inativa para citação velha; ela não responde pergunta.
    for (const l of linhas) if (l.is_active !== false && !achados.has(l.id)) achados.set(l.id, l);
  };

  const comTitulos = async (): Promise<Trecho[]> => {
    const escolhidos = [...achados.values()].slice(0, MAX_TRECHOS);
    const idsDosDocumentos = [...new Set(escolhidos.flatMap((c) => c.document_id ?? []))];
    const titulos = new Map<string, string>();
    if (idsDosDocumentos.length) {
      const { data } = await supabase
        .from('documents')
        .select('id, title')
        .in('id', idsDosDocumentos);
      for (const d of (data ?? []) as Array<{ id: string; title: string | null }>)
        if (d.title) titulos.set(d.id, d.title);
    }
    return [
      ...notas,
      ...escolhidos.map(({ is_active: _ativo, ...c }) => ({
        ...c,
        document_title: c.document_id ? titulos.get(c.document_id) : undefined,
      })),
    ].slice(0, MAX_TRECHOS);
  };

  if (p.embedding) {
    const { data, error } = await supabase.rpc('match_chunks', {
      query_embedding: `[${p.embedding.join(',')}]`,
      match_count: documentos ? 200 : MAX_TRECHOS,
      match_threshold: p.limiar ?? 0,
      filter_kb_id: p.knowledgeBaseId ?? null,
    });
    if (error) throw error;
    const ids = ((data ?? []) as Array<{ id: string; document_id: string }>)
      .filter((c) => !documentos || documentos.has(c.document_id))
      .slice(0, MAX_TRECHOS)
      .map((c) => c.id);
    if (ids.length) {
      const linhas = await supabase.from('chunks').select(COLUNAS).in('id', ids);
      if (linhas.error) throw linhas.error;
      const porId = new Map(((linhas.data ?? []) as LinhaDeChunk[]).map((l) => [l.id, l]));
      juntar(ids.flatMap((id) => porId.get(id) ?? []));
    }
  }

  const base = () => {
    const q = supabase.from('chunks').select(COLUNAS);
    return documentos ? q.in('document_id', [...documentos]) : q;
  };
  // Busca por palavra não mede similaridade: com mínimo pedido, só entra quando não houve vetor.
  if (p.limiar !== undefined && p.embedding) return comTitulos();
  const termos = termosDaBusca(p.pergunta);
  if (achados.size < MAX_TRECHOS && termos) {
    const { data, error } = await base()
      .textSearch('bm25_tsvector', termos, { config: 'portuguese' })
      .limit(MAX_TRECHOS);
    if (error) throw error;
    juntar((data ?? []) as LinhaDeChunk[]);
  }
  // "Resuma este notebook" não casa com palavra nenhuma: dentro de um recorte escolhido pelo
  // usuário, o começo do material serve. No modo global seriam trechos quaisquer.
  if (!achados.size && !notas.length && documentos) {
    const { data, error } = await base()
      .order('chunk_index', { ascending: true })
      .limit(MAX_TRECHOS);
    if (error) throw error;
    juntar((data ?? []) as LinhaDeChunk[]);
  }

  return comTitulos();
}
