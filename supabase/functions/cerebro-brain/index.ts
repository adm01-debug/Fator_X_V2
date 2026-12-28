import 'https://deno.land/x/xhr@0.1.0/mod.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  authenticateRequest,
  getCorsHeaders,
  handleCorsPreflight,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
} from '../_shared/mod.ts';
import { parseBody, z } from '../_shared/validation.ts';
import { safeJsonParse } from '../_shared/json.ts';
import { recuperarTrechos, vetorDaPergunta } from '../cerebro-query/recuperacao.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { configDoAgente } from '../_shared/agentConfig.ts';
import {
  contextoEmCamadas,
  forcaDaRelacao,
  ordenarPorRelevancia,
  paresCoocorrentes,
  RELACAO_COOCORRENCIA,
  termosDaPergunta,
} from './logica.ts';

// CORS handled by _shared/cors.ts — dynamic origin whitelist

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
  'knowledge_decay',
  'merge_entities',
] as const;
type CerebroAction = (typeof VALID_ACTIONS)[number];

// Espelha os tipos oferecidos em AutoExtractionTab.tsx: os quatro primeiros eram os únicos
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

const MergeEntitiesSchema = z.object({
  action: z.literal('merge_entities'),
  primary_id: z.string().uuid(),
  merged_ids: z.array(z.string().uuid()).min(1).max(50),
});

const ExpertDiscoverySchema = z
  .object({
    action: z.literal('expert_discovery'),
    /** Assunto procurado; sem ele a lista vem na ordem do cadastro. */
    query: z.string().max(500).optional(),
  })
  .passthrough();

const COM_SCHEMA_PROPRIO: readonly string[] = [
  'auto_extract',
  'brain_sandbox',
  'merge_entities',
  'expert_discovery',
];

const GenericActionSchema = z
  .object({
    action: z.enum(
      VALID_ACTIONS.filter((a) => !COM_SCHEMA_PROPRIO.includes(a)) as unknown as [
        CerebroAction,
        ...CerebroAction[],
      ],
    ),
  })
  .passthrough();

const CerebroBodySchema = z.union([
  AutoExtractSchema,
  BrainSandboxSchema,
  MergeEntitiesSchema,
  ExpertDiscoverySchema,
  GenericActionSchema,
]);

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
  /** Só nas arestas de `knowledge_links`, que carregam força da relação (linha do grafo). */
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

/** Marcadores do BERT-NER em português, para o grafo não guardar 'PER'/'ORG' como tipo. */
const TYPE_LABELS: Record<string, string> = {
  PER: 'Pessoa',
  ORG: 'Organização',
  LOC: 'Local',
  MISC: 'Outros',
};

interface EntidadeExtraida {
  name: string;
  entity_type: string;
}

/**
 * Converte o retorno do extrator (LISTA do NER, texto do LLM ou objeto por tipo) em
 * entidades graváveis no grafo. Devolve lista vazia quando o formato é inesperado:
 * melhor não gravar nada do que gravar lixo em `knowledge_entities`.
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

  // Texto livre do LLM: só extrai pares "**Tipo:** nome" / "Tipo: nome, nome".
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

/** Repassa a recusa do llm-gateway com o status dele; num 200 a tela a mostrava como resultado. */
async function falhaDoModelo(req: Request, resp: Response): Promise<Response> {
  console.error('cerebro-brain: llm-gateway respondeu', resp.status);
  await resp.body?.cancel();
  return new Response(JSON.stringify({ error: 'O modelo não respondeu' }), {
    status: resp.status >= 500 ? 502 : resp.status,
    headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
  });
}

