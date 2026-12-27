/**
 * Contexto necessário para simular o prompt final de um agente.
 *
 * Lê o agente e as skills EFETIVAMENTE instaladas (`agent_installed_skills`
 * → `skill_registry`), na mesma forma que o runtime da borda usa em
 * `_shared/skills.ts::loadAgentSkills`. Qualquer divergência aqui tornaria a
 * pré-visualização inútil, então o shape das colunas é idêntico.
 */

import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';
import type { PromptSkill } from '@/lib/promptCompiler';

/** Teto de leitura — igual ao do runtime, para reproduzir o mesmo recorte. */
const INSTALLED_LIMIT = 100;

export interface AgentPromptContext {
  id: string;
  name: string;
  emoji: string;
  mission: string;
  persona: string;
  model: string;
  systemPrompt: string;
  skills: PromptSkill[];
}

export interface AgentOption {
  id: string;
  name: string;
}

/** Lista de agentes para o seletor do simulador. */
export async function fetchAgentOptions(): Promise<AgentOption[]> {
  const { data, error } = await supabaseExternal
    .from('agents')
    .select('id, name')
    .order('name', { ascending: true })
    .limit(200);

  if (error) {
    logger.error('fetchAgentOptions failed', { error: error.message });
    throw new Error(error.message);
  }
  return (data ?? []).map((row) => ({ id: String(row.id), name: String(row.name ?? 'Sem nome') }));
}

function readConfigString(config: unknown, key: string): string {
  if (config === null || typeof config !== 'object' || Array.isArray(config)) return '';
  const value = (config as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : '';
}

/**
 * Carrega agente + skills instaladas.
 *
 * Usa `maybeSingle()`: um id inexistente (ou invisível pela RLS) é estado
 * legítimo da UI, não erro de infraestrutura.
 */
export async function fetchAgentPromptContext(agentId: string): Promise<AgentPromptContext | null> {
  if (!agentId) return null;

  const [agentRes, installedRes] = await Promise.all([
    supabaseExternal
      .from('agents')
      .select('id, name, mission, persona, avatar_emoji, model, config')
      .eq('id', agentId)
      .maybeSingle(),
    supabaseExternal
      .from('agent_installed_skills')
      .select('skill_id')
      .eq('agent_id', agentId)
      .limit(INSTALLED_LIMIT),
  ]);

  if (agentRes.error) {
    logger.error('fetchAgentPromptContext agent failed', { error: agentRes.error.message });
    throw new Error(agentRes.error.message);
  }
  if (installedRes.error) {
    logger.error('fetchAgentPromptContext skills failed', { error: installedRes.error.message });
    throw new Error(installedRes.error.message);
  }
  if (!agentRes.data) return null;

  const agent = agentRes.data;
  // Duas consultas em vez de embed: a única FK de `skill_id` aponta para
  // `skill_registry_old`, que não tem `description` nem `category`.
  const skillIds = (installedRes.data ?? [])
    .map((row) => row.skill_id)
    .filter((id): id is string => Boolean(id));
  const registryRes =
    skillIds.length > 0
      ? await supabaseExternal
          .from('skill_registry')
          .select('id, name, description, category')
          .in('id', skillIds)
          .limit(skillIds.length)
      : { data: [], error: null };
  if (registryRes.error) {
    logger.error('fetchAgentPromptContext registry failed', { error: registryRes.error.message });
    throw new Error(registryRes.error.message);
  }

  const registry = new Map((registryRes.data ?? []).map((s) => [s.id, s] as const));
  const skills: PromptSkill[] = skillIds
    .map((id) => registry.get(id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s?.name))
    .map((s) => ({
      id: s.id ? String(s.id) : undefined,
      name: String(s.name),
      description: s.description ? String(s.description) : undefined,
      category: s.category ? String(s.category) : undefined,
    }));

  return {
    id: String(agent.id),
    name: String(agent.name ?? ''),
    emoji: String(agent.avatar_emoji ?? '🤖'),
    mission: String(agent.mission ?? ''),
    persona: String(agent.persona ?? 'assistant'),
    model: String(agent.model ?? 'google/gemini-2.5-flash'),
    systemPrompt:
      readConfigString(agent.config, 'system_prompt') ||
      readConfigString(agent.config, 'prompt') ||
      String(agent.mission ?? ''),
    skills,
  };
}
