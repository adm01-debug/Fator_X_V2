import 'https://deno.land/x/xhr@0.1.0/mod.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  getCorsHeaders,
  handleCorsPreflight,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
} from '../_shared/mod.ts';
import { parseBody, z } from '../_shared/validation.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import {
  forcaDaRelacao,
  ordenarPorRelevancia,
  paresCoocorrentes,
  RELACAO_COOCORRENCIA,
  termosDaPergunta,
  contextoEmCamadas,
  type TrechoEmCamadas,
} from './logica.ts';

// CORS handled by _shared/cors.ts ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â dynamic origin whitelist

const VALID_ACTIONS = [
  'knowledge_graph',
  'knowledge_health',
  'auto_extract',
  'expert_discovery',
  'brain_sandbox',
  'stats',
  'temporal_graph',
  'entity_resolution',
  'decay_detection',
  'memory_manager',
] as const;
type CerebroAction = (typeof VALID_ACTIONS)[number];

// Espelha os tipos oferecidos em AutoExtractionTab.tsx: os quatro primeiros eram os ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âºnicos
// aceitos e a tela mandava mais quatro, que o schema recusava com 400.
const VALID_EXTRACT_TYPES = [
  'entities',
  'facts',
  'rules',
  'contacts',
  'dates',
  'monetary',
  'tasks',
  'risks',
] as const;
const VALID_CONTEXT_MODES = ['facts_only', 'rag_only', 'full', 'tiered', 'no_context'] as const;

// Discriminated union por action: garante shape correto de cada payload.
const AutoExtractSchema = z
  .object({
    action: z.literal('auto_extract'),
    text: z.string().min(3).max(50000),
    extract_type: z.enum(VALID_EXTRACT_TYPES).optional(),
  })
  .passthrough();

const BrainSandboxSchema = z
  .object({
    action: z.literal('brain_sandbox'),
    query: z.string().min(2).max(10000),
    context_mode: z.enum(VALID_CONTEXT_MODES).optional(),
  })
  .passthrough();

const GenericActionSchema = z
  .object({
    // So as acoes que de fato tem ramo abaixo; recusar na validacao e melhor que
    // 400 generico depois de autenticar.
    action: z.enum(
      VALID_ACTIONS.filter(
        (a) => a !== 'auto_extract' && a !== 'brain_sandbox',
      ) as unknown as [CerebroAction, ...CerebroAction[]],
    ),
  })
  .passthrough();

const CerebroBodySchema = z.union([AutoExtractSchema, BrainSandboxSchema, GenericActionSchema]);

interface KnowledgeGraphNode {
  id: string;
  type: string;
  label: string;
  [key: string]: unknown;
}

interface KnowledgeGraphEdge {
  source: string;
  target: string;
  label: string;
  type: string;
  /** SÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â³ nas arestas de `knowledge_links`, que carregam forÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§a da relaÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o (linha do grafo). */
  strength?: number | null;
}

interface HealthItem {
  id: string;
  type: string;
  name: string;
  daysSinceUpdate: number;
  freshness: string;
  [key: string]: unknown;
}

/** Marcadores do BERT-NER em portuguÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âªs, para o grafo nÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o guardar 'PER'/'ORG' como tipo. */
const TYPE_LABELS: Record<string, string> = {
  PER: 'Pessoa',
  ORG: 'OrganizaÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o',
  LOC: 'Local',
  MISC: 'Outros',
};

interface EntidadeExtraida {
  name: string;
  entity_type: string;
}

/**
 * Converte o retorno do extrator (LISTA do NER, texto do LLM ou objeto por tipo) em
 * entidades gravÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¡veis no grafo. Devolve lista vazia quando o formato ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© inesperado:
 * melhor nÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o gravar nada do que gravar lixo em `knowledge_entities`.
 */
