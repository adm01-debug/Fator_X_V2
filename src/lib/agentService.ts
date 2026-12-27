import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import type { Tables, Database } from '@/integrations/supabase/types';
import type { AgentConfig } from '@/types/agentTypes';
import { DEFAULT_AGENT } from '@/data/agentBuilderData';
import { EVENTO_WORKSPACE_ATIVO } from '@/hooks/useCurrentWorkspace';
import type { Json } from '@/integrations/supabase/types';
import { archiveAgent } from '@/services/agentsService';

const ACTIVE_WORKSPACE_KEY = 'nexus.activeWorkspaceId';

let cachedWorkspaceId: string | null = null;

export interface WorkspaceOption {
  id: string;
  name: string;
}

function readStoredWorkspaceId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(ACTIVE_WORKSPACE_KEY);
  } catch {
    return null;
  }
}

function storeWorkspaceId(workspaceId: string) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACTIVE_WORKSPACE_KEY, workspaceId);
  } catch {
    // storage indisponivel (modo privado): o workspace segue valido na sessao
  }
}

/**
 * Workspaces do usuario. A lista e ordenada pelo nome do workspace para que a
 * escolha padrao seja sempre a mesma -- antes vinha do primeiro registro de
 * `workspace_members` sem ORDER BY, o que variava a cada consulta.
 */
