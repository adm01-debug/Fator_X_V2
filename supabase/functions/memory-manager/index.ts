/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — Memory Manager (Mem0-style)
 * ═══════════════════════════════════════════════════════════════
 * Persistent memory with 3 types (episodic, semantic, procedural)
 * and hierarchical scoping (session → user → agent → org).
 * Reference: Mem0 (48K★), Zep/Graphiti, Letta/MemGPT
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  authenticateRequest,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  parseBody,
  z,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

const MemoryAction = z.object({
  action: z.enum(['add', 'search', 'list', 'forget', 'forget_all', 'promote_to_fact']),
  content: z.string().max(10000).optional(),
  query: z.string().max(2000).optional(),
  memory_id: z.string().uuid().optional(),
  memory_type: z.enum(['episodic', 'semantic', 'procedural']).default('episodic'),
  // Sem default: em list/search/forget_all o escopo só filtra quando o chamador pede.
  scope: z.enum(['session', 'user', 'agent', 'org']).optional(),
  scope_id: z.string().optional(),
  importance: z.number().min(0).max(1).default(0.5),
  limit: z.number().int().min(1).max(100).default(10),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

serve(
  handlerComTelemetria('memory-manager', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    try {
      const auth = await authenticateRequest(req, { requireWorkspace: true });
      if (auth.error) return auth.error;
      const { user, supabase, supabaseAdmin, workspaceId } = auth;

      const identifier = getRateLimitIdentifier(req, user.id);
      const rateCheck = checkRateLimit(identifier, RATE_LIMITS.standard);
      if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

      const parsed = await parseBody(req, MemoryAction);
      if (parsed.error) return parsed.error;
      const {
        action,
        content,
        query,
        memory_id,
        memory_type,
        scope,
        scope_id,
        importance,
        limit,
        metadata,
      } = parsed.data;

      const targetScope = scope ?? 'user';
      const effectiveScopeId =
        scope_id ||
        (targetScope === 'user' ? user.id : targetScope === 'org' ? workspaceId : undefined);

      const filterId = scope ? effectiveScopeId : scope_id;
      const scopeFilter: Record<string, string> = {
        ...(scope ? { 'metadata->>scope': scope } : {}),
        ...(filterId ? { 'metadata->>scope_id': filterId } : {}),
      };

      // Memória de escopo `user` é da pessoa: quem é só colega de workspace não a lê.
      const visiveis = `metadata->>scope.is.null,metadata->>scope.neq.user,user_id.eq.${user.id}`;

      switch (action) {
        case 'add': {
          if (!content) return errorResponse(req, 'content required for add', 400);
          if (!effectiveScopeId) {
            return errorResponse(req, `scope_id required for scope ${targetScope}`, 400);
          }
          if (targetScope === 'agent' && !z.string().uuid().safeParse(effectiveScopeId).success) {
            return errorResponse(req, 'scope_id must be the agent uuid', 400);
          }

          const { data, error } = await supabaseAdmin
            .from('agent_memories')
            .insert({
              content,
              memory_type,
              relevance_score: importance,
              source: `${targetScope}:${effectiveScopeId}`,
              workspace_id: workspaceId,
              // A RLS e o lgpd-manager localizam a memória por `user_id`.
              user_id: user.id,
              agent_id: targetScope === 'agent' ? effectiveScopeId : null,
              metadata: {
                ...metadata,
                scope: targetScope,
                scope_id: effectiveScopeId,
                created_by: user.id,
              },
            })
            .select()
            .single();

          if (error) {
            console.error('memory-manager add error:', error);
            return errorResponse(req, 'Internal server error', 500);
          }
          return jsonResponse(req, { memory: data, message: 'Memory stored successfully' });
        }

        case 'search': {
          if (!query) return errorResponse(req, 'query required for search', 400);

          // Text search (will be upgraded to vector search in ETAPA 13)
          const { data, error } = await supabaseAdmin
            .from('agent_memories')
            .select('*')
            .eq('workspace_id', workspaceId)
            .match(scopeFilter)
            .or(visiveis)
            .textSearch('content', query.split(' ').join(' & '))
            .order('relevance_score', { ascending: false })
            .limit(limit ?? 10);

          if (error) {
            const { data: fallback } = await supabaseAdmin
              .from('agent_memories')
              .select('*')
              .eq('workspace_id', workspaceId)
              .match(scopeFilter)
              .or(visiveis)
              .ilike('content', `%${query}%`)
              .order('relevance_score', { ascending: false })
              .limit(limit ?? 10);

            return jsonResponse(req, {
              memories: fallback || [],
              query,
              count: fallback?.length || 0,
            });
          }

          return jsonResponse(req, { memories: data || [], query, count: data?.length || 0 });
        }

        case 'list': {
          let dbQuery = supabaseAdmin
            .from('agent_memories')
            .select('*')
            .eq('workspace_id', workspaceId)
            .match(scopeFilter)
            .or(visiveis)
            .order('created_at', { ascending: false })
            .limit(limit ?? 10);

          if (memory_type) dbQuery = dbQuery.eq('memory_type', memory_type);

          const { data, error } = await dbQuery;
          if (error) {
            console.error('memory-manager list error:', error);
            return errorResponse(req, 'Internal server error', 500);
          }
          return jsonResponse(req, { memories: data || [], count: data?.length || 0 });
        }

        case 'forget': {
          if (!memory_id) return errorResponse(req, 'memory_id required for forget', 400);
          // Filtro por workspace_id: sem ele um usuario apagava memoria de
          // qualquer outro tenant so conhecendo o uuid.
          // Pela sessão de quem pede: a policy só deixa apagar a própria memória, ou o dono do workspace.
          const { data: deleted, error } = await supabase
            .from('agent_memories')
            .delete()
            .eq('id', memory_id)
            .eq('workspace_id', workspaceId)
            .select('id');
          if (error) {
            console.error('memory-manager forget error:', error);
            return errorResponse(req, 'Internal server error', 500);
          }
          if (!deleted || deleted.length === 0) {
            return errorResponse(req, 'Memory not found in this workspace', 404);
          }
          return jsonResponse(req, {
            deleted: memory_id,
            message: 'Memory forgotten (LGPD compliant)',
          });
        }

        case 'forget_all': {
          // Apaga memória de todos os membros: só dono/admin do workspace. A RPC só
          // responde por `auth.uid()`, por isso vai pelo cliente do usuário.
          const { data: isAdmin, error: roleError } = await supabase.rpc('is_workspace_admin', {
            _user_id: user.id,
            _workspace_id: workspaceId,
          });
          if (roleError) {
            console.error('memory-manager forget_all role check error:', roleError);
            return errorResponse(req, 'Internal server error', 500);
          }
          if (!isAdmin) {
            return errorResponse(req, 'Only workspace admins can forget all memories', 403);
          }

          const { data: removed, error } = await supabaseAdmin
            .from('agent_memories')
            .delete()
            .eq('workspace_id', workspaceId)
            .eq('memory_type', memory_type)
            .match(scopeFilter)
            .select('id');
          const deletedCount = removed?.length ?? 0;

          if (error) {
            console.error('memory-manager forget_all error:', error);
            return errorResponse(req, 'Internal server error', 500);
          }
          return jsonResponse(req, {
            deleted_count: deletedCount,
            memory_type,
            message: 'All memories of this type forgotten',
          });
        }

        case 'promote_to_fact': {
          if (!memory_id) return errorResponse(req, 'memory_id required', 400);
          // Filtro por workspace_id: sem ele a promocao alcancava memoria de outro tenant.
          const { data: memory } = await supabaseAdmin
            .from('agent_memories')
            .select('*')
            .eq('id', memory_id)
            .eq('workspace_id', workspaceId)
            .single();
          if (!memory) return errorResponse(req, 'Memory not found', 404);

          // A promocao existe no contrato desde o inicio, mas o handler respondia
          // promoted:true sem gravar nada e a UI mostrava sucesso. Fato institucional
          // aqui e a propria memoria marcada como `fact` de alta importancia, que e o
          // que a busca do Super Cerebro le; nao ha tabela de fatos separada.
          const agora = new Date().toISOString();
          const metadata = {
            ...((memory.metadata ?? {}) as Record<string, unknown>),
            promovida_em: agora,
            promovida_de: memory.memory_type ?? null,
          };
          const { data: promovida, error } = await supabaseAdmin
            .from('agent_memories')
            .update({
              memory_type: 'fact',
              importance: Math.max(Number(memory.importance ?? 0), importance ?? 0.9),
              tier: 'warm',
              metadata,
              updated_at: agora,
            })
            .eq('id', memory_id)
            .eq('workspace_id', workspaceId)
            .select('id, memory_type, importance, tier')
            .single();
          if (error || !promovida) {
            console.error('memory-manager promote_to_fact error:', error);
            return errorResponse(req, 'Internal server error', 500);
          }

          return jsonResponse(req, {
            promoted: true,
            memory_id,
            memory_type: promovida.memory_type,
            importance: promovida.importance,
            tier: promovida.tier,
            message: 'Memory promoted to institutional fact',
          });
        }

        default:
          return errorResponse(req, 'Unknown action', 400);
      }
    } catch (error) {
      console.error('memory-manager error:', error);
      return errorResponse(req, 'Internal server error', 500);
    }
  }),
);