function entidadesDoExtrator(raw: unknown): EntidadeExtraida[] {
  const saida: EntidadeExtraida[] = [];
  const vistos = new Set<string>();
  const empurrar = (name: unknown, type: unknown) => {
    const nome =
      typeof name === 'string'
        ? name
            .replace(/^#+/, '')
            .replace(/^[*\-\s]+/, '')
            .trim()
        : '';
    if (nome.length < 2 || nome.length > 120) return;
    const chave = nome.toLowerCase();
    if (vistos.has(chave)) return;
    vistos.add(chave);
    const cru = typeof type === 'string' ? type.trim() : '';
    const tipo = TYPE_LABELS[cru] ?? cru;
    saida.push({ name: nome, entity_type: (tipo || 'geral').slice(0, 60) });
  };

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') empurrar(item, null);
      else if (item && typeof item === 'object') {
        const o = item as Record<string, unknown>;
        const marcador = typeof o.entity_group === 'string' ? o.entity_group : (o.entity ?? o.type);
        empurrar(
          o.word ?? o.name ?? o.nome ?? o.text ?? o.label,
          marcador ?? o.entity_type ?? o.tipo,
        );
      }
    }
    return saida;
  }

  if (raw && typeof raw === 'object') {
    for (const [tipo, valores] of Object.entries(raw as Record<string, unknown>)) {
      if (!Array.isArray(valores)) continue;
      for (const v of valores) {
        if (typeof v === 'string') empurrar(v, tipo);
        else if (v && typeof v === 'object') {
          const o = v as Record<string, unknown>;
          empurrar(
            o.name ?? o.nome ?? o.word ?? o.text ?? o.label,
            o.entity_type ?? o.type ?? tipo,
          );
        }
      }
    }
    return saida;
  }

  // Texto livre do LLM: sÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â³ extrai pares "**Tipo:** nome" / "Tipo: nome, nome".
  if (typeof raw === 'string') {
    const linhas = raw.split(/\r?\n/);
    for (const linha of linhas) {
      const m = linha.match(/^\s*\**(\p{L}[\p{L} /-]{1,40})\**\s*:\s*(.+)$/u);
      if (!m) continue;
      for (const nome of m[2].split(/,|;|\s+e\s+/)) empurrar(nome, m[1]);
    }
  }
  return saida;
}

type SupaClient = SupabaseClient;

/** O que o escopo de workspace precisa de uma consulta do Postgrest. */
interface ConsultaEscopavel {
  or: (filtro: string) => unknown;
  then: (ok: (v: never) => unknown) => unknown;
}

/** Upsert no grafo, contando novas e atualizadas, sem derrubar a resposta em caso de RLS. */
async function gravarEntidadesExtraidas(
  supabase: SupaClient,
  userId: string,
  workspaceId: string | null,
  texto: string,
  extractType: string,
  bruto: unknown,
): Promise<{ novas: number; atualizadas: number; relacoes: number }> {
  const entidades = entidadesDoExtrator(bruto).slice(0, 50);
  if (!entidades.length) return { novas: 0, atualizadas: 0, relacoes: 0 };

  const { data: existentes, error: erroLeitura } = await supabase
    .from('knowledge_entities')
    .select('id, name, properties')
    .in(
      'name',
      entidades.map((e) => e.name),
    )
    // Antes o filtro de workspace era descartado nesta leitura: entidade de outro
    // workspace com o mesmo nome era atualizada com o texto deste usuario.
    .or(`workspace_id.eq.${workspaceId ?? ''},workspace_id.is.null`);
  if (erroLeitura) {
    console.error('knowledge_entities: leitura falhou', erroLeitura.message);
    return { novas: 0, atualizadas: 0, relacoes: 0 };
  }

  const porNome = new Map((existentes ?? []).map((e) => [String(e.name).toLowerCase(), e]));
  const agora = new Date().toISOString();
  let novas = 0;
  let atualizadas = 0;
  const idPorNome = new Map<string, string>();

  for (const e of entidades) {
    const atual = porNome.get(e.name.toLowerCase());
    if (atual) {
      idPorNome.set(e.name, atual.id);
      const props = (atual.properties ?? {}) as Record<string, unknown>;
      const mencoes = Number(props.mencoes ?? 1) + 1;
      const { error } = await supabase
        .from('knowledge_entities')
        .update({
          last_seen_at: agora,
          updated_at: agora,
          properties: { ...props, mencoes, ultima_extracao: extractType },
        })
        .eq('id', atual.id);
      if (error) console.error('knowledge_entities: update falhou', error.message);
      else atualizadas += 1;
      continue;
    }
    const { data: criada, error } = await supabase
      .from('knowledge_entities')
      .insert({
        name: e.name,
        entity_type: e.entity_type,
        properties: { mencoes: 1, ultima_extracao: extractType, origem_texto: texto.slice(0, 280) },
        metadata: { fonte: 'auto_extract' },
        user_id: userId,
        workspace_id: workspaceId,
        last_seen_at: agora,
        updated_at: agora,
      })
      .select('id')
      .single();
    if (error) console.error('knowledge_entities: insert falhou', error.message);
    else {
      novas += 1;
      idPorNome.set(e.name, criada.id);
    }
  }
  const relacoes = await gravarRelacoes(supabase, userId, workspaceId, texto, idPorNome);
  return { novas, atualizadas, relacoes };
}