/** Upsert no grafo, contando novas e atualizadas, sem derrubar a resposta em caso de RLS. */
async function gravarEntidadesExtraidas(
  supabase: SupaClient,
  userId: string,
  workspaceId: string | null,
  texto: string,
  extractType: string,
  bruto: unknown,
): Promise<{ novas: number; atualizadas: number; ids: Map<string, string> }> {
  const entidades = entidadesDoExtrator(bruto).slice(0, 50);
  /** Nome em minúsculas → id gravado: é por ele que as relações encontram as pontas. */
  const ids = new Map<string, string>();
  if (!entidades.length) return { novas: 0, atualizadas: 0, ids };

  const { data: existentes, error: erroLeitura } = await supabase
    .from('knowledge_entities')
    .select('id, name, properties')
    .or(doWorkspace(workspaceId))
    .in(
      'name',
      entidades.map((e) => e.name),
    );
  if (erroLeitura) {
    console.error('knowledge_entities: leitura falhou', erroLeitura.message);
    return { novas: 0, atualizadas: 0, ids };
  }

  const porNome = new Map((existentes ?? []).map((e) => [String(e.name).toLowerCase(), e]));
  const agora = new Date().toISOString();
  let novas = 0;
  let atualizadas = 0;

  for (const e of entidades) {
    const atual = porNome.get(e.name.toLowerCase());
    if (atual) {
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
      ids.set(e.name.toLowerCase(), String(atual.id));
      continue;
    }
    const { data: nova, error } = await supabase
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
    if (error || !nova) console.error('knowledge_entities: insert falhou', error?.message);
    else {
      novas += 1;
      ids.set(e.name.toLowerCase(), String(nova.id));
    }
  }
  return { novas, atualizadas, ids };
}

/** Filtro do inquilino; linha antiga sem workspace só chega aqui se a RLS disser que é do usuário. */
const doWorkspace = (workspaceId: string | null) =>
  workspaceId ? `workspace_id.is.null,workspace_id.eq.${workspaceId}` : 'workspace_id.is.null';

const MAX_TEXTO_RELACOES = 12_000;

