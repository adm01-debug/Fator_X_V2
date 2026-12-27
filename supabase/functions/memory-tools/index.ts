import { fetchWithTimeout } from '../_shared/retry.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { z } from '../_shared/mod.ts';
import {
  authenticateRequest,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  checkRateLimit,
  createRateLimitResponse,
  getCorsHeaders,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
  parseBody,
} from '../_shared/mod.ts';
import { MemoryToolsContracts } from '../_shared/contracts.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

// ═══ Zod Schemas ═══
const memoryTypeEnum = z.enum([
  'short_term',
  'episodic',
  'semantic',
  'user_profile',
  'team',
  'external',
  'procedural',
]);
// `fact` só nasce da promoção (`memory-manager`); aqui ele pode ser buscado.
const tipoBuscavel = z.enum([...memoryTypeEnum.options, 'fact']);

const saveParams = z.object({
  content: z.string().min(1).max(10000),
  memory_type: memoryTypeEnum.optional().default('episodic'),
  importance: z.number().min(0).max(1).optional().default(0.5),
  // Origem digitada na tela de memória; sem ela, quem gravou foi o próprio agente.
  source: z.string().trim().min(1).max(200).optional().default('self_edit'),
});
const searchParams = z.object({
  query: z.string().min(1).max(1000),
  memory_type: tipoBuscavel.optional(),
  limit: z.number().int().min(1).max(100).optional().default(10),
});
const updateParams = z.object({
  memory_id: z.string().uuid(),
  new_content: z.string().min(1).max(10000),
});
const forgetParams = z.object({ memory_id: z.string().uuid() });
const compactParams = z.object({ memory_type: memoryTypeEnum.optional() });

/**
 * Memory Tools Edge Function — MemGPT/Letta pattern
 * Tools: memory_save, memory_search, memory_update, memory_forget, memory_compact
 */