/** Liga no grafo as entidades citadas na mesma frase; reforca a relacao que ja existe. */
async function gravarRelacoes(
  supabase: SupaClient,
  userId: string,
  workspaceId: string | null,
  texto: string,
  idPorNome: Map<string, string>,
): Promise<number> {
  const pares = paresCoocorrentes(texto, [...idPorNome.keys()]);
  if (!pares.length) return 0;

  const ids = [...idPorNome.values()];
  const { data: existentes, error: erroLeitura } = await supabase
    .from('knowledge_relations')
    .select('id, source_id, target_id, properties')
    .eq('relation_type', RELACAO_COOCORRENCIA)
    .in('source_id', ids)
    .in('target_id', ids);
  if (erroLeitura) {
    console.error('knowledge_relations: leitura falhou', erroLeitura.message);
    return 0;
  }
  const porPar = new Map(
    (existentes ?? []).map((r) => [[r.source_id, r.target_id].sort().join('|'), r]),
  );

  const agora = new Date().toISOString();
  let gravadas = 0;
  const novas: Record<string, unknown>[] = [];

  for (const par of pares) {
    const [source, target] = [idPorNome.get(par.a)!, idPorNome.get(par.b)!].sort();
    const atual = porPar.get(`${source}|${target}`);
    if (atual) {
      const props = (atual.properties ?? {}) as Record<string, unknown>;
      const mencoes = Number(props.mencoes ?? 1) + par.frases;
      const { error } = await supabase
        .from('knowledge_relations')
        .update({
          strength: forcaDaRelacao(mencoes),
          properties: { ...props, mencoes },
          updated_at: agora,
        })
        .eq('id', atual.id);
      if (error) console.error('knowledge_relations: update falhou', error.message);
      else gravadas += 1;
      continue;
    }
    novas.push({
      source_id: source,
      target_id: target,
      relation_type: RELACAO_COOCORRENCIA,
      strength: forcaDaRelacao(par.frases),
      properties: { mencoes: par.frases, origem_texto: par.trecho },
      metadata: { fonte: 'auto_extract' },
      user_id: userId,
      workspace_id: workspaceId,
    });
  }

  if (novas.length) {
    const { error } = await supabase.from('knowledge_relations').insert(novas);
    if (error) console.error('knowledge_relations: insert falhou', error.message);
    else gravadas += novas.length;
  }
  return gravadas;
}