/** Liga no grafo as entidades citadas na mesma frase; reforça a relação que já existe. */
async function ligarPorCoocorrencia(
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

/**
 * Pergunta ao modelo como as entidades já gravadas se relacionam no texto e grava em
 * `knowledge_relations`. Só entra relação cujas duas pontas são entidades da lista; `strength`
 * fica nulo porque ninguém mediu força. Modelo sem resposta cai em `ligarPorCoocorrencia`; outra falha
 * não derruba a extração: volta zero e vai para o log.
 */
async function extrairRelacoes(
  supabase: SupaClient,
  userId: string,
  workspaceId: string | null,
  texto: string,
  ids: Map<string, string>,
  perguntar: (messages: Array<{ role: string; content: string }>) => Promise<Response>,
): Promise<{ relacoes: number; custo: number }> {
  if (ids.size < 2) return { relacoes: 0, custo: 0 };
  let custo = 0;
  try {
    const pedido = perguntar([
      {
        role: 'system',
        content: `Você liga entidades de um texto. Use SOMENTE as entidades listadas, escritas igual à lista, e SOMENTE relações que o texto afirma. Responda apenas um JSON: [{"origem":"...","relacao":"verbo curto em português","destino":"..."}]. Sem relação no texto, responda [].

ENTIDADES:
${[...ids.keys()].join('\n')}`,
      },
      { role: 'user', content: texto.slice(0, MAX_TEXTO_RELACOES) },
    ]);
    const resp = await pedido.catch((e: unknown) => {
      console.error('knowledge_relations: llm-gateway', e instanceof Error ? e.message : e);
      return null;
    });
    if (!resp?.ok) {
      if (resp) console.error('knowledge_relations: llm-gateway respondeu', resp.status);
      await resp?.body?.cancel();
      // Sem modelo (fora do ar, sem orçamento) o grafo ainda liga quem o texto cita na mesma frase.
      const relacoes = await ligarPorCoocorrencia(supabase, userId, workspaceId, texto, ids);
      return { relacoes, custo };
    }
    const resultado = await resp.json();
    if (typeof resultado.cost_usd === 'number') custo = resultado.cost_usd;
    const lidas = safeJsonParse<unknown>(resultado.content, []);
    const vistas = new Set<string>();
    const linhas: Array<{ source_id: string; target_id: string; relation_type: string }> = [];
    for (const r of Array.isArray(lidas) ? lidas.slice(0, 100) : []) {
      const origem = ids.get(
        String(r?.origem ?? '')
          .trim()
          .toLowerCase(),
      );
      const destino = ids.get(
        String(r?.destino ?? '')
          .trim()
          .toLowerCase(),
      );
      const relacao = String(r?.relacao ?? '')
        .trim()
        .toLowerCase()
        .slice(0, 80);
      const chave = `${origem}|${relacao}|${destino}`;
      if (!origem || !destino || origem === destino || !relacao || vistas.has(chave)) continue;
      vistas.add(chave);
      linhas.push({ source_id: origem, target_id: destino, relation_type: relacao });
    }
    if (!linhas.length) return { relacoes: 0, custo };

    const { data: existentes, error: erroLeitura } = await supabase
      .from('knowledge_relations')
      .select('source_id, target_id, relation_type')
      .in('source_id', [...new Set(linhas.map((l) => l.source_id))]);
    if (erroLeitura) throw new Error(erroLeitura.message);
    const jaGravadas = new Set(
      (existentes ?? []).map((r) => `${r.source_id}|${r.relation_type}|${r.target_id}`),
    );
    const novas = linhas.filter(
      (l) => !jaGravadas.has(`${l.source_id}|${l.relation_type}|${l.target_id}`),
    );
    if (!novas.length) return { relacoes: 0, custo };
    const { error } = await supabase.from('knowledge_relations').insert(
      novas.map((l) => ({
        ...l,
        metadata: { fonte: 'auto_extract' },
        user_id: userId,
        workspace_id: workspaceId,
      })),
    );
    if (error) throw new Error(error.message);
    return { relacoes: novas.length, custo };
  } catch (e) {
    console.error('knowledge_relations: extração falhou', e instanceof Error ? e.message : e);
    return { relacoes: 0, custo };
  }
}

/** `Ação Ltda.` e `acao  ltda` são o mesmo nome. */
function nomeNormalizado(nome: unknown): string {
  return String(nome ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

serve(
  handlerComTelemetria('cerebro-brain', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    try {
      const auth = await authenticateRequest(req);
      if (auth.error) return auth.error;
      const { user, supabase, workspaceId } = auth;
      const authHeader = req.headers.get('Authorization')!;
      const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
      const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY')!;

      const rateResult = checkRateLimit(getRateLimitIdentifier(req, user.id), RATE_LIMITS.heavy);
      if (!rateResult.allowed) return createRateLimitResponse(rateResult, getCorsHeaders(req));

      const parsed = await parseBody(req, CerebroBodySchema);
      if (parsed.error) return parsed.error;
      const body = parsed.data as Record<string, unknown>;
      const action = body.action as CerebroAction;

      const headers = {
        'Content-Type': 'application/json',
        Authorization: authHeader,
        apikey: supabaseKey,
      };
      // Sem isto o gateway cobra o consumo de outra filiação, não a escolhida na tela.
      const doInquilino = workspaceId ? { workspace_id: workspaceId } : {};
      const perguntarRelacoes = (messages: Array<{ role: string; content: string }>) =>
        fetchWithTimeout(`${supabaseUrl}/functions/v1/llm-gateway`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: 'google/gemini-2.5-flash',
            ...doInquilino,
            messages,
            temperature: 0,
            max_tokens: 2000,
          }),
        });

      // ═══ ACTION: knowledge_graph ═══
      if (action === 'knowledge_graph') {
        const nodes: KnowledgeGraphNode[] = [];
        const edges: KnowledgeGraphEdge[] = [];
        // Leitura que falhou não é grafo vazio: a tela precisa saber que não mediu.
        const falhas: string[] = [];
        const conferir = (tabela: string, erro: { message: string } | null) => {
          if (!erro) return;
          console.error(`cerebro-brain: leitura de ${tabela} falhou:`, erro.message);
          falhas.push(tabela);
        };

        // Core entities
        const { data: agents, error: erroAgents } = await supabase
          .from('agents')
          .select('id, name, avatar_emoji, status')
          .or(doWorkspace(workspaceId));
        conferir('agents', erroAgents);
        for (const a of agents || []) {
          nodes.push({
            id: a.id,
            type: 'agent',
            label: a.name,
            emoji: a.avatar_emoji,
            status: a.status,
          });
        }

        const { data: kbs, error: erroKbs } = await supabase
          .from('knowledge_bases')
          .select('id, name, status')
          .or(doWorkspace(workspaceId));
        conferir('knowledge_bases', erroKbs);
        for (const kb of kbs || []) {
          nodes.push({ id: kb.id, type: 'knowledge_base', label: kb.name, status: kb.status });
        }

        const { data: tools, error: erroTools } = await supabase
          .from('tool_integrations')
          .select('id, name, type, is_enabled')
          .or(doWorkspace(workspaceId));
        conferir('tool_integrations', erroTools);
        for (const t of tools || []) {
          nodes.push({
            id: t.id,
            type: 'tool',
            label: t.name,
            toolType: t.type,
            enabled: t.is_enabled,
          });
        }

        const { data: workflows, error: erroWorkflows } = await supabase
          .from('workflows')
          .select('id, name, status')
          .or(doWorkspace(workspaceId));
        conferir('workflows', erroWorkflows);
        for (const w of workflows || []) {
          nodes.push({ id: w.id, type: 'workflow', label: w.name, status: w.status });
        }

        // Domain-specific entities (from knowledge_entities table)
        const { data: entities, error: erroEntities } = await supabase
          .from('knowledge_entities')
          .select('id, name, entity_type, metadata')
          .or(doWorkspace(workspaceId));
        conferir('knowledge_entities', erroEntities);
        for (const e of entities || []) {
          if (e.metadata?.merged_into) continue;
          nodes.push({ id: e.id, type: e.entity_type, label: e.name, metadata: e.metadata });
        }

        // Relations
        const { data: relations, error: erroRelations } = await supabase
          .from('knowledge_relations')
          .select('source_id, target_id, relation_type, strength')
          .or(doWorkspace(workspaceId));
        conferir('knowledge_relations', erroRelations);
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
        const { data: steps, error: erroSteps } = await supabase
          .from('workflow_steps')
          .select('workflow_id, agent_id, name')
          .or(doWorkspace(workspaceId));
        conferir('workflow_steps', erroSteps);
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

        if (falhas.length) {
          return new Response(
            JSON.stringify({ error: 'Não foi possível ler todo o grafo', falhas }),
            {
              status: 502,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }

        return new Response(JSON.stringify({ nodes, edges }), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      // ═══ ACTION: knowledge_health ═══
      if (action === 'knowledge_health') {
        const now = new Date();
        const items: HealthItem[] = [];

        const { data: kbs } = await supabase
          .from('knowledge_bases')
          .select('id, name, updated_at, document_count, chunk_count')
          .or(doWorkspace(workspaceId));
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

        const { data: agents } = await supabase
          .from('agents')
          .select('id, name, updated_at, status')
          .or(doWorkspace(workspaceId));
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

        const { count: pendingChunks } = await supabase
          .from('chunks')
          .select('id', { count: 'exact', head: true })
          .or(doWorkspace(workspaceId))
          .eq('embedding_status', 'pending');
        const { count: failedChunks } = await supabase
          .from('chunks')
          .select('id', { count: 'exact', head: true })
          .or(doWorkspace(workspaceId))
          .eq('embedding_status', 'failed');
        const { count: doneChunks } = await supabase
          .from('chunks')
          .select('id', { count: 'exact', head: true })
          .or(doWorkspace(workspaceId))
          .eq('embedding_status', 'done');

        const gaps: string[] = [];
        const { count: docCount } = await supabase
          .from('documents')
          .select('id', { count: 'exact', head: true })
          .or(doWorkspace(workspaceId));
        if (!docCount || docCount === 0) gaps.push('Nenhum documento na base de conhecimento');
        if (!kbs || kbs.length === 0) gaps.push('Nenhuma base de conhecimento criada');

        const { count: toolCount } = await supabase
          .from('tool_integrations')
          .select('id', { count: 'exact', head: true })
          .or(doWorkspace(workspaceId));
        if (!toolCount || toolCount === 0) gaps.push('Nenhuma ferramenta integrada');

        const staleItems = items.filter((i) => i.freshness === 'stale');
        if (staleItems.length > 0)
          gaps.push(`${staleItems.length} itens desatualizados (>14 dias sem mudança)`);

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

      // ═══ ACTION: auto_extract ═══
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
                  ORG: 'Organização',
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
                const { ids, ...gravacao } = await gravarEntidadesExtraidas(
                  supabase,
                  user.id,
                  workspaceId,
                  text,
                  extract_type,
                  confiaveis,
                );
                const { relacoes, custo } = await extrairRelacoes(
                  supabase,
                  user.id,
                  workspaceId,
                  text,
                  ids,
                  perguntarRelacoes,
                );
                return new Response(
                  JSON.stringify({
                    extracted: formatted || 'Nenhuma entidade encontrada',
                    type: extract_type,
                    method: 'hf_ner',
                    model: 'dslim/bert-base-NER',
                    entities_raw: confiaveis,
                    graph: { ...gravacao, relacoes },
                    tokens: { total: 0 },
                    cost_usd: custo,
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
            'Extraia todos os fatos e informações concretas do texto. Retorne como lista de afirmações objetivas.',
          rules:
            'Extraia todas as regras de negócio, políticas e procedimentos do texto. Retorne como lista de regras claras.',
          contacts:
            'Extraia todos os contatos (telefones, emails, endereços, nomes) do texto. Retorne de forma estruturada.',
          dates: 'Extraia todas as datas e prazos do texto, com o que cada um se refere.',
          monetary:
            'Extraia todos os valores monetários do texto, com a que despesa ou receita se referem.',
          tasks:
            'Extraia todas as tarefas e ações do texto, com responsável e prazo quando houver.',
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
            ...doInquilino,
            messages: [
              {
                role: 'system',
                content: `Você é um especialista em extração de informações. ${prompt}`,
              },
              { role: 'user', content: text },
            ],
            temperature: 0.2,
            max_tokens: 2000,
          }),
        });
        if (!resp.ok) return await falhaDoModelo(req, resp);
        const result = await resp.json();
        const { ids, ...gravacao } = await gravarEntidadesExtraidas(
          supabase,
          user.id,
          workspaceId,
          text,
          extract_type,
          result.content ?? null,
        );
        const { relacoes, custo } = await extrairRelacoes(
          supabase,
          user.id,
          workspaceId,
          text,
          ids,
          perguntarRelacoes,
        );

        return new Response(
          JSON.stringify({
            extracted: result.content,
            type: extract_type,
            method: 'llm',
            model: 'google/gemini-2.5-flash',
            graph: { ...gravacao, relacoes },
            tokens: result.tokens,
            cost_usd: typeof result.cost_usd === 'number' ? result.cost_usd + custo : null,
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // ═══ ACTION: expert_discovery ═══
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

        const { data: agents } = await supabase
          .from('agents')
          .select('id, name, avatar_emoji, mission, tags, config, status')
          .or(doWorkspace(workspaceId));
        const { data: bases } = await supabase
          .from('knowledge_bases')
          .select('id, name')
          .or(doWorkspace(workspaceId));
        const nomeDaBase = new Map((bases ?? []).map((b) => [String(b.id), String(b.name)]));
        /** Assunto por especialista: o que ele declara e as bases que consulta. */
        const assuntos = new Map<string, string>();
        for (const a of agents || []) {
          const config = configDoAgente(a.config);
          const basesDoAgente = ((config.rag_knowledge_bases as string[]) ?? []).flatMap(
            (id) => nomeDaBase.get(String(id)) ?? [],
          );
          assuntos.set(
            a.id,
            nomeNormalizado([a.name, a.mission, ...(a.tags ?? []), ...basesDoAgente].join(' ')),
          );
          const domains: string[] = [];
          if (a.tags?.length) domains.push(...a.tags);
          if ((config.rag_knowledge_bases as unknown[])?.length) domains.push('RAG');
          if ((config.tools as unknown[])?.length)
            domains.push(`${(config.tools as unknown[]).length} ferramentas`);
          if ((config.memory_types as unknown[])?.length) domains.push('Memória avançada');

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
          .select('id, name, email, role')
          .or(doWorkspace(workspaceId));
        for (const m of members || []) {
          experts.push({
            id: m.id,
            name: m.name || m.email?.split('@')[0] || 'Membro',
            emoji: '👤',
            type: 'human',
            role: m.role,
            domains: [m.role || 'editor'],
          });
          assuntos.set(m.id, nomeNormalizado([m.name, m.role].join(' ')));
        }

        // Quantas palavras do assunto cada um cobre; quem não cobre nenhuma sai da lista.
        const termos = nomeNormalizado(body.query)
          .split(' ')
          .filter((t) => t.length > 2);
        const ordenados = termos.length
          ? experts
              .map((e) => {
                const assunto = assuntos.get(e.id) ?? '';
                return { ...e, matches: termos.filter((t) => assunto.includes(t)).length };
              })
              .filter((e) => e.matches > 0)
              .sort((a, b) => b.matches - a.matches)
          : experts;

        return new Response(JSON.stringify({ experts: ordenados }), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      // ═══ ACTION: brain_sandbox ═══
      if (action === 'brain_sandbox') {
        const query = body.query as string;
        const context_mode = (body.context_mode as string) || 'full';

        let contextParts: string[] = [];
        let fontes: Array<{ chunk_id: string; document_title: string | null }> = [];

        if (context_mode === 'facts_only' || context_mode === 'full') {
          const { count: agentCount } = await supabase
            .from('agents')
            .select('id', { count: 'exact', head: true })
            .or(doWorkspace(workspaceId));
          const { count: kbCount } = await supabase
            .from('knowledge_bases')
            .select('id', { count: 'exact', head: true })
            .or(doWorkspace(workspaceId));
          contextParts.push(
            `Fatos: ${agentCount || 0} agentes, ${kbCount || 0} bases de conhecimento`,
          );
        }

        if (context_mode === 'rag_only' || context_mode === 'full' || context_mode === 'tiered') {
          const embedding = await vetorDaPergunta(supabaseUrl, headers, query);
          const achados = await recuperarTrechos(supabase, { pergunta: query, embedding });
          // A RLS libera todos os workspaces do usuário; aqui vale o ativo, como nas outras leituras.
          const { data: camadas, error: erroCamadas } = achados.length
            ? await supabase
                .from('chunks')
                .select('id, l0_abstract, l1_overview')
                .or(doWorkspace(workspaceId))
                .in(
                  'id',
                  achados.map((t) => t.id),
                )
            : { data: [], error: null };
          if (erroCamadas) throw erroCamadas;
          const camadaDe = new Map((camadas ?? []).map((c) => [String(c.id), c]));
          const doAtivo = achados.flatMap((t) => {
            const camada = camadaDe.get(t.id);
            return camada ? [{ ...t, ...camada }] : [];
          });
          // Sem vetor, a busca textual não vem em ordem: quem cobre mais termos vai na frente.
          const trechos = embedding
            ? doAtivo
            : ordenarPorRelevancia(doAtivo, termosDaPergunta(query));
          fontes = trechos.slice(0, 8).map((t) => ({
            chunk_id: t.id,
            document_title: t.document_title ?? null,
          }));
          contextParts.push(
            trechos.length
              ? context_mode === 'tiered'
                ? contextoEmCamadas(trechos.slice(0, 8))
                : 'RAG:\n' +
                  trechos
                    .slice(0, 8)
                    .map((t) => t.content.slice(0, 800))
                    .join('\n---\n')
              : 'RAG: nenhum trecho da base responde a esta pergunta.',
          );
        }

        if (context_mode === 'no_context') {
          contextParts = ['Sem contexto adicional. Responda apenas com seu conhecimento geral.'];
        }

        const systemPrompt = `Você é o Super Cérebro (modo sandbox). Contexto disponível:\n${contextParts.join('\n\n')}\n\nResponda a pergunta do usuário.`;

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
            ...doInquilino,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: query },
            ],
            temperature: 0.3,
            max_tokens: 3000,
          }),
        });
        if (!resp.ok) return await falhaDoModelo(req, resp);
        const result = await resp.json();

        return new Response(
          JSON.stringify({
            response: result.content,
            context_mode,
            context_size: contextParts.join('').length,
            sources: fontes,
            tokens: result.tokens,
            cost_usd: result.cost_usd,
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // ═══ ACTION: temporal_events ═══
      if (action === 'temporal_graph') {
        const { data: events } = await supabase
          .from('agent_traces')
          .select('id, created_at, agent_id, event, metadata')
          .or(doWorkspace(workspaceId))
          .order('created_at', { ascending: false })
          .limit(100);

        const { data: agents } = await supabase
          .from('agents')
          .select('id, name')
          .or(doWorkspace(workspaceId));
        const agentMap = Object.fromEntries((agents || []).map((a) => [a.id, a.name]));

        const { data: relations } = await supabase
          .from('knowledge_relations')
          .select(
            '*, source:knowledge_entities!source_id(name, entity_type), target:knowledge_entities!target_id(name, entity_type)',
          )
          .or(doWorkspace(workspaceId))
          .order('created_at', { ascending: false })
          .limit(100);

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

      // ═══ ACTION: entity_resolution ═══
      if (action === 'entity_resolution') {
        const { data: entities } = await supabase
          .from('knowledge_entities')
          .select('*')
          .or(doWorkspace(workspaceId))
          .order('importance_score', { ascending: false })
          .limit(200);

        const ativas = (entities || []).filter((e) => !e.metadata?.merged_into);
        const primeiras = new Map<string, string>();
        const conflicts: Array<Record<string, string>> = [];
        for (const e of ativas) {
          const chave = `${nomeNormalizado(e.name)}|${nomeNormalizado(e.entity_type)}`;
          const primeira = primeiras.get(chave);
          if (!primeira) primeiras.set(chave, e.id);
          else
            conflicts.push({
              id: e.id,
              // Quem fica, se o usuário mandar `merge_entities`.
              primary_id: primeira,
              term: e.name,
              reason: 'Duplicidade de entidade detectada',
            });
        }

        const { data: resolutionLogs } = await supabase
          .from('entity_resolution_logs')
          .select('*, primary_entity:knowledge_entities!primary_entity_id(name)')
          .or(doWorkspace(workspaceId))
          .order('created_at', { ascending: false })
          .limit(20);

        return new Response(
          JSON.stringify({
            entities: ativas,
            resolved_count: ativas.length - conflicts.length,
            conflicts,
            logs: resolutionLogs || [],
            total_analyzed: ativas.length,
          }),
          { headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        );
      }

      // ═══ ACTION: merge_entities ═══
      // Junta duplicadas: as relações passam para a que fica e as outras saem das listas, marcadas
      // com `merged_into`. Nada é apagado, e cada junção vai para `entity_resolution_logs`.
      if (action === 'merge_entities') {
        const primaryId = body.primary_id as string;
        const mergedIds = [...new Set(body.merged_ids as string[])].filter(
          (id) => id !== primaryId,
        );
        const { data: alvo, error: erroAlvo } = await supabase
          .from('knowledge_entities')
          .select('id, metadata')
          .or(doWorkspace(workspaceId))
          .in('id', [primaryId, ...mergedIds]);
        if (erroAlvo) throw erroAlvo;
        if (!mergedIds.length || alvo?.length !== mergedIds.length + 1) {
          return new Response(JSON.stringify({ error: 'Entidade não encontrada' }), {
            status: 404,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          });
        }

        // Marca primeiro: a RLS filtra a linha alheia sem devolver erro, e só muda de dona a
        // relação de entidade que o usuário pôde mesmo juntar.
        const juntadas: string[] = [];
        for (const id of mergedIds) {
          const metadata = (alvo.find((e) => e.id === id)?.metadata ?? {}) as Record<
            string,
            unknown
          >;
          const { data: marcada, error } = await supabase
            .from('knowledge_entities')
            .update({ metadata: { ...metadata, merged_into: primaryId } })
            .eq('id', id)
            .select('id');
          if (error) throw error;
          if (marcada?.length) juntadas.push(id);
        }
        if (!juntadas.length) {
          return new Response(
            JSON.stringify({ error: 'Você não tem permissão para juntar estas entidades' }),
            {
              status: 403,
              headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
            },
          );
        }
        for (const ponta of ['source_id', 'target_id'] as const) {
          const { error } = await supabase
            .from('knowledge_relations')
            .update({ [ponta]: primaryId, updated_at: new Date().toISOString() })
            .in(ponta, juntadas);
          if (error) throw error;
        }
        const { error: erroLog } = await supabase.from('entity_resolution_logs').insert(
          juntadas.map((id) => ({
            primary_entity_id: primaryId,
            merged_entity_id: id,
            resolution_method: 'manual',
            user_id: user.id,
            workspace_id: workspaceId,
          })),
        );
        if (erroLog) throw erroLog;

        return new Response(JSON.stringify({ merged: juntadas.length, primary_id: primaryId }), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      // ═══ ACTION: decay_detection (e o nome antigo, `knowledge_decay`) ═══
      if (action === 'decay_detection' || action === 'knowledge_decay') {
        const { data: memories } = await supabase
          .from('agent_memories')
          .select('id, content, memory_type, importance, decay_rate, created_at')
          .or(doWorkspace(workspaceId))
          .order('created_at', { ascending: true })
          .limit(200);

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

      // ═══ ACTION: memory_manager ═══
      if (action === 'memory_manager') {
        const { data: memories } = await supabase
          .from('agent_memories')
          .select('*')
          .or(doWorkspace(workspaceId))
          .order('created_at', { ascending: false })
          .limit(100);

        const stats = {
          episodic: memories?.filter((m) => m.memory_type === 'episodic').length || 0,
          semantic: memories?.filter((m) => m.memory_type === 'semantic').length || 0,
          procedural: memories?.filter((m) => m.memory_type === 'procedural').length || 0,
        };

        return new Response(JSON.stringify({ memories: memories || [], stats }), {
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        });
      }

      // ═══ ACTION: stats ═══
      if (action === 'stats') {
        const [agents, kbs, chunks, traces, memories, tools, workflows, entities, relations] =
          await Promise.all([
            supabase
              .from('agents')
              .select('id', { count: 'exact', head: true })
              .or(doWorkspace(workspaceId)),
            supabase
              .from('knowledge_bases')
              .select('id', { count: 'exact', head: true })
              .or(doWorkspace(workspaceId)),
            supabase
              .from('chunks')
              .select('id', { count: 'exact', head: true })
              .or(doWorkspace(workspaceId)),
            supabase
              .from('agent_traces')
              .select('id', { count: 'exact', head: true })
              .or(doWorkspace(workspaceId)),
            supabase
              .from('agent_memories')
              .select('id', { count: 'exact', head: true })
              .or(doWorkspace(workspaceId)),
            supabase
              .from('tool_integrations')
              .select('id', { count: 'exact', head: true })
              .or(doWorkspace(workspaceId)),
            supabase
              .from('workflows')
              .select('id', { count: 'exact', head: true })
              .or(doWorkspace(workspaceId)),
            supabase
              .from('knowledge_entities')
              .select('id', { count: 'exact', head: true })
              .or(doWorkspace(workspaceId)),
            supabase
              .from('knowledge_relations')
              .select('id', { count: 'exact', head: true })
              .or(doWorkspace(workspaceId)),
          ]);

        // Contagem que falhou não pode aparecer como zero na visão geral.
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
        const { count: todayTraces } = await supabase
          .from('agent_traces')
          .select('id', { count: 'exact', head: true })
          .or(doWorkspace(workspaceId))
          .gte('created_at', yesterday);

        const { data: recentMemories } = await supabase
          .from('agent_memories')
          .select('id, memory_type, content, created_at')
          .or(doWorkspace(workspaceId))
          .order('created_at', { ascending: false })
          .limit(5);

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
