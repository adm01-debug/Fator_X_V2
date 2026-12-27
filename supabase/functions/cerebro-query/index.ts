import 'https://deno.land/x/xhr@0.1.0/mod.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  checkRateLimit,
  checkRateLimitShared,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  parseBody,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { CerebroQueryContracts } from '../_shared/contracts.ts';
import { recuperarTrechos, vetorDaPergunta } from './recuperacao.ts';
import { textoDoSse } from './sse.ts';

const MAX_CITATIONS = 8;
const CITATIONS_SENTINEL = '\n\u241E';

interface Citation {
  n: number;
  chunk_id: string;
  document_id: string | null;
  document_title: string;
  page: number | null;
  section: string | null;
  snippet: string;
  notebook_id: string | null;
  notebook_name: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractMeta(chunk: any): { page: number | null; section: string | null } {
  const md = chunk?.metadata ?? {};
  const page =
    typeof md.page === 'number'
      ? md.page
      : typeof md.page_number === 'number'
        ? md.page_number
        : null;
  const section =
    typeof md.section === 'string'
      ? md.section
      : typeof md.heading === 'string'
        ? md.heading
        : null;
  return { page, section };
}

function snippet(text: string, max = 180): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : clean.slice(0, max - 1) + '…';
}

serve(handlerComTelemetria('cerebro-query', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  try {
    const authHeader = req.headers.get('Authorization')!;
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return errorResponse(req, 'Unauthorized', 401);

    const rateCheck = checkRateLimit(getRateLimitIdentifier(req, user.id), RATE_LIMITS.oracle);
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));
    // Etapa 116: o limite acima conta por isolate (não é teto de custo). O
    // compartilhado conta no Postgres, para todos os isolates.
    const rateKey = getRateLimitIdentifier(req, user.id);
    const sharedCheck = await checkRateLimitShared(supabase, rateKey, RATE_LIMITS.oracle);
    if (!sharedCheck.allowed) {
      // `rateCheck` é local e acabou de passar; quem negou foi o contador no
      // banco, então a resposta carrega o retry do próprio limite compartilhado.
      return createRateLimitResponse(
        {
          allowed: false,
          remaining: 0,
          resetAt: Date.now() + RATE_LIMITS.oracle.windowMs,
          limit: RATE_LIMITS.oracle.maxRequests,
          retryAfterMs: RATE_LIMITS.oracle.windowMs,
        },
        getCorsHeaders(req),
      );
    }

    // Antes: 400 com `Payload inválido: {"campo":["msg"]}` empacotado dentro de
    // `error`. Agora é o 422 canônico com `fields[]` campo a campo.
    const { data: parsed, error: validationError } = await parseBody(req, CerebroQueryContracts, {
      defaultVersion: 'v1',
    });
    if (validationError) return validationError;
    const {
      query,
      stream: streamOpt,
      notebook_id: notebookId,
      source_ids: sourceIds,
      collection_ids: collectionIds,
      top_k: maxCitacoes = MAX_CITATIONS,
      threshold,
    } = parsed!;
    const stream = streamOpt === true;

    await supabase
      .from('workspace_members')
      .select('workspace_id')
      .eq('user_id', user.id)
      .limit(1)
      .single();

    // ═══ Facts ═══
    const facts: string[] = [];
    const { count: agentCount } = await supabase
      .from('agents')
      .select('id', { count: 'exact', head: true });
    if (agentCount) facts.push(`Temos ${agentCount} agentes configurados na plataforma`);
    const { count: kbCount } = await supabase
      .from('knowledge_bases')
      .select('id', { count: 'exact', head: true });
    if (kbCount) facts.push(`Temos ${kbCount} bases de conhecimento`);
    const yesterday = new Date(Date.now() - 86400000).toISOString();
    const { count: traceCount } = await supabase
      .from('agent_traces')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', yesterday);
    if (traceCount) facts.push(`${traceCount} interações nas últimas 24h`);
    // Fatos institucionais: memórias promovidas na tela de memória. Fora do chat restrito a um
    // notebook ou a fontes escolhidas, que não deve trazer conhecimento de fora.
    if (!notebookId && !sourceIds?.length && !collectionIds?.length) {
      const { data: fatos, error: fatosErr } = await supabase
        .from('agent_memories')
        .select('content')
        .eq('memory_type', 'fact')
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
        .order('importance', { ascending: false })
        .limit(10);
      if (fatosErr) console.error('cerebro-query: fatos não lidos', fatosErr.message);
      for (const f of (fatos ?? []) as Array<{ content: string | null }>) {
        if (f.content?.trim()) facts.push(f.content.trim().slice(0, 500));
      }
    }

    // Fetch active notebook name (if scoped)
    let activeNotebookName: string | null = null;
    let knowledgeBaseId: string | null = null;
    if (notebookId) {
      const { data: nb } = await supabase
        .from('collections')
        .select('name, knowledge_base_id')
        .eq('id', notebookId)
        .maybeSingle();
      knowledgeBaseId = (nb?.knowledge_base_id as string | null | undefined) ?? null;
      activeNotebookName = (nb?.name as string | undefined) ?? null;
      if (activeNotebookName) facts.push(`Busca escopada ao notebook "${activeNotebookName}"`);
    }

    // ═══ RAG with numbered citations (scoped by notebook when provided) ═══
    let ragBlock = '';
    let citations: Citation[] = [];
    let ragReranked = false;

    try {
      if (sourceIds && sourceIds.length > 0) {
        // Usuário restringiu o chat a fontes específicas (notas/documentos)
        facts.push(`Chat restrito a ${sourceIds.length} fontes selecionadas`);
      }
      const headers = {
        'Content-Type': 'application/json',
        Authorization: authHeader,
        apikey: supabaseKey,
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let selected: any[] = await recuperarTrechos(supabase, {
        pergunta: query,
        notebookId,
        knowledgeBaseId,
        collectionIds,
        limiar: threshold,
        sourceIds,
        embedding: await vetorDaPergunta(supabaseUrl, headers, query),
      });

      if (selected.length > 0) {
        // Try rerank with metadata preserved
        try {
          const rerankUrl = `${supabaseUrl}/functions/v1/rag-rerank`;
          const rerankResp = await fetchWithTimeout(rerankUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify({ query, chunks: selected, top_k: maxCitacoes }),
          });
          if (rerankResp.ok) {
            const rerankData = await rerankResp.json();
            if (rerankData.reranked?.length > 0) {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              selected = rerankData.reranked.map((r: any) => r.chunk ?? r);
              ragReranked = true;
            }
          }
        } catch {
          /* fallback: keep original */
        }

        selected = selected.slice(0, maxCitacoes);

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        citations = selected.map((c: any, i: number): Citation => {
          const { page, section } = extractMeta(c);
          return {
            n: i + 1,
            chunk_id: c.id,
            document_id: c.document_id ?? null,
            document_title: c.document_title ?? 'Documento sem título',
            page,
            section,
            snippet: snippet(c.content ?? ''),
            notebook_id: c.metadata?.collection_id ?? notebookId ?? null,
            notebook_name: c.metadata?.notebook_name ?? activeNotebookName,
          };
        });

        ragBlock = citations
          .map((c) => {
            const meta = [
              `doc="${c.document_title}"`,
              c.page != null ? `p.${c.page}` : null,
              c.section ? `sec="${c.section}"` : null,
            ]
              .filter(Boolean)
              .join(', ');
            const body = (selected[c.n - 1]?.content ?? '').substring(0, 800);
            return `[${c.n}] (${meta})\n${body}`;
          })
          .join('\n---\n');
      }
    } catch (e) {
      // Sem a base o modelo ainda responde e avisa que não há fonte; a causa fica no log.
      console.error('cerebro-query: recuperação falhou:', e instanceof Error ? e.message : e);
    }

    const scopeNotice = activeNotebookName
      ? `Você está operando escopado ao notebook "${activeNotebookName}". Ignore qualquer conhecimento de outros notebooks.`
      : 'Você está operando em modo global (todos os notebooks visíveis).';

    const systemPromptRaw = `Você é o Super Cérebro da Promo Brindes — a inteligência central da empresa.
${scopeNotice}
Responda em português, com base no bloco RAG fornecido. Se não houver base suficiente, seja honesto e diga.

REGRA DE CITAÇÃO (obrigatória):
- Sempre que usar uma informação do bloco RAG, insira o marcador [n] (com o número exato da fonte) IMEDIATAMENTE após a frase correspondente.
- Você pode combinar fontes: "…texto [1][3]".
- NUNCA invente um número que não esteja no bloco RAG.
- Se responder sem usar o RAG, não inclua nenhum marcador.

Fatos internos: ${facts.join('; ') || 'nenhum'}

Bloco RAG:
${ragBlock || '(vazio — nenhuma fonte disponível)'}`;

    // Hard cap ~8k tokens (~32k chars) para evitar contexto explodir em notas grandes.
    const MAX_PROMPT_CHARS = 32000;
    const systemPrompt =
      systemPromptRaw.length > MAX_PROMPT_CHARS
        ? systemPromptRaw.slice(0, MAX_PROMPT_CHARS) + '\n\n[...prompt truncado por segurança]'
        : systemPromptRaw;

    const gatewayUrl = `${supabaseUrl}/functions/v1/llm-gateway`;
    const resp = await fetchWithTimeout(gatewayUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader,
        apikey: supabaseKey,
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4.6',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: query },
        ],
        temperature: 0.5,
        stream,
      }),
    });

    // Orçamento, guardrail ou provedor fora: devolver 200 com o texto do erro fazia a tela
    // tratar a falha como resposta.
    if (!resp.ok) {
      console.error('cerebro-query: llm-gateway respondeu', resp.status);
      await resp.body?.cancel();
      return errorResponse(req, 'O modelo não respondeu', resp.status >= 500 ? 502 : resp.status);
    }

    if (stream && resp.body) {
      // Traduz o SSE do gateway para texto e acrescenta a sentinela + citações no fim
      const citationsPayload = JSON.stringify({ citations, rag_reranked: ragReranked });

      return new Response(
        resp.body.pipeThrough(textoDoSse(CITATIONS_SENTINEL + citationsPayload)),
        { headers: { ...getCorsHeaders(req), 'Content-Type': 'text/plain; charset=utf-8' } },
      );
    }

    const result = await resp.json();
    return jsonResponse(req, {
      response: result.content,
      // O AI Studio do notebook lê `answer`.
      answer: result.content,
      citations,
      facts_loaded: facts.length,
      rag_reranked: ragReranked,
      tokens: result.tokens,
      cost_usd: result.cost_usd,
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } catch (error: any) {
    console.error('cerebro-query error:', error);
    return errorResponse(req, 'Internal server error', 500);
  }
}));