serve(
  handlerComTelemetria('cerebro-brain', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    const identifier = getRateLimitIdentifier(req);
    const rateResult = checkRateLimit(identifier, RATE_LIMITS.heavy);
    if (!rateResult.allowed) return createRateLimitResponse(rateResult, getCorsHeaders(req));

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
      if (!user)
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });

      const parsed = await parseBody(req, CerebroBodySchema);
      if (parsed.error) return parsed.error;
      const body = parsed.data as Record<string, unknown>;
      const action = body.action as CerebroAction;

      // O workspace vem do header quando o usuario e membro dele; senao cai na
      // filiacao dele. Antes a leitura era descartada (`_workspaceId`) e TODA
      // consulta abaixo rodava sem filtro: com RLS por filiacao, um usuario de
      // dois workspaces via os dados dos dois na mesma tela.
      const pedido = req.headers.get('x-workspace-id');
      let workspaceId: string | null = null;
      if (pedido) {
        const { data: proprio } = await supabase
          .from('workspace_members')
          .select('workspace_id')
          .eq('workspace_id', pedido)
          .eq('user_id', user.id)
          .maybeSingle();
        if (proprio?.workspace_id) workspaceId = proprio.workspace_id;
      }
      if (!workspaceId) {
        // Mesma ordem de `resolveWorkspaceId` no front: a filiacao mais antiga.
        const { data: filiacao } = await supabase
          .from('workspace_members')
          .select('workspace_id')
          .eq('user_id', user.id)
          .order('invited_at', { ascending: true, nullsFirst: true })
          .order('id', { ascending: true })
          .limit(1)
          .maybeSingle();
        workspaceId = filiacao?.workspace_id ?? null;
      }

      /** Filtro de escopo: o workspace escolhido mais o legado sem dono. */
      const filtroWorkspace = `workspace_id.eq.${workspaceId},workspace_id.is.null`;
      /** Aplica o escopo numa consulta ainda nao resolvida. */
      const escopo = (consulta: ConsultaEscopavel) => {
        void consulta.or(filtroWorkspace);
        return consulta;
      };

      // ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â ACTION: knowledge_graph ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â
      if (action === 'knowledge_graph') {
        const nodes: KnowledgeGraphNode[] = [];
        const edges: KnowledgeGraphEdge[] = [];

        // Core entities
        const { data: agents } = await escopo(
          supabase
          .from('agents')
          .select('id, name, avatar_emoji, status')
        );
        for (const a of agents || []) {
          nodes.push({
            id: a.id,
            type: 'agent',
            label: a.name,
            emoji: a.avatar_emoji,
            status: a.status,
          });
        }

        const { data: kbs } = await escopo(supabase.from('knowledge_bases').select('id, name, status'));
        for (const kb of kbs || []) {
          nodes.push({ id: kb.id, type: 'knowledge_base', label: kb.name, status: kb.status });
        }

        const { data: tools } = await escopo(
          supabase
          .from('tool_integrations')
          .select('id, name, type, is_enabled')
        );
        for (const t of tools || []) {
          nodes.push({
            id: t.id,
            type: 'tool',
            label: t.name,
            toolType: t.type,
            enabled: t.is_enabled,
          });
        }

        const { data: workflows } = await escopo(supabase.from('workflows').select('id, name, status'));
        for (const w of workflows || []) {
          nodes.push({ id: w.id, type: 'workflow', label: w.name, status: w.status });
        }

        // Domain-specific entities (from knowledge_entities table)
        const { data: entities } = await escopo(
          supabase
          .from('knowledge_entities')
          .select('id, name, entity_type, metadata')
        );
        for (const e of entities || []) {
          nodes.push({ id: e.id, type: e.entity_type, label: e.name, metadata: e.metadata });
        }

        // Relations
        const { data: relations } = await escopo(
          supabase
          .from('knowledge_relations')
          .select('source_id, target_id, relation_type, strength')
        );
        for (const r of relations || []) {
          edges.push({
            source: r.source_id,
            target: r.target_id,
            label: r.relation_type,
            type: r.relation_type,
            strength: r.strength,
          });
        }

        // Hardcoded relations from system structure
        const { data: steps } = await escopo(
          supabase
          .from('workflow_steps')
          .select('workflow_id, agent_id, name')
        );
        for (const s of steps || []) {
          if (s.agent_id && s.workflow_id) {
            edges.push({
              source: s.agent_id,
              target: s.workflow_id,
              label: s.name || 'step',
              type: 'participates',
            });
          }
        }

        return new Response(JSON.stringify({ nodes, edges }), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      // ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â ACTION: knowledge_health ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â
      if (action === 'knowledge_health') {
        const now = new Date();
        const items: HealthItem[] = [];

        const { data: kbs } = await escopo(
          supabase
          .from('knowledge_bases')
          .select('id, name, updated_at, document_count, chunk_count')
        );
        for (const kb of kbs || []) {
          const daysSinceUpdate = Math.floor(
            (now.getTime() - new Date(kb.updated_at).getTime()) / 86400000,
          );
          let freshness = 'fresh';
          if (daysSinceUpdate > 30) freshness = 'stale';
          else if (daysSinceUpdate > 7) freshness = 'aging';
          items.push({
            id: kb.id,
            type: 'knowledge_base',
            name: kb.name,
            daysSinceUpdate,
            freshness,
            docs: kb.document_count,
            chunks: kb.chunk_count,
          });
        }

        const { data: agents } = await escopo(
          supabase
          .from('agents')
          .select('id, name, updated_at, status')
        );
        for (const a of agents || []) {
          const daysSinceUpdate = Math.floor(
            (now.getTime() - new Date(a.updated_at).getTime()) / 86400000,
          );
          let freshness = 'fresh';
          if (daysSinceUpdate > 14) freshness = 'stale';
          else if (daysSinceUpdate > 3) freshness = 'aging';
          items.push({
            id: a.id,
            type: 'agent',
            name: a.name,
            daysSinceUpdate,
            freshness,
            status: a.status,
          });
        }

        const { count: pendingChunks } = await escopo(
          supabase
          .from('chunks')
          .select('id', { count: 'exact', head: true })
          .eq('embedding_status', 'pending')
        );
        const { count: failedChunks } = await escopo(
          supabase
          .from('chunks')
          .select('id', { count: 'exact', head: true })
          .eq('embedding_status', 'failed')
        );
        const { count: doneChunks } = await escopo(
          supabase
          .from('chunks')
          .select('id', { count: 'exact', head: true })
          .eq('embedding_status', 'done')
        );

        const gaps: string[] = [];
        const { count: docCount } = await escopo(
          supabase
          .from('documents')
          .select('id', { count: 'exact', head: true })
        );
        if (!docCount || docCount === 0) gaps.push('Nenhum documento na base de conhecimento');
        if (!kbs || kbs.length === 0) gaps.push('Nenhuma base de conhecimento criada');

        const { count: toolCount } = await escopo(
          supabase
          .from('tool_integrations')
          .select('id', { count: 'exact', head: true })
        );
        if (!toolCount || toolCount === 0) gaps.push('Nenhuma ferramenta integrada');

        const staleItems = items.filter((i) => i.freshness === 'stale');
        if (staleItems.length > 0)
          gaps.push(`${staleItems.length} itens desatualizados (>14 dias sem mudanÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§a)`);

        return new Response(
          JSON.stringify({
            items,
            chunks: {
              pending: pendingChunks || 0,
              failed: failedChunks || 0,
              done: doneChunks || 0,
            },
            gaps,
            summary: {
              total: items.length,
              fresh: items.filter((i) => i.freshness === 'fresh').length,
              aging: items.filter((i) => i.freshness === 'aging').length,
              stale: items.filter((i) => i.freshness === 'stale').length,
            },
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â ACTION: auto_extract ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â
      if (action === 'auto_extract') {
        const text = body.text as string;
        const extract_type = (body.extract_type as string) || 'entities';

        // Layer 1: Use HF NER for entity extraction (fast, free, precise)
        const hfToken = Deno.env.get('HF_API_TOKEN');
        if (extract_type === 'entities' && hfToken) {
          try {
            const nerResp = await fetchWithTimeout(
              'https://router.huggingface.co/hf-inference/models/dslim/bert-base-NER',
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hfToken}` },
                body: JSON.stringify({ inputs: text.substring(0, 5000) }),
              },
            );
            if (nerResp.ok) {
              const nerEntities = await nerResp.json();
              if (Array.isArray(nerEntities) && nerEntities.length > 0) {
                // Group entities by type and deduplicate
                const grouped: Record<string, Set<string>> = {};
                const typeLabels: Record<string, string> = {
                  PER: 'Pessoa',
                  ORG: 'OrganizaÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o',
                  LOC: 'Local',
                  MISC: 'Outros',
                };
                for (const e of nerEntities) {
                  const type = (e.entity_group || e.entity || '')
                    .replace('B-', '')
                    .replace('I-', '');
                  const label = typeLabels[type] || type;
                  if (!grouped[label]) grouped[label] = new Set();
                  if (e.word && e.word.length > 1 && !e.word.startsWith('##')) {
                    grouped[label].add(e.word.replace(/^#+/, '').trim());
                  }
                }
                const formatted = Object.entries(grouped)
                  .map(([type, names]) => `**${type}:** ${[...names].join(', ')}`)
                  .join('\n');
                const confiaveis = nerEntities
                  .filter((e: { score?: number }) => (e.score ?? 0) > 0.5)
                  .map((e) => e as { word: string; entity_group?: string; score?: number });
                const gravacao = await gravarEntidadesExtraidas(
                  supabase,
                  user.id,
                  workspaceId ?? null,
                  text,
                  extract_type,
                  confiaveis,
                );
                return new Response(
                  JSON.stringify({
                    extracted: formatted || 'Nenhuma entidade encontrada',
                    type: extract_type,
                    method: 'hf_ner',
                    model: 'dslim/bert-base-NER',
                    entities_raw: confiaveis,
                    graph: gravacao,
                    tokens: { total: 0 },
                    cost_usd: 0,
                  }),
                  { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
                );
              }
            }
          } catch (e: unknown) {
            console.error(
              'HF NER failed, falling back to LLM:',
              e instanceof Error ? e.message : e,
            );
          }
        }

        // Layer 2: LLM extraction (for facts, rules, contacts, or NER fallback)
        const extractPrompts: Record<string, string> = {
          entities:
            'Extraia todas as entidades (pessoas, empresas, produtos, locais) do texto. Retorne em formato de lista com tipo e nome.',
          facts:
            'Extraia todos os fatos e informaÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âµes concretas do texto. Retorne como lista de afirmaÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âµes objetivas.',
          rules:
            'Extraia todas as regras de negÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â³cio, polÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â­ticas e procedimentos do texto. Retorne como lista de regras claras.',
          contacts:
            'Extraia todos os contatos (telefones, emails, endereÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§os, nomes) do texto. Retorne de forma estruturada.',
          dates: 'Extraia todas as datas e prazos do texto, com o que cada um se refere.',
          monetary:
            'Extraia todos os valores monetÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¡rios do texto, com a que despesa ou receita se referem.',
          tasks:
            'Extraia todas as tarefas e aÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âµes do texto, com responsÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¡vel e prazo quando houver.',
          risks:
            'Extraia todos os riscos, bloqueios e impedimentos do texto, com o impacto de cada um.',
        };

        const prompt = extractPrompts[extract_type] || extractPrompts.entities;

        const gatewayUrl = `${supabaseUrl}/functions/v1/llm-gateway`;
        const resp = await fetchWithTimeout(gatewayUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabaseKey,
          },
          body: JSON.stringify({
            model: 'google/gemini-2.5-flash',
            // Sem isto o gateway cobra o consumo de outra filiacao, nao a escolhida na tela.
            ...(workspaceId && { workspace_id: workspaceId }),
            messages: [
              {
                role: 'system',
                content: `VocÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âª ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© um especialista em extraÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â£o de informaÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âµes. ${prompt}`,
              },
              { role: 'user', content: text },
            ],
            temperature: 0.2,
            max_tokens: 2000,
          }),
        });
        const result = await resp.json().catch(() => ({}));
        // Falha do LLM nao pode voltar como 200 com o texto do erro no lugar da extracao.
        if (!resp.ok || result.error) {
          console.error('auto_extract: llm-gateway falhou', resp.status, result.error);
          return new Response(JSON.stringify({ error: 'Falha ao consultar o modelo' }), {
            status: resp.ok ? 502 : resp.status,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }
        const gravacao = await gravarEntidadesExtraidas(
          supabase,
          user.id,
          workspaceId ?? null,
          text,
          extract_type,
          result.content ?? null,
        );

        return new Response(
          JSON.stringify({
            extracted: result.content,
            type: extract_type,
            method: 'llm',
            model: 'google/gemini-2.5-flash',
            graph: gravacao,
            tokens: result.tokens,
            cost_usd: result.cost_usd,
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â ACTION: expert_discovery ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â
      if (action === 'expert_discovery') {
        interface Expert {
          id: string;
          name: string;
          emoji: string;
          type: string;
          domains: string[];
          [key: string]: unknown;
        }
        const experts: Expert[] = [];

        const { data: agents } = await escopo(
          supabase
          .from('agents')
          .select('id, name, avatar_emoji, mission, tags, config, status')
        );
        for (const a of agents || []) {
          const config = (a.config || {}) as Record<string, unknown>;
          const domains: string[] = [];
          if (a.tags?.length) domains.push(...a.tags);
          if ((config.rag_knowledge_bases as unknown[])?.length) domains.push('RAG');
          if ((config.tools as unknown[])?.length)
            domains.push(`${(config.tools as unknown[]).length} ferramentas`);
          if ((config.memory_types as unknown[])?.length) domains.push('MemÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â³ria avanÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â§ada');

          experts.push({
            id: a.id,
            name: a.name,
            emoji: a.avatar_emoji,
            type: 'agent',
            mission: a.mission,
            domains,
            status: a.status,
            toolCount: (config.tools as unknown[])?.length || 0,
            hasRAG: !!(config.rag_knowledge_bases as unknown[])?.length,
          });
        }

        const { data: members } = await supabase
          .from('workspace_members')
          .select('id, name, email, role');
        for (const m of members || []) {
          experts.push({
            id: m.id,
            name: m.name || m.email?.split('@')[0] || 'Membro',
            emoji: 'ÃƒÆ’Ã‚Â°Ãƒâ€¦Ã‚Â¸ÃƒÂ¢Ã¢â€šÂ¬Ã‹Å“Ãƒâ€šÃ‚Â¤',
            type: 'human',
            role: m.role,
            domains: [m.role || 'editor'],
          });
        }

        return new Response(JSON.stringify({ experts }), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      // ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â ACTION: brain_sandbox ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â
      if (action === 'brain_sandbox') {
        const query = body.query as string;
        const context_mode = (body.context_mode as string) || 'full';

        let contextParts: string[] = [];

        if (context_mode === 'facts_only' || context_mode === 'full') {
          const { count: agentCount } = await escopo(
            supabase
            .from('agents')
            .select('id', { count: 'exact', head: true })
          );
          const { count: kbCount } = await escopo(
            supabase
            .from('knowledge_bases')
            .select('id', { count: 'exact', head: true })
          );
          contextParts.push(
            `Fatos: ${agentCount || 0} agentes, ${kbCount || 0} bases de conhecimento`,
          );
        }

        if (context_mode === 'rag_only' || context_mode === 'full' || context_mode === 'tiered') {
          // Busca textual pelos termos da pergunta. Antes vinham os 10 primeiros
          // trechos que o banco devolvesse, sem relacao nenhuma com o que foi perguntado.
          const termos = termosDaPergunta(query);
          let chunks: TrechoEmCamadas[] = [];
          if (termos.length) {
            const { data, error: erroBusca } = await escopo(
              supabase
                .from('chunks')
                .select('content, l0_abstract, l1_overview')
                .eq('embedding_status', 'done'),
            )
              .textSearch('bm25_tsvector', termos.join(' | '), { config: 'portuguese' })
              .limit(50);
            if (erroBusca) throw erroBusca;
            chunks = ordenarPorRelevancia(data ?? [], termos).slice(0, 10);
          }
          contextParts.push(
            chunks.length && context_mode === 'tiered'
              ? contextoEmCamadas(chunks)
              : chunks.length
                ? 'RAG:\n' + chunks.map((c) => c.content).join('\n---\n').substring(0, 2000)
                : 'RAG: nenhum trecho da base corresponde a pergunta.',
          );
        }

        if (context_mode === 'no_context') {
          contextParts = ['Sem contexto adicional. Responda apenas com seu conhecimento geral.'];
        }

        const systemPrompt = `VocÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Âª ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â© o Super CÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â©rebro (modo sandbox). Contexto disponÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â­vel:\n${contextParts.join('\n\n')}\n\nResponda a pergunta do usuÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¡rio.`;

        const gatewayUrl = `${supabaseUrl}/functions/v1/llm-gateway`;
        const resp = await fetchWithTimeout(gatewayUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
            apikey: supabaseKey,
          },
          body: JSON.stringify({
            model: 'google/gemini-2.5-flash',
            // Sem isto o gateway cobra o consumo de outra filiacao, nao a escolhida na tela.
            ...(workspaceId && { workspace_id: workspaceId }),
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: query },
            ],
            temperature: 0.3,
            max_tokens: 3000,
            // O gateway grava `usage_records` por `workspace_id` do corpo. Sem ele
            // o consumo do sandbox ficava fora do orcamento do inquilino.
            workspace_id: workspaceId,
          }),
        });
        const result = await resp.json().catch(() => ({}));
        // Falha do LLM nao pode voltar como 200 com o texto do erro no lugar da resposta.
        if (!resp.ok || result.error) {
          console.error('brain_sandbox: llm-gateway falhou', resp.status, result.error);
          return new Response(JSON.stringify({ error: 'Falha ao consultar o modelo' }), {
            status: resp.ok ? 502 : resp.status,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }

        return new Response(
          JSON.stringify({
            response: result.content,
            context_mode,
            context_size: contextParts.join('').length,
            tokens: result.tokens,
            cost_usd: result.cost_usd,
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â ACTION: temporal_events ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â
      if (action === 'temporal_graph') {
        const { data: events } = await escopo(
          supabase
          .from('agent_traces')
          .select('id, created_at, agent_id, event, metadata')
          .order('created_at', { ascending: false })
          .limit(100)
        );

        const { data: agents } = await escopo(supabase.from('agents').select('id, name'));
        const agentMap = Object.fromEntries((agents || []).map((a) => [a.id, a.name]));

        const { data: relations } = await escopo(
          supabase
          .from('knowledge_relations')
          .select(
            '*, source:knowledge_entities!source_id(name, entity_type), target:knowledge_entities!target_id(name, entity_type)',
          )
          .order('created_at', { ascending: false })
          .limit(100)
        );

        return new Response(
          JSON.stringify({
            timeline: (events || []).map((e) => ({
              id: e.id,
              time: e.created_at,
              agent: agentMap[e.agent_id!] || 'Sistema',
              type: e.event,
              info: e.metadata,
            })),
            relations: relations || [],
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â ACTION: entity_resolution ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â
      if (action === 'entity_resolution') {
        const { data: entities } = await escopo(
          supabase
          .from('knowledge_entities')
          .select('*')
          .order('importance_score', { ascending: false })
          .limit(200)
        );

        const conflicts = (entities || [])
          .filter(
            (e, i, arr) =>
              arr.findIndex((t) => t.name === e.name && t.entity_type === e.entity_type) !== i,
          )
          .map((e) => ({ id: e.id, term: e.name, reason: 'Duplicidade de entidade detectada' }));

        const { data: resolutionLogs } = await escopo(
          supabase
          .from('entity_resolution_logs')
          .select('*, primary_entity:knowledge_entities!primary_entity_id(name)')
          .order('created_at', { ascending: false })
          .limit(20)
        );

        return new Response(
          JSON.stringify({
            entities: entities || [],
            resolved_count: (entities || []).length - conflicts.length,
            conflicts,
            logs: resolutionLogs || [],
            total_analyzed: (entities || []).length,
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â ACTION: decay_detection ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â
      if (action === 'decay_detection') {
        const { data: memories } = await escopo(
          supabase
          .from('agent_memories')
          .select('id, content, memory_type, importance, decay_rate, created_at')
          .order('created_at', { ascending: true })
          .limit(200)
        );

        const now = new Date();
        const decayed = (memories || []).map((m) => {
          const createdAt = m.created_at ? new Date(m.created_at) : now;
          const ageInDays = Math.floor((now.getTime() - createdAt.getTime()) / 86400000);
          const baseImportance = Number(m.importance || 0.5);
          const decayRate = Number(m.decay_rate || 0.01);

          // Decay formula: I(t) = I0 * e^(-rt)
          const currentScore = Math.max(
            0,
            baseImportance * Math.exp(-decayRate * (ageInDays / 30)),
          );

          let status: 'active' | 'decaying' | 'forgotten' = 'active';
          if (currentScore < 0.2) status = 'forgotten';
          else if (currentScore < 0.4) status = 'decaying';

          return {
            id: m.id,
            content: m.content,
            type: m.memory_type,
            age: ageInDays,
            original_score: baseImportance,
            current_score: Number(currentScore.toFixed(3)),
            status,
          };
        });

        return new Response(JSON.stringify({ items: decayed }), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      // ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â ACTION: memory_manager ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â
      if (action === 'memory_manager') {
        const { data: memories } = await escopo(
          supabase
          .from('agent_memories')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(100)
        );

        const stats = {
          episodic: memories?.filter((m) => m.memory_type === 'episodic').length || 0,
          semantic: memories?.filter((m) => m.memory_type === 'semantic').length || 0,
          procedural: memories?.filter((m) => m.memory_type === 'procedural').length || 0,
        };

        return new Response(JSON.stringify({ memories: memories || [], stats }), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      // ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â ACTION: stats ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚ÂÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â¢Ãƒâ€šÃ‚Â
      if (action === 'stats') {
        const [agents, kbs, chunks, traces, memories, tools, workflows, entities, relations] =
          await Promise.all([
            escopo(supabase.from('agents').select('id', { count: 'exact', head: true })),
            escopo(supabase.from('knowledge_bases').select('id', { count: 'exact', head: true })),
            escopo(supabase.from('chunks').select('id', { count: 'exact', head: true })),
            escopo(supabase.from('agent_traces').select('id', { count: 'exact', head: true })),
            escopo(supabase.from('agent_memories').select('id', { count: 'exact', head: true })),
            escopo(supabase.from('tool_integrations').select('id', { count: 'exact', head: true })),
            escopo(supabase.from('workflows').select('id', { count: 'exact', head: true })),
            escopo(supabase.from('knowledge_entities').select('id', { count: 'exact', head: true })),
            escopo(supabase.from('knowledge_relations').select('id', { count: 'exact', head: true })),
          ]);

        // Contagem que falhou nao pode aparecer como zero na visao geral.
        const falha = [
          agents,
          kbs,
          chunks,
          traces,
          memories,
          tools,
          workflows,
          entities,
          relations,
        ].find((r) => r.error)?.error;
        if (falha) throw falha;

        const yesterday = new Date(Date.now() - 86400000).toISOString();
        const { count: todayTraces } = await escopo(
          supabase
          .from('agent_traces')
          .select('id', { count: 'exact', head: true })
          .gte('created_at', yesterday)
        );

        const { data: recentMemories } = await escopo(
          supabase
          .from('agent_memories')
          .select('id, memory_type, content, created_at')
          .order('created_at', { ascending: false })
          .limit(5)
        );

        return new Response(
          JSON.stringify({
            agents: agents.count || 0,
            knowledge_bases: kbs.count || 0,
            chunks: chunks.count || 0,
            traces: traces.count || 0,
            memories: memories.count || 0,
            tools: tools.count || 0,
            workflows: workflows.count || 0,
            entities: entities.count || 0,
            relations: relations.count || 0,
            today_traces: todayTraces || 0,
            recent_memories: recentMemories || [],
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      return new Response(JSON.stringify({ error: `Unknown action: ${action}` }), {
        status: 400,
        headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
      });
    } catch (error: unknown) {
      console.error('cerebro-brain error:', error);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500,
        headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
      });
    }
  }),
);