serve(handlerComTelemetria('memory-tools', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  try {
    const auth = await authenticateRequest(req, { requireWorkspace: true });
    if (auth.error) return auth.error;
    const { user, supabase, workspaceId: wsId } = auth;

    const identifier = getRateLimitIdentifier(req, user.id);
    // Buscar e salvar são consulta de banco; a compactação paga IA e tem a cota dela, abaixo.
    const rate = checkRateLimit(identifier, RATE_LIMITS.standard);
    if (!rate.allowed) return createRateLimitResponse(rate, getCorsHeaders(req));

    // Antes: 400 `{ error: 'Invalid request', details: <fieldErrors do zod> }`.
    // Agora o 422 canônico com `fields[]`; os schemas por ferramenta (`params`)
    // seguem validados abaixo, como antes.
    const { data: corpo, error: validationError } = await parseBody(req, MemoryToolsContracts, {
      defaultVersion: 'v1',
    });
    if (validationError) return validationError;
    const { tool, params, agent_id } = corpo!;

    if (tool === 'memory_save') {
      const parsed = saveParams.safeParse(params);
      if (!parsed.success)
        return errorResponse(req, 'Validation failed', 400, {
          details: parsed.error.flatten().fieldErrors,
        });
      const { content, memory_type, importance, source } = parsed.data;

      const { data: mem, error } = await supabase
        .from('agent_memories')
        .insert({
          agent_id: agent_id || null,
          workspace_id: wsId,
          // Exigido pela policy de INSERT para quem não é dono do workspace.
          user_id: user.id,
          memory_type,
          content,
          relevance_score: importance,
          source,
          metadata: { created_by: 'agent', importance },
        })
        .select('id')
        .single();
      if (error) throw new Error(error.message);

      return jsonResponse(req, {
        success: true,
        memory_id: mem?.id,
        message: `Memória salva (${memory_type})`,
      });
    }

    if (tool === 'memory_search') {
      const parsed = searchParams.safeParse(params);
      if (!parsed.success)
        return errorResponse(req, 'Validation failed', 400, {
          details: parsed.error.flatten().fieldErrors,
        });
      const { query, memory_type, limit } = parsed.data;

      // `team` é o contexto compartilhado do workspace: a policy só mostra a linha ao autor e ao
      // dono, então a leitura vai pelo serviço, presa ao workspace já conferido e a este tipo.
      const leitor = memory_type === 'team' ? auth.supabaseAdmin : supabase;
      let q = leitor
        .from('agent_memories')
        .select('id, content, memory_type, relevance_score, created_at, metadata')
        .eq('workspace_id', wsId)
        // Arquivada = prazo vencido: o agente não a usa mais.
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
        // `%` e `_` digitados são texto, não curinga.
        .ilike('content', `%${query.replace(/[\\%_]/g, '\\$&')}%`)
        .order('relevance_score', { ascending: false })
        .limit(limit);
      // Sem agente no pedido (tela de memória), busca em todas; com agente, nas dele e nas gerais.
      if (agent_id) q = q.or(`agent_id.eq.${agent_id},agent_id.is.null`);
      if (memory_type) q = q.eq('memory_type', memory_type);

      const { data: memories, error } = await q;
      if (error) throw new Error(error.message);
      return jsonResponse(req, { memories: memories ?? [], count: memories?.length ?? 0 });
    }

    if (tool === 'memory_update') {
      const parsed = updateParams.safeParse(params);
      if (!parsed.success)
        return errorResponse(req, 'Validation failed', 400, {
          details: parsed.error.flatten().fieldErrors,
        });
      const { memory_id, new_content } = parsed.data;

      const { data: mudadas, error } = await supabase
        .from('agent_memories')
        .update({ content: new_content, updated_at: new Date().toISOString() })
        .eq('id', memory_id)
        .eq('workspace_id', wsId)
        .select('id');
      if (error) throw new Error(error.message);
      if (!mudadas?.length) return errorResponse(req, 'Memória não encontrada', 404);
      return jsonResponse(req, { success: true, message: 'Memória atualizada' });
    }

    if (tool === 'memory_forget') {
      const parsed = forgetParams.safeParse(params);
      if (!parsed.success)
        return errorResponse(req, 'Validation failed', 400, {
          details: parsed.error.flatten().fieldErrors,
        });

      const { data: removidas, error } = await supabase
        .from('agent_memories')
        .delete()
        .eq('id', parsed.data.memory_id)
        .eq('workspace_id', wsId)
        .select('id');
      if (error) throw new Error(error.message);
      if (!removidas?.length) return errorResponse(req, 'Memória não encontrada', 404);
      return jsonResponse(req, { success: true, message: 'Memória removida' });
    }

    if (tool === 'memory_compact') {
      const parsed = compactParams.safeParse(params);
      if (!parsed.success)
        return errorResponse(req, 'Validation failed', 400, {
          details: parsed.error.flatten().fieldErrors,
        });

      const cota = checkRateLimit(`compactar:${user.id}`, RATE_LIMITS.heavy);
      if (!cota.allowed) return createRateLimitResponse(cota, getCorsHeaders(req));

      const tipo = parsed.data.memory_type ?? 'episodic';
      const deQuem = supabase
        .from('agent_memories')
        .select('id, content, created_at')
        .eq('workspace_id', wsId)
        .eq('memory_type', tipo)
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
        // Resumo não entra em resumo: cada volta perderia mais detalhe.
        .neq('source', 'compaction');
      const { data: episodic, error: erroDaLeitura } = await (
        agent_id ? deQuem.eq('agent_id', agent_id) : deQuem.is('agent_id', null)
      )
        .order('created_at', { ascending: true })
        .limit(20);
      if (erroDaLeitura) throw new Error(erroDaLeitura.message);

      if (!episodic || episodic.length < 5) {
        return jsonResponse(req, {
          success: false,
          message: 'Not enough memories to compact (need 5+)',
        });
      }

      const summaryResp = await fetchWithTimeout(`${requireEnv('SUPABASE_URL')}/functions/v1/llm-gateway`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: req.headers.get('Authorization')!,
          apikey: requireEnv('SUPABASE_ANON_KEY'),
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          workspace_id: wsId,
          messages: [
            {
              role: 'system',
              content:
                'Summarize these episodic memories into key facts and patterns. Output as a numbered list of factual statements.',
            },
            {
              role: 'user',
              content: episodic.map((m: { content: string }) => `- ${m.content}`).join('\n'),
            },
          ],
          temperature: 0.3,
          max_tokens: 500,
        }),
      });
      const summaryData = await summaryResp.json().catch(() => null);
      const summary = String(summaryData?.content ?? '').trim();
      if (!summaryResp.ok || !summary) {
        console.error('memory-tools: resumo não gerado', summaryResp.status);
        return errorResponse(req, 'O resumo não foi gerado; nenhuma memória foi alterada', 502);
      }

      const ids = episodic.map((m: { id: string }) => m.id);
      const { data: resumo, error: erroDoResumo } = await supabase
        .from('agent_memories')
        .insert({
          agent_id: agent_id || null,
          workspace_id: wsId,
          user_id: user.id,
          // Resumo de regras continua regra; o de episódios vira conhecimento.
          memory_type: tipo === 'episodic' ? 'semantic' : tipo,
          content: summary,
          relevance_score: 0.8,
          source: 'compaction',
          metadata: { compacted_from: ids, original_count: ids.length },
        })
        .select('id')
        .single();
      if (erroDoResumo) throw new Error(erroDoResumo.message);

      // As originais são arquivadas, não apagadas: a memória nunca sai do banco (ordem do dono).
      const { data: arquivadas, error: erroDoArquivo } = await supabase
        .from('agent_memories')
        .update({ tier: 'archive', expires_at: new Date().toISOString() })
        .in('id', ids)
        .select('id');
      if (erroDoArquivo || !arquivadas?.length) {
        // Resumo e originais ativos juntos contariam o mesmo fato duas vezes.
        await supabase.from('agent_memories').delete().eq('id', resumo.id);
        throw new Error(erroDoArquivo?.message ?? 'as memórias originais não foram arquivadas');
      }

      return jsonResponse(req, {
        success: true,
        compacted: arquivadas.length,
        summary_preview: summary.substring(0, 200),
      });
    }

    return errorResponse(
      req,
      'Unknown tool. Valid: memory_save, memory_search, memory_update, memory_forget, memory_compact',
      400,
    );
  } catch (error: unknown) {
    console.error('memory-tools error:', error);
    return errorResponse(req, 'Internal server error', 500);
  }
}));
