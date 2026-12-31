// Edge Function: rag-embed-backfill
// Popula embeddings vector(1536) em public.agent_memories_v2 e public.chunks para
// linhas com embedding IS NULL. Executada via cron a cada 15 min (job
// `rag-embed-backfill`, migration 20261204020000) e pós doc-parse, escopada por
// document_id ou por workspace_id. Idempotente. Limite: 200 linhas/execução.
// Retry: chunks em 'pending' OU 'failed' com embed_attempts < 5 são reprocessados;
// cada falha incrementa embed_attempts e grava o erro — sem reinício automático de
// contagem (dead-letter em embed_attempts >= 5, evita loop infinito sem provedor).
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.49.4';
import {
  getCorsHeaders,
  handleCorsPreflight,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  parseBody,
} from '../_shared/mod.ts';
import { authenticateRequest } from '../_shared/auth.ts';
import { RagEmbedBackfillContracts } from '../_shared/contracts.ts';
import { identifyCaller } from '../_shared/callerIdentity.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

const BATCH_SIZE = 20;
const MAX_ROWS = 200;
const EMBED_DIM = 1536;

interface MemoryRow {
  id: string;
  content: string;
}

interface EmbedBatchResult {
  vectors: number[][];
  model: string;
}

// Registra falha de embedding num chunk, incrementando embed_attempts e
// gravando o motivo. Repete o padrão de agent_memories_v2: falhas consecutivas
// elevam o contador até o limite (5) — quando o provedor volta a funcionar, o
// rag-embed-backfill reprocessa chunk 'failed' com embed_attempts < 5.
async function embedBatch(
  texts: string[],
  authHeader: string,
  projectRef: string,
  // Etapa 098 (SEC-10): esta function chama o embedder com a chave de SERVICO, ou
  // seja pelo caminho interno. O embedder nao escolhe mais inquilino sozinho — quem
  // chama precisa dizer de quem e o trabalho, senao a chave usada e a do ambiente.
  workspaceId: string | null,
): Promise<EmbedBatchResult> {
  const url = `https://${projectRef}.supabase.co/functions/v1/rag-embed-v2`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
    },
    // O campo é `dimension` (singular). Antes enviávamos `dimensions`, que o
    // schema Zod do embedder simplesmente ignorava: caía no default de 1024 e
    // toda linha era rejeitada por dimensão inválida, indo para o dead-letter.
    body: JSON.stringify({
      texts,
      dimension: EMBED_DIM,
      ...(workspaceId ? { workspace_id: workspaceId } : {}),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`embed batch failed: ${res.status}`);
  const data = await res.json();

  // Vetor de hash é determinístico mas semanticamente vazio. Persistir isso é
  // pior que deixar NULL: a busca passaria a devolver resultados errados com
  // aparência de confiança, e não haveria como distinguir depois. Falhar aqui
  // deixa a linha pendente para quando houver provedor real configurado.
  if (data?.degraded === true) {
    throw new Error('embedder em modo degradado (hash); nenhum provedor real disponível');
  }

  const vectors: number[][] = data.embeddings ?? data.data ?? [];
  if (!Array.isArray(vectors) || vectors.length !== texts.length) {
    throw new Error('embedder returned mismatched vector count');
  }
  return { vectors, model: String(data.model ?? data.provider_used ?? 'unknown') };
}

// Registra falha de embedding num chunk, incrementando embed_attempts e
// gravando o motivo. Falhas consecutivas elevam o contador até o limite (5):
// quando o provedor volta, o chunk 'failed' com embed_attempts < 5 volta ao retry.
async function markChunkFailure(admin: SupabaseClient, id: string, errMsg: string) {
  const truncated = errMsg.slice(0, 500);
  const { data: current } = await admin
    .from('chunks')
    .select('embed_attempts')
    .eq('id', id)
    .maybeSingle();
  const attempts = ((current?.embed_attempts as number | undefined) ?? 0) + 1;
  await admin
    .from('chunks')
    .update({
      embedding_status: 'failed',
      embed_attempts: attempts,
      embed_last_error: truncated,
      embed_last_attempt_at: new Date().toISOString(),
    })
    .eq('id', id);
}