export async function listUserWorkspaces(): Promise<WorkspaceOption[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  // workspace-members: uso legitimo — lista TODOS os workspaces do usuario, nao
  // escolhe um. A escolha do ativo continua em `resolveWorkspaceId`.
  const { data, error } = await supabaseExternal
    .from('workspace_members')
    .select('workspace_id, workspaces(id, name)')
    .eq('user_id', user.id);
  if (error) throw error;

  const rows = (data ?? []) as unknown as Array<{
    workspace_id: string;
    workspaces: { id: string; name: string } | null;
  }>;

  return rows
    .map((row) => ({ id: row.workspace_id, name: row.workspaces?.name ?? row.workspace_id }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Troca o workspace ativo. As consultas seguintes passam a usar o novo valor. */
export function setActiveWorkspace(workspaceId: string) {
  cachedWorkspaceId = workspaceId;
  storeWorkspaceId(workspaceId);
  // Quem não usa react-query (a barra lateral) relê por este aviso.
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENTO_WORKSPACE_ATIVO));
}

export async function getWorkspaceId(): Promise<string> {
  const ativo = await resolverWorkspaceAtivo();
  if (!ativo) throw new Error('Workspace not found');
  return ativo;
}

/** `null` = o usuario nao participa de nenhum workspace. */
async function resolverWorkspaceAtivo(): Promise<string | null> {
  if (cachedWorkspaceId) return cachedWorkspaceId;

  const workspaces = await listUserWorkspaces();
  if (workspaces.length === 0) return null;

  const stored = readStoredWorkspaceId();
  const active = workspaces.find((w) => w.id === stored) ?? workspaces[0];

  cachedWorkspaceId = active.id;
  storeWorkspaceId(active.id);
  return active.id;
}

export function clearWorkspaceCache() {
  cachedWorkspaceId = null;
}

export async function listAgents(statusFilter?: string) {
  let query = supabaseExternal.from('agents').select('*').order('updated_at', { ascending: false });
  if (statusFilter && statusFilter !== 'all') {
    query = query.eq('status', statusFilter as Database['public']['Enums']['agent_status']);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export async function cloneAgent(agentRow: Tables<'agents'>) {
  const { id: _id, created_at: _ca, updated_at: _ua, ...rest } = agentRow;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');
  const { data, error } = await supabaseExternal
    .from('agents')
    .insert({
      ...rest,
      // A cópia é de quem copiou: com o dono do original, a RLS recusa a linha.
      user_id: user.id,
      name: `${agentRow.name} (cópia)`,
      status: 'draft' as const,
      version: 1,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data;
}

export async function autoTagAgent(agent: {
  id: string;
  model: string | null;
  config: unknown;
  status: string | null;
  persona: string | null;
  tags: string[] | null;
}) {
  const config = agent.config as Record<string, unknown> | null;
  const tags: string[] = [];
  if (agent.model?.includes('gpt')) tags.push('OpenAI');
  if (agent.model?.includes('gemini')) tags.push('Gemini');
  if (agent.model?.includes('claude')) tags.push('Claude');
  if (config?.tools && Array.isArray(config.tools) && config.tools.length) tags.push('tools');
  if (config?.rag_enabled || config?.knowledge_base) tags.push('RAG');
  if (config?.memory_enabled) tags.push('memory');
  if (agent.status === 'production') tags.push('prod');
  if (agent.persona) tags.push('persona');
  const merged = [...new Set([...(agent.tags ?? []), ...tags])];
  if (merged.length === (agent.tags ?? []).length) {
    return { added: 0 };
  }
  const { error } = await supabaseExternal
    .from('agents')
    .update({ tags: merged })
    .eq('id', agent.id);
  if (error) throw error;
  return { added: merged.length - (agent.tags ?? []).length };
}

export async function getAgent(id: string): Promise<AgentConfig> {
  const { data, error } = await supabaseExternal
    .from('agents')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new Error('Agent not found');

  const config = (data.config || {}) as Record<string, unknown>;
  return {
    ...DEFAULT_AGENT,
    ...config,
    id: data.id,
    name: data.name,
    mission: data.mission || '',
    persona: (data.persona || 'assistant') as AgentConfig['persona'],
    model: (data.model || 'claude-sonnet-4.6') as AgentConfig['model'],
    avatar_emoji: data.avatar_emoji || '🤖',
    reasoning: (data.reasoning || 'react') as AgentConfig['reasoning'],
    status: (data.status || 'draft') as AgentConfig['status'],
    version: data.version || 1,
    tags: data.tags || [],
    created_at: data.created_at ?? undefined,
    updated_at: data.updated_at ?? undefined,
  };
}

export async function saveAgent(agent: AgentConfig): Promise<AgentConfig> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  // Etapa 083 do docs/qa/04-PLANO.md (DATA-02). Aqui havia um `try/catch` que engolia a
  // falha de `getWorkspaceId()` e seguia gravando `workspace_id: null`. O usuario via o
  // toast de sucesso e o agente "existia" sem dono de workspace: colega do mesmo
  // workspace e admin nao o enxergam, ele nao entra em contagem nem cobranca por
  // workspace, e as policies de `agent_traces` resolvem
  // `is_workspace_admin(auth.uid(), a.workspace_id)` como nulo — nem o admin ve o
  // historico. Em multi-inquilino `workspace_id` nao e enriquecimento opcional: e a
  // chave do isolamento. Sem ele a linha nao pertence a ninguem.
  //
  // `getWorkspaceId()` ja lanca quando nao ha workspace, e os outros ~20 chamadores
  // deixam o erro subir. Este era o unico lugar que transformava a falha em nulo.
  const workspaceId = await getWorkspaceId();

  const { id, created_at: _ca, updated_at: _ua, ...configData } = agent;
  const row = {
    ...(id ? { id: id as string } : {}),
    user_id: user.id,
    workspace_id: workspaceId,
    name: agent.name,
    mission: agent.mission,
    persona: agent.persona,
    model: agent.model,
    avatar_emoji: agent.avatar_emoji,
    reasoning: agent.reasoning,
    status: agent.status,
    version: agent.version,
    tags: agent.tags,
    config: configData as unknown as Json,
  };

  if (id) {
    const { error } = await supabaseExternal
      .from('agents')
      .update(row)
      .eq('id', id as string);
    if (error) throw error;
    return { ...agent, id };
  } else {
    const { data, error } = await supabaseExternal
      .from('agents')
      .insert(row)
      .select('id, created_at, updated_at')
      .single();
    if (error) throw error;
    return {
      ...agent,
      id: data!.id,
      created_at: data!.created_at ?? undefined,
      updated_at: data!.updated_at ?? undefined,
    };
  }
}

/**
 * Exclusao de agente e SOFT delete (etapa 193 do docs/qa/04-PLANO.md): arquiva.
 * Antes daqui saia um DELETE de verdade — hard delete de dado do cliente, que
 * nem passa por aprovacao e nao casa com o que a store faz.
 */
export async function deleteAgent(id: string): Promise<void> {
  await archiveAgent(id);
}

export async function duplicateAgent(id: string): Promise<AgentConfig> {
  const original = await getAgent(id);
  const copy = {
    ...original,
    id: undefined,
    name: `${original.name} (cópia)`,
    status: 'draft' as const,
    version: 1,
  };
  return saveAgent(copy);
}

/**
 * `name`, `plan` e `maxAgents` vem `null` quando a linha de `workspaces` nao e
 * legivel (a RLS so a mostra ao dono): quem exibe diz "indisponivel", nao inventa.
 */
export async function getWorkspaceInfo() {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  // Etapa 102 do `docs/qa/04-PLANO.md`: o workspace sai de um resolvedor ordenado. E o
  // ativo, o mesmo em que os servicos gravam e que o seletor troca. So o `role` e lido aqui.
  const workspaceId = await resolverWorkspaceAtivo();
  if (!workspaceId) return null;

  // workspace-members: uso legitimo — le o `role` da linha do workspace ja
  // resolvido por `resolverWorkspaceAtivo`, nao escolhe workspace.
  const { data: member, error: memberError } = await supabaseExternal
    .from('workspace_members')
    .select('role')
    .eq('user_id', user.id)
    .eq('workspace_id', workspaceId)
    .maybeSingle();

  if (memberError) throw memberError;

  const { data: workspace, error: workspaceError } = await supabaseExternal
    .from('workspaces')
    .select('name, plan, max_agents')
    .eq('id', workspaceId)
    .maybeSingle();

  if (workspaceError) throw workspaceError;

  const { count, error: countError } = await supabaseExternal
    .from('agents')
    .select('id', { count: 'exact', head: true })
    .eq('workspace_id', workspaceId);
  if (countError) throw countError;

  return {
    name: workspace?.name ?? null,
    plan: workspace?.plan ?? null,
    maxAgents: workspace?.max_agents ?? null,
    agentCount: count ?? 0,
    role: member?.role ?? null,
    email: user.email || '',
    userName: user.user_metadata?.full_name || user.email?.split('@')[0] || 'Usuário',
  };
}
