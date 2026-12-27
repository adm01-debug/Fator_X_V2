import { workspaceSecret } from '../_shared/workspaceSecrets.ts';
import 'https://deno.land/x/xhr@0.1.0/mod.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  parseBody,
} from '../_shared/mod.ts';
import { RagIngestContracts } from '../_shared/contracts.ts';
import { CANONICAL_DIM } from '../rag-embed-v2/embedder.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

function chunkText(text: string, chunkSize = 1000, overlap = 200): string[] {
  if (overlap >= chunkSize) overlap = Math.floor(chunkSize * 0.2);
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    chunks.push(text.substring(start, end));
    start = end - overlap;
    if (start >= text.length - overlap) break;
  }
  return chunks;
}

serve(handlerComTelemetria('rag-ingest', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  const isStream = req.headers.get('accept') === 'text/event-stream';

  try {
    const authHeader = req.headers.get('Authorization')!;
    const supabaseUrl = requireEnv('SUPABASE_URL');
    const supabaseKey = requireEnv('SUPABASE_ANON_KEY');
    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error('Unauthorized');
    const rateCheck = checkRateLimit(getRateLimitIdentifier(req, user.id), RATE_LIMITS.heavy);
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

    // Antes: 400 com { error: 'Payload inválido', details: fieldErrors }. Agora é o
    // 422 canônico { error, code, message, fields[] } do helper compartilhado.
    const { data: parsed, error: validationError } = await parseBody(req, RagIngestContracts, {
      defaultVersion: 'v1',
    });
    if (validationError) return validationError;
    const { document_id, content, chunk_size = 1000, chunk_overlap = 200 } = parsed!;

    // Os trechos nascem no workspace do documento, com autor: a policy de INSERT de `chunks` exige
    // os dois, e sem eles a gravação era recusada. A RLS decide se o usuário enxerga o documento.
    const { data: doc, error: docError } = await supabase
      .from('documents')
      .select('id, workspace_id')
      .eq('id', document_id)
      .maybeSingle();
    if (docError) throw docError;
    if (!doc) return jsonResponse(req, { error: 'Documento não encontrado' }, 404);
    let workspaceId = doc.workspace_id as string | null;
    if (!workspaceId) {
      const { data: memberData } = await supabase
        .from('workspace_members')
        .select('workspace_id')
        .eq('user_id', user.id)
        .order('id', { ascending: true })
        .limit(1)
        .maybeSingle();
      workspaceId = memberData?.workspace_id ?? null;
    }
    const dono = { workspace_id: workspaceId, user_id: user.id };

    if (isStream) {
      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      const encoder = new TextEncoder();

      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
      const send = async (type: string, data: any) => {
        await writer.write(encoder.encode(`data: ${JSON.stringify({ type, data })}\n\n`));
      };

      (async () => {
        try {
          await send('status', { message: 'Iniciando ingestão neural...', stage: 'start' });
          await supabase.from('documents').update({ status: 'processing' }).eq('id', document_id);

          const chunks = chunkText(content, chunk_size, chunk_overlap);
          await send('status', {
            message: `Texto segmentado em ${chunks.length} chunks`,
            stage: 'chunking',
            count: chunks.length,
          });

          // INT-001: valor só pela função do servidor (`key_value` não existe mais).
          const openaiKey = await workspaceSecret(supabase, workspaceId, 'openai_api_key');

          const chunkRows = chunks.map((c, i) => ({
            ...dono,
            document_id,
            content: c,
            chunk_index: i,
            embedding_status: 'pending',
            token_count: Math.ceil(c.length / 4),
          }));

          const { data: insertedChunks, error: chunksError } = await supabase
            .from('chunks')
            .insert(chunkRows)
            .select('id');
          if (chunksError || !insertedChunks?.length) {
            console.error('rag-ingest: chunks não gravados', chunksError?.message);
            throw new Error('Não foi possível gravar os trechos do documento');
          }
          await send('status', { message: 'Chunks salvos no banco de dados', stage: 'db_insert' });

          let failedChunks = 0;
          if (insertedChunks && insertedChunks.length > 0) {
            const embedModel = 'text-embedding-3-small';
            const embedUrl = openaiKey ? 'https://api.openai.com/v1/embeddings' : null;

            // Sem chave OpenAI no workspace, usa o embedder canonico do projeto
            // (rag-embed-v2). Antes o bloco inteiro era pulado e o documento
            // ainda era marcado como 'indexed' sem nenhum vetor: chunks pendentes
            // para sempre e busca RAG sem resultado.
            const embedOne = async (
              text: string,
            ): Promise<{ embedding: number[] | null; model: string }> => {
              if (embedUrl) {
                const { withRetry, fetchWithTimeout } = await import('../_shared/retry.ts');
                const resp = await withRetry(
                  () =>
                    fetchWithTimeout(embedUrl, {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${openaiKey}`,
                      },
                      body: JSON.stringify({ model: embedModel, input: text }),
                      timeoutMs: 20_000,
                    }),
                  { attempts: 3, baseMs: 500, capMs: 5_000 },
                );
                const res = await resp.json();
                return { embedding: res.data?.[0]?.embedding ?? null, model: embedModel };
              }
              const projectRef = new URL(Deno.env.get('SUPABASE_URL') ?? '').hostname.split('.')[0];
              const res = await fetch(
                `https://${projectRef}.supabase.co/functions/v1/rag-embed-v2`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: req.headers.get('Authorization') ?? '',
                  },
                  body: JSON.stringify({ texts: [text], dimension: CANONICAL_DIM }),
                  signal: AbortSignal.timeout(20_000),
                },
              );
              if (!res.ok) throw new Error(`embedder ${res.status}`);
              const data = await res.json();
              // Vetor de hash e deterministico mas semanticamente vazio: persistir
              // seria pior que falhar, pois a busca devolveria resultados errados.
              if (data?.degraded === true) throw new Error('embedder em modo degradado (hash)');
              return {
                embedding: data.embeddings?.[0] ?? null,
                model: String(data.model ?? 'unknown'),
              };
            };

            for (let i = 0; i < insertedChunks.length; i++) {
              let embedding: number[] | null = null;
              let usedModel = embedModel;
              try {
                const r = await embedOne(chunks[i]);
                embedding = r.embedding;
                usedModel = r.model;
              } catch {
                embedding = null;
              }
              if (embedding) {
                // Grava o vetor junto com a provenance do modelo: sem o vetor,
                // `match_documents` nunca teria dados para buscar.
                await supabase
                  .from('chunks')
                  .update({
                    embedding_status: 'done',
                    embedding: embedding,
                    embedding_model: usedModel,
                    embedded_at: new Date().toISOString(),
                  })
                  .eq('id', insertedChunks[i].id);
              } else {
                failedChunks++;
                await supabase
                  .from('chunks')
                  .update({ embedding_status: 'failed' })
                  .eq('id', insertedChunks[i].id);
              }
              await send('progress', {
                current: i + 1,
                total: chunks.length,
                percentage: Math.round(((i + 1) / chunks.length) * 100),
              });
            }
          }

          // 'indexed' so quando todos os chunks tem vetor. Antes o documento era
          // marcado como indexado mesmo sem nenhum embedding gravado.
          const allEmbedded = !!insertedChunks && insertedChunks.length > 0 && failedChunks === 0;
          await supabase
            .from('documents')
            .update({ status: allEmbedded ? 'indexed' : 'failed', size_bytes: content.length })
            .eq('id', document_id);
          await send('status', {
            message: allEmbedded
              ? 'Indexacao concluida com sucesso!'
              : 'Chunks salvos, mas parte ficou sem embedding; o backfill reprocessa.',
            stage: 'complete',
            embedded: allEmbedded,
          });
          await writer.close();
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
        } catch (err: any) {
          console.error('rag-ingest stream error:', err);
          await supabase.from('documents').update({ status: 'failed' }).eq('id', document_id);
          // O 200 já saiu: além do evento, o stream termina em erro, para quem só lê até o fim não
          // confundir ingestão que falhou com ingestão concluída.
          await send('error', err.message).catch(() => {});
          await writer.abort(err).catch(() => {});
        }
      })();

      return new Response(readable, {
        headers: {
          ...getCorsHeaders(req),
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
      });
    }

    // Sync fallback
    const chunks = chunkText(content, chunk_size, chunk_overlap);
    const { error: chunksError } = await supabase
      .from('chunks')
      .insert(chunks.map((c, i) => ({ ...dono, document_id, content: c, chunk_index: i })));
    if (chunksError) throw chunksError;
    // Sem vetor ainda: quem gera é o `rag-embed-backfill`. 'indexed' aqui prometeria uma busca que
    // não encontraria nada.
    await supabase.from('documents').update({ status: 'processing' }).eq('id', document_id);
    return jsonResponse(req, { status: 'ok', chunks: chunks.length, embedded: false });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  } catch (error: any) {
    console.error('rag-ingest error:', error);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
    });
  }
}));