/**
 * Reprocessamento sob demanda de um workspace (card de cobertura de embeddings).
 * Lê as pendências pelas RPCs `rag_embed_pending_*`, que checam o vínculo do
 * usuário com o workspace — por isso as consultas aqui passam pela sessão do
 * chamador, não pela service_role. A gravação do vetor continua pela service_role
 * porque RLS de `agent_memories_v2`/`chunks` é de leitura para membros.
 */
async function runWorkspaceScoped(ctx: {
  workspaceId: string;
  req: Request;
  admin: SupabaseClient;
  userClient: SupabaseClient;
  authHeader: string;
  projectRef: string;
}) {
  // Cabeçalho do chamador: a RPC roda como ele, então `auth.uid()` e o vínculo
  // com o workspace são os dele.
  const userAdmin = ctx.userClient;
  const cors = getCorsHeaders(ctx.req);
  const memRes = await userAdmin.rpc('rag_embed_pending_memories', {
    _workspace_id: ctx.workspaceId,
  });
  const chunkRes = await userAdmin.rpc('rag_embed_pending_chunks', {
    _workspace_id: ctx.workspaceId,
  });
  if (memRes.error || chunkRes.error) {
    const msg = memRes.error?.message ?? chunkRes.error?.message ?? 'unknown';
    const unauthorized = /permission denied|violates row-level security/i.test(msg);
    return new Response(JSON.stringify({ ok: false, error: msg }), {
      status: unauthorized ? 403 : 500,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const memories = ((memRes.data ?? []) as MemoryRow[])
    .filter((r: MemoryRow) => r.content && r.content.length >= 10)
    .slice(0, MAX_ROWS);
  const chunks = ((chunkRes.data ?? []) as MemoryRow[])
    .filter((r: MemoryRow) => r.content && r.content.length >= 10)
    .slice(0, MAX_ROWS);

  let embedded = 0;
  let failed = 0;

  const markMemoryFailure = async (id: string, errMsg: string) => {
    await ctx.admin
      .from('agent_memories_v2')
      .update({
        embed_last_error: errMsg.slice(0, 500),
        embed_last_attempt_at: new Date().toISOString(),
      })
      .eq('id', id);
    // `increment_embed_attempt` não existe no schema: o contador sobe via update
    // direto (a RLS bloqueia o membro de escrever, então é a service_role).
    const { data: cur } = await ctx.admin
      .from('agent_memories_v2')
      .select('embed_attempts')
      .eq('id', id)
      .maybeSingle();
    await ctx.admin
      .from('agent_memories_v2')
      .update({ embed_attempts: ((cur?.embed_attempts as number | undefined) ?? 0) + 1 })
      .eq('id', id);
  };

  for (let i = 0; i < memories.length; i += BATCH_SIZE) {
    const batch = memories.slice(i, i + BATCH_SIZE);
    try {
      const { vectors, model } = await embedBatch(
        batch.map((r) => r.content.slice(0, 8000)),
        ctx.authHeader,
        ctx.projectRef,
        ctx.workspaceId,
      );
      for (let j = 0; j < batch.length; j++) {
        if (vectors[j].length !== EMBED_DIM) {
          failed++;
          await markMemoryFailure(batch[j].id, `invalid dim ${vectors[j].length}`);
          continue;
        }
        const { error: upErr } = await ctx.admin
          .from('agent_memories_v2')
          .update({
            embedding: vectors[j] as unknown as string,
            embedding_model: model,
            embed_last_error: null,
          })
          .eq('id', batch[j].id);
        if (upErr) {
          failed++;
          await markMemoryFailure(batch[j].id, upErr.message);
        } else embedded++;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      failed += batch.length;
      console.error('[rag-embed-backfill] workspace memory batch error:', msg);
      for (const r of batch) await markMemoryFailure(r.id, msg);
    }
  }

  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    try {
      const { vectors, model } = await embedBatch(
        batch.map((r) => r.content.slice(0, 8000)),
        ctx.authHeader,
        ctx.projectRef,
        ctx.workspaceId,
      );
      for (let j = 0; j < batch.length; j++) {
        if (vectors[j].length !== EMBED_DIM) {
          failed++;
          await markChunkFailure(ctx.admin, batch[j].id, `invalid dim ${vectors[j].length}`);
          continue;
        }
        const { error: upErr } = await ctx.admin
          .from('chunks')
          .update({
            embedding: vectors[j] as unknown as string,
            embedding_model: model,
            embedded_at: new Date().toISOString(),
            embedding_status: 'done',
            embed_last_error: null,
          })
          .eq('id', batch[j].id);
        if (upErr) {
          failed++;
          await markChunkFailure(ctx.admin, batch[j].id, upErr.message);
        } else embedded++;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      failed += batch.length;
      console.error('[rag-embed-backfill] workspace chunk batch error:', msg);
      for (const r of batch) await markChunkFailure(ctx.admin, r.id, msg);
    }
  }

  return new Response(
    JSON.stringify({
      ok: true,
      workspace_id: ctx.workspaceId,
      processed: embedded,
      failed,
      pending_memories: memories.length,
      pending_chunks: chunks.length,
    }),
    { status: 200, headers: { ...cors, 'Content-Type': 'application/json' } },
  );
}

Deno.serve(
  handlerComTelemetria('rag-embed-backfill', async (req) => {
    const cors = getCorsHeaders(req);
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    const identifier = getRateLimitIdentifier(req);
    const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
    if (!rate.allowed) return createRateLimitResponse(rate, cors);

    const startedAt = Date.now();
    const supabaseUrl = requireEnv('SUPABASE_URL');
    const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
    const projectRef = new URL(supabaseUrl).hostname.split('.')[0];
    const admin = createClient(supabaseUrl, serviceKey);

    // Esta edge grava com service_role em agent_memories_v2 e chunks de TODOS os
    // workspaces e estava publicada com verify_jwt:false, ou seja, qualquer um na
    // internet disparava o backfill. Agora: service role (chamada interna) roda
    // global; o job agendado entra por `x-cron-secret` (identifyCaller, mesmo
    // portao de slack-rag-sync/queue-worker); usuario autenticado so pode escopar
    // por um document_id do proprio workspace ou pelo workspace_id dele (membro
    // verificado nas RPCs rag_embed_pending_*). Sem credencial valida, 401.
    const authHeaderRaw = req.headers.get('Authorization') ?? '';
    const bearer = authHeaderRaw.replace(/^Bearer\s+/i, '');
    let isInternal = bearer.length > 0 && bearer === serviceKey;
    let callerWorkspaceId: string | null = null;
    if (!isInternal) {
      const caller = await identifyCaller(req, admin, { jobName: 'rag-embed-backfill' });
      if (caller.kind === 'denied') return caller.error;
      // O job agendado não tem usuário nem workspace: varre tudo, como a service role.
      // Sem isto o corpo `{}` dele caía no 400 de chamada de usuário.
      if (caller.kind === 'cron') isInternal = true;
      if (caller.kind === 'user') {
        const auth = await authenticateRequest(req, { requireWorkspace: true });
        if (auth.error) return auth.error;
        callerWorkspaceId = auth.workspaceId;
      }
    }

    try {
      // Body opcional: doc-rechunk invoca com { document_id } para escopar o
      // embedding aos chunks daquele documento; o card de cobertura invoca com
      // { workspace_id } para reprocessar as pendencias do workspace. Sem body
      // (cron), o processamento é global.
      // Era type-cast puro: `document_id`/`workspace_id` iam direto para `.eq()`
      // sem checar formato uuid — a única das 89 edges sem schema nenhum.
      // `allowEmptyBody` preserva a invocação por cron, que manda corpo vazio.
      const { data: reqBody, error: validationError } = await parseBody(
        req,
        RagEmbedBackfillContracts,
        { defaultVersion: 'v1', allowEmptyBody: true, errorHeaders: cors },
      );
      if (validationError) return validationError;
      const scopeDocumentId = reqBody?.document_id ?? null;
      // workspace_id: reprocessamento sob demanda do card de cobertura. A
      // service_role do processo continua global; o usuario autenticado e lido
      // pelas RPCs rag_embed_pending_*, que checam o vinculo dele com o workspace.
      const scopeWorkspaceId = reqBody?.workspace_id ?? null;

      // Usuario comum so processa documento do proprio workspace.
      if (!isInternal) {
        if (!scopeDocumentId && !scopeWorkspaceId) {
          return new Response(
            JSON.stringify({
              ok: false,
              error: 'document_id ou workspace_id obrigatorio para chamada de usuario',
            }),
            { status: 400, headers: { ...cors, 'Content-Type': 'application/json' } },
          );
        }
        if (scopeWorkspaceId && scopeWorkspaceId !== callerWorkspaceId) {
          return new Response(
            JSON.stringify({ ok: false, error: 'workspace_id nao pertence ao usuario' }),
            { status: 403, headers: { ...cors, 'Content-Type': 'application/json' } },
          );
        }
        if (!scopeDocumentId) {
          return await runWorkspaceScoped({
            workspaceId: scopeWorkspaceId as string,
            req,
            admin,
            userClient: createClient(supabaseUrl, requireEnv('SUPABASE_ANON_KEY'), {
              global: { headers: { Authorization: authHeaderRaw } },
            }),
            authHeader: `Bearer ${serviceKey}`,
            projectRef,
          });
        }
        const { data: doc } = await admin
          .from('documents')
          .select('id')
          .eq('id', scopeDocumentId)
          .eq('workspace_id', callerWorkspaceId)
          .maybeSingle();
        if (!doc) {
          return new Response(
            JSON.stringify({ ok: false, error: 'Documento nao encontrado neste workspace' }),
            { status: 404, headers: { ...cors, 'Content-Type': 'application/json' } },
          );
        }
      }

      // 1. Busca linhas pendentes (content não vazio, embedding NULL, attempts < 3)
      let pending: MemoryRow[] = [];
      if (isInternal) {
        const { data: rows, error: fetchErr } = await admin
          .from('agent_memories_v2')
          .select('id, content')
          .is('embedding', null)
          .lt('embed_attempts', 3)
          .not('content', 'is', null)
          .order('created_at', { ascending: true })
          .limit(MAX_ROWS);

        if (fetchErr) throw fetchErr;
        pending = ((rows ?? []) as MemoryRow[]).filter(
          (r: MemoryRow) => r.content && r.content.length >= 10,
        );
      }

      let processed = 0;
      let failed = 0;
      const authHeader = `Bearer ${serviceKey}`;

      async function markFailure(ids: string[], errMsg: string) {
        const truncated = errMsg.slice(0, 500);
        // increment atomicamente via RPC não existe; usamos update+fetch mínimo
        for (const id of ids) {
          const { data: current } = await admin
            .from('agent_memories_v2')
            .select('embed_attempts')
            .eq('id', id)
            .maybeSingle();
          const attempts = ((current?.embed_attempts as number | undefined) ?? 0) + 1;
          await admin
            .from('agent_memories_v2')
            .update({
              embed_attempts: attempts,
              embed_last_error: truncated,
              embed_last_attempt_at: new Date().toISOString(),
            })
            .eq('id', id);
        }
      }

      // 2. Processa em lotes de 20 com backoff
      for (let i = 0; i < pending.length; i += BATCH_SIZE) {
        const batch = pending.slice(i, i + BATCH_SIZE) as MemoryRow[];
        try {
          const { vectors, model } = await embedBatch(
            batch.map((r) => r.content.slice(0, 8000)),
            authHeader,
            projectRef,
            callerWorkspaceId,
          );

          for (let j = 0; j < batch.length; j++) {
            if (vectors[j].length !== EMBED_DIM) {
              failed++;
              await markFailure([batch[j].id], `invalid dim ${vectors[j].length}`);
              continue;
            }
            const { error: upErr } = await admin
              .from('agent_memories_v2')
              .update({
                embedding: vectors[j] as unknown as string,
                // Proveniência do modelo grava junto do vetor: sem isso não há
                // como saber quais linhas invalidar ao trocar de embedder.
                embedding_model: model,
                embed_last_error: null,
              })
              .eq('id', batch[j].id);
            if (upErr) {
              failed++;
              await markFailure([batch[j].id], upErr.message);
            } else {
              processed++;
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          failed += batch.length;
          console.error('[rag-embed-backfill] batch error:', msg);
          await markFailure(
            batch.map((r) => r.id),
            msg,
          );
          await new Promise((r) => setTimeout(r, 500));
        }
      }

      // 3. Processa chunks pendentes/falhos (embedding NULL, status 'pending' ou
      // 'failed', embed_attempts < 5). O doc-rechunk arquiva e recria chunks
      // aguardando embed — sem este passo o vetor nunca chega ao banco e
      // `match_documents` fica sem dados. 'failed' entra no retry para que chunks
      // marcados quando o embedder degradou possam se recuperar quando o provedor
      // voltar. Quando o chamador escopa por document_id, processa só aquele doc.
      let chunkPending: Array<{ id: string; content: string }> = [];
      // E158: o documento novo (doc-parse/doc-rechunk/rag-ingest) precisa entrar
      // na memoria de busca MESMO quando ha memoria vencida na fila. Antes o
      // escopo por document_id e o global dependiam de `pending.length === 0`;
      // com memoria antiga esperando, os chunks do documento novo nunca eram
      // vetorizados e a busca nao o encontrava. O global passa a varrer os
      // chunks sempre (os ja embedded ficam de fora pelo filtro embedding IS NULL).
      if (scopeDocumentId || isInternal) {
        let chunkQuery = admin
          .from('chunks')
          .select('id, content')
          .is('embedding', null)
          .in('embedding_status', ['pending', 'failed'])
          .lt('embed_attempts', 5)
          .not('content', 'is', null)
          .order('created_at', { ascending: true })
          .limit(MAX_ROWS);
        if (scopeDocumentId) chunkQuery = chunkQuery.eq('document_id', scopeDocumentId);
        const { data: chunkRows, error: chunkFetchErr } = await chunkQuery;
        if (chunkFetchErr) throw chunkFetchErr;
        chunkPending = (chunkRows ?? []).filter(
          (r: { content: string | null }) => r.content && r.content.length >= 10,
        );

        for (let i = 0; i < chunkPending.length; i += BATCH_SIZE) {
          const batch = chunkPending.slice(i, i + BATCH_SIZE);
          try {
            const { vectors, model } = await embedBatch(
              batch.map((r) => r.content.slice(0, 8000)),
              authHeader,
              projectRef,
              callerWorkspaceId,
            );
            for (let j = 0; j < batch.length; j++) {
              if (vectors[j].length !== EMBED_DIM) {
                failed++;
                await markChunkFailure(admin, batch[j].id, `invalid dim ${vectors[j].length}`);
                continue;
              }
              const { error: upErr } = await admin
                .from('chunks')
                .update({
                  embedding: vectors[j] as unknown as string,
                  embedding_model: model,
                  embedded_at: new Date().toISOString(),
                  embedding_status: 'done',
                  embed_last_error: null,
                })
                .eq('id', batch[j].id);
              if (upErr) {
                failed++;
                await markChunkFailure(admin, batch[j].id, upErr.message);
              } else {
                processed++;
              }
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            failed += batch.length;
            console.error('[rag-embed-backfill] chunk batch error:', msg);
            await Promise.all(batch.map((r) => markChunkFailure(admin, r.id, msg)));
            await new Promise((r) => setTimeout(r, 500));
          }
        }
      }

      return new Response(
        JSON.stringify({
          ok: true,
          processed,
          failed,
          candidates: pending.length,
          chunk_candidates: chunkPending.length,
          elapsed_ms: Date.now() - startedAt,
        }),
        { headers: { ...cors, 'Content-Type': 'application/json' } },
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[rag-embed-backfill] fatal:', msg);
      return new Response(JSON.stringify({ ok: false, error: 'Falha no backfill de embeddings' }), {
        status: 500,
        headers: { ...cors, 'Content-Type': 'application/json' },
      });
    }
  }),
);
