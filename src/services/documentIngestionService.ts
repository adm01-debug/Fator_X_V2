/**
 * Document Ingestion Service — Upload de PDF/DOCX para o Super Cérebro.
 * Fluxo: Storage → doc-parse (Edge Function) → chunks + embeddings.
 */
import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';
import { carimboDoInquilino } from '@/lib/inquilino';

export type IngestionStatus =
  | 'pending'
  | 'uploading'
  | 'parsing'
  | 'ocr'
  | 'chunking'
  | 'embedding'
  | 'ready'
  | 'error'
  | 'cancelled';

export type ExtractionMethod = 'text' | 'ocr' | 'hybrid' | 'docx';

export interface DocumentIngestion {
  id: string;
  document_id: string | null;
  collection_id: string | null;
  user_id: string;
  filename: string;
  mime: string;
  size_bytes: number;
  pages: number | null;
  extraction_method: ExtractionMethod | null;
  status: IngestionStatus;
  progress_pct: number;
  storage_path: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const ACCEPTED_MIMES = {
  'application/pdf': ['.pdf'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
} as const;

export async function listIngestions(collectionId?: string): Promise<DocumentIngestion[]> {
  let q = supabaseExternal
    .from('document_ingestions')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (collectionId) q = q.eq('collection_id', collectionId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as DocumentIngestion[];
}

export function subscribeIngestions(userId: string, onChange: (row: DocumentIngestion) => void) {
  const channel = supabaseExternal
    .channel(`ingestions:${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'document_ingestions',
        filter: `user_id=eq.${userId}`,
      },
      (payload) => {
        const row = (payload.new ?? payload.old) as DocumentIngestion | undefined;
        if (row) onChange(row);
      },
    )
    .subscribe();
  return () => {
    supabaseExternal.removeChannel(channel);
  };
}

/**
 * Rasteriza páginas de um PDF em PNG base64 usando pdfjs-dist (browser only).
 * Usado quando o server detecta páginas escaneadas; `only` limita às que ele pediu.
 */
async function rasterizePdfPages(
  file: File,
  only?: number[],
): Promise<Array<{ page: number; png_base64: string }>> {
  const pdfjs = await import('pdfjs-dist');
  // Vite: worker importado como URL
  const workerSrc = (await import('pdfjs-dist/build/pdf.worker.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

  const buf = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: buf }).promise;
  const out: Array<{ page: number; png_base64: string }> = [];
  const pedidas = only ?? Array.from({ length: pdf.numPages }, (_, i) => i + 1);
  // Teto de 30 páginas: segurança.
  for (const p of pedidas.slice(0, 30)) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1.6 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const dataUrl = canvas.toDataURL('image/png');
    out.push({ page: p, png_base64: dataUrl.split(',')[1] });
    canvas.width = 0;
    canvas.height = 0;
  }
  return out;
}

export interface UploadOptions {
  collectionId: string;
  onStage?: (stage: string) => void;
}

/**
 * Envia arquivo ao Storage e dispara o pipeline doc-parse.
 * Se o server detectar PDF escaneado (422 ocr_pages_required), rasteriza
 * páginas no browser e reenvia automaticamente.
 */
/**
 * Computa SHA-256 hex (Idempotency-Key) para o conteúdo do arquivo.
 * Usado para deduplicação: mesmo arquivo no mesmo notebook reutiliza chunks/embeddings.
 */
async function computeFileSha256(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function uploadDocument(file: File, opts: UploadOptions): Promise<DocumentIngestion> {
  const { data: userRes, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userRes.user) throw new Error('Não autenticado');
  const user = userRes.user;

  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`Arquivo excede 20 MB (${(file.size / 1024 / 1024).toFixed(1)} MB).`);
  }
  const mime = file.type || 'application/octet-stream';
  if (!(mime in ACCEPTED_MIMES)) {
    throw new Error('Tipo não suportado. Envie PDF ou DOCX.');
  }

  // 0. Hash SHA-256 do conteúdo — Idempotency-Key para dedup
  opts.onStage?.('hashing');
  const contentHash = await computeFileSha256(file);

  // 1. Cria row de rastreio no workspace do notebook (a RLS recusa linha sem inquilino)
  opts.onStage?.('preparing');
  const { data: notebook, error: erroNotebook } = await supabaseExternal
    .from('collections')
    .select('workspace_id')
    .eq('id', opts.collectionId)
    .maybeSingle();
  if (erroNotebook) throw erroNotebook;
  const carimbo = await carimboDoInquilino(notebook?.workspace_id);
  const { data: ingestion, error: iErr } = await supabaseExternal
    .from('document_ingestions')
    .insert({
      ...carimbo,
      collection_id: opts.collectionId,
      filename: file.name,
      mime,
      size_bytes: file.size,
      status: 'uploading',
      progress_pct: 5,
      content_hash: contentHash,
    })
    .select()
    .single();
  if (iErr || !ingestion) throw iErr ?? new Error('Falha ao criar ingestion');

  // 2. Upload no bucket (path: {user_id}/{ingestion_id}/{filename})
  const storagePath = `${user.id}/${ingestion.id}/${file.name}`;
  opts.onStage?.('uploading');
  // Etapa 118 do `docs/qa/04-PLANO.md` (STOR-01). Era `upsert: true`, e isso era código
  // morto que piorava o diagnóstico. `upsert` só tem efeito quando o objeto já existe, e
  // nesse caso a operação é um UPDATE — para o qual o bucket NÃO tem policy.
  // Medido em produção em 02/12/2026 (`storage.objects`): existem exatamente 3 policies
  // para `knowledge-uploads` — SELECT, INSERT e DELETE. Nenhuma de UPDATE.
  // E colisão não acontece: `storagePath` inclui `ingestion.id`, que é um UUID novo a
  // cada chamada, e `retryIngestion` não reenvia o arquivo (reaproveita `storage_path`).
  // NÃO é o único escritor do bucket: `notebook-podcast-generate/index.ts:298` também
  // faz upload, com `upsert: true`. A diferença é que lá o client é `admin`
  // (service_role), que IGNORA a RLS do storage — então o upsert funciona sem policy de
  // UPDATE, e é necessário, porque o podcast é regravado no mesmo caminho
  // (`podcasts/{workspace_id}/{id}.mp3`) a cada geração. Aqui o client é o do usuário,
  // sob RLS: é por isso que o upsert é inútil neste ponto e necessário no outro.
  // Com `upsert: false`, uma colisão hipotética devolve "objeto já existe", tratável no
  // `if (up.error)` abaixo, em vez de um erro de RLS opaco.
  const up = await supabase.storage.from('knowledge-uploads').upload(storagePath, file, {
    contentType: mime,
    upsert: false,
  });
  if (up.error) {
    // Marcar a ingestão como 'error' é best-effort aqui: o erro que interessa ao
    // usuário é o do upload, e lançar o erro desta gravação o esconderia. Mas
    // falhar sem registro deixava a ingestão parada em 'uploading' para sempre.
    const { error: erroMarcarFalha } = await supabaseExternal
      .from('document_ingestions')
      .update({ status: 'error', error_message: `Upload: ${up.error.message}` })
      .eq('id', ingestion.id);
    if (erroMarcarFalha) {
      logger.error('ingestao.marcarErroUpload.falhou', {
        ingestion_id: ingestion.id,
        error: erroMarcarFalha.message,
      });
    }
    throw up.error;
  }
  // Transição de estado da ingestão. Perder esta gravação em silêncio é o
  // defeito que aparece como "o documento ficou processando para sempre".
  const { error: erroEstadoParsing } = await supabaseExternal
    .from('document_ingestions')
    .update({ storage_path: storagePath, status: 'parsing', progress_pct: 10 })
    .eq('id', ingestion.id);
  if (erroEstadoParsing) throw erroEstadoParsing;

  // 3. Dispara doc-parse (com Idempotency-Key para dedup por conteúdo)
  opts.onStage?.('parsing');
  const callParse = (extra: Record<string, unknown> = {}) =>
    supabaseExternal.functions.invoke('doc-parse', {
      headers: { 'Idempotency-Key': contentHash },
      body: {
        ingestion_id: ingestion.id,
        collection_id: opts.collectionId,
        filename: file.name,
        mime,
        storage_path: storagePath,
        content_hash: contentHash,
        ...extra,
      },
    });

  let res = await callParse({ can_rasterize: true });

  // 4. Retry com OCR se o PDF tem páginas escaneadas
  if (res.error) {
    const ctx = (res.error as { context?: Response }).context;
    let errBody: {
      error?: string;
      message?: string;
      scanned_pages?: number[];
      partial?: boolean;
    } | null = null;
    try {
      if (ctx && typeof ctx.text === 'function') {
        const raw = await ctx.text();
        errBody = raw ? JSON.parse(raw) : null;
      }
    } catch {
      /* ignore parse */
    }

    if (errBody?.error === 'ocr_pages_required' && mime === 'application/pdf') {
      opts.onStage?.('rasterizing');
      let ocrPages: Array<{ page: number; png_base64: string }> = [];
      try {
        ocrPages = await rasterizePdfPages(file, errBody.scanned_pages);
      } catch (e) {
        // PDF misto ainda tem texto nativo: não perde o upload porque o OCR falhou.
        if (!errBody.partial) throw e;
        logger.warn('ingestao.rasterizar.falhou', {
          ingestion_id: ingestion.id,
          error: e instanceof Error ? e.message : String(e),
        });
      }
      opts.onStage?.('ocr');
      res = await callParse(ocrPages.length ? { ocr_pages: ocrPages } : {});
    }
  }

  if (res.error) {
    const msg = res.error instanceof Error ? res.error.message : String(res.error);
    logger.error('doc-parse falhou', { ingestion_id: ingestion.id, err: msg });
    throw new Error(msg);
  }

  // 5. Fetch estado final
  const { data: final, error: erroEstadoFinal } = await supabaseExternal
    .from('document_ingestions')
    .select('*')
    .eq('id', ingestion.id)
    .maybeSingle();
  if (erroEstadoFinal) {
    // Fallback deliberado: o arquivo já subiu e o doc-parse já rodou, então
    // falhar aqui não pode transformar um upload bem-sucedido em erro na tela.
    // O que faltava era o registro.
    logger.error('ingestao.lerEstadoFinal.falhou', {
      ingestion_id: ingestion.id,
      error: erroEstadoFinal.message,
    });
  }
  const finalRow = (final ?? ingestion) as DocumentIngestion;
  // Etapa 118 (STOR-01). O comentário anterior aqui dizia que "reupload/upsert pode ter
  // substituído o binário no mesmo storage_path" — descrevia um comportamento que as
  // policies do bucket tornam impossível (não há policy de UPDATE) e que nenhum caminho
  // do código exercita. Era documentação afirmando o contrário do que o sistema faz.
  // O motivo real de invalidar o cache é outro e continua valendo: o `document_id` só
  // passa a existir depois do parse, então qualquer signed URL guardada antes disso foi
  // gerada para um estado anterior da ingestão.
  if (finalRow.document_id) {
    const { invalidateSignedUrlForDocument } = await import('@/lib/signedUrlCache');
    await invalidateSignedUrlForDocument(finalRow.document_id);
  }
  return finalRow;
}

export async function retryIngestion(id: string): Promise<void> {
  const { data: ing, error } = await supabaseExternal
    .from('document_ingestions')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error || !ing) throw error ?? new Error('Ingestion não encontrada');
  if (!ing.storage_path) throw new Error('Storage path ausente — reenvie o arquivo.');
  const { error: erroReiniciarEstado } = await supabaseExternal
    .from('document_ingestions')
    .update({ status: 'parsing', progress_pct: 10, error_message: null })
    .eq('id', id);
  if (erroReiniciarEstado) throw erroReiniciarEstado;
  const { error: fErr } = await supabaseExternal.functions.invoke('doc-parse', {
    body: {
      ingestion_id: ing.id,
      collection_id: ing.collection_id,
      filename: ing.filename,
      mime: ing.mime,
      storage_path: ing.storage_path,
    },
  });
  if (fErr) throw fErr;
  if (ing.document_id) {
    const { invalidateSignedUrlForDocument } = await import('@/lib/signedUrlCache');
    await invalidateSignedUrlForDocument(ing.document_id);
  }
}

export async function deleteIngestion(ing: DocumentIngestion): Promise<void> {
  if (ing.storage_path) {
    // Best-effort: o objeto pode já não existir no bucket, e isso não pode
    // impedir o usuário de remover o registro. Mas o handler vazio escondia
    // qualquer outra causa.
    const { error: erroStorage } = await supabase.storage
      .from('knowledge-uploads')
      .remove([ing.storage_path]);
    if (erroStorage) {
      logger.error('ingestao.removerArquivo.falhou', {
        ingestion_id: ing.id,
        storage_path: ing.storage_path,
        error: erroStorage.message,
      });
    }
  }
  if (ing.document_id) {
    // Estes dois NÃO são best-effort: falhar em silêncio deixava chunks órfãos
    // visíveis na busca e um documento fantasma, enquanto o registro da
    // ingestão era apagado — ou seja, sem nenhuma forma de tentar de novo.
    // Lançando antes de apagar `document_ingestions`, o registro sobrevive e o
    // usuário pode repetir a exclusão.
    const { error: erroChunks } = await supabaseExternal
      .from('chunks')
      .delete()
      .eq('document_id', ing.document_id);
    if (erroChunks) throw erroChunks;

    const { error: erroDocumento } = await supabaseExternal
      .from('documents')
      .delete()
      .eq('id', ing.document_id);
    if (erroDocumento) throw erroDocumento;
  }
  const { error } = await supabaseExternal.from('document_ingestions').delete().eq('id', ing.id);
  if (error) throw error;
}

export function statusLabel(s: IngestionStatus): string {
  const map: Record<IngestionStatus, string> = {
    pending: 'Pendente',
    uploading: 'Enviando…',
    parsing: 'Extraindo texto…',
    ocr: 'OCR em andamento…',
    chunking: 'Segmentando…',
    embedding: 'Gerando embeddings…',
    ready: 'Pronto',
    error: 'Erro',
    cancelled: 'Cancelado',
  };
  return map[s];
}

export function methodLabel(m: ExtractionMethod | null): string {
  if (!m) return '—';
  const map: Record<ExtractionMethod, string> = {
    text: 'Texto nativo',
    ocr: 'OCR',
    hybrid: 'Híbrido',
    docx: 'DOCX',
  };
  return map[m];
}

// ═══════════════════════════════════════════════════════════════
// Cancelamento + histórico granular de ingestão
// ═══════════════════════════════════════════════════════════════

export interface IngestionEvent {
  id: string;
  ingestion_id: string;
  user_id: string;
  status: IngestionStatus;
  progress_pct: number;
  message: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

/** Solicita cancelamento cooperativo — a Edge Function encerra na próxima checagem. */
export async function cancelIngestion(id: string): Promise<void> {
  const { data: ing, error: fErr } = await supabaseExternal
    .from('document_ingestions')
    .select('status')
    .eq('id', id)
    .maybeSingle();
  if (fErr) throw fErr;
  if (!ing) throw new Error('Ingestion não encontrada');
  if (ing.status === 'ready' || ing.status === 'cancelled' || ing.status === 'error') {
    throw new Error('Ingestion já finalizada — nada a cancelar.');
  }
  const { error } = await supabaseExternal
    .from('document_ingestions')
    .update({
      cancel_requested: true,
      status: 'cancelled',
      error_message: 'Cancelado pelo usuário',
    })
    .eq('id', id);
  if (error) throw error;
}

export async function listIngestionEvents(ingestionId: string): Promise<IngestionEvent[]> {
  const { data, error } = await supabaseExternal
    .from('document_ingestion_events')
    .select('*')
    .eq('ingestion_id', ingestionId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as IngestionEvent[];
}

export function subscribeIngestionEvents(
  ingestionId: string,
  onEvent: (ev: IngestionEvent) => void,
) {
  const channel = supabaseExternal
    .channel(`ingestion-events:${ingestionId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'document_ingestion_events',
        filter: `ingestion_id=eq.${ingestionId}`,
      },
      (payload) => {
        const row = payload.new as IngestionEvent | undefined;
        if (row) onEvent(row);
      },
    )
    .subscribe();
  return () => {
    supabaseExternal.removeChannel(channel);
  };
}
