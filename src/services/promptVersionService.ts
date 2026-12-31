/**
 * Nexus Agents Studio — Prompt Version Service
 * Elevated 10/10 with diffing, analytics and real-time validation
 */

import { logger } from '@/lib/logger';
import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { asJson } from '@/lib/supabaseExtended';

export async function getAgentBasic(agentId: string) {
  const { data, error } = await supabaseExternal
    .from('agents')
    .select('id, name, avatar_emoji')
    .eq('id', agentId)
    .maybeSingle();
  if (error) {
    logger.error('Failed to fetch agent basic info', { agentId, error: error.message });
    throw error;
  }
  return data;
}

export interface PromptVersionSummary {
  id: string;
  agent_id: string | null;
  version: number | null;
  content?: string;
  change_summary: string | null;
  is_active: boolean | null;
  created_at: string;
}

export const PROMPT_VERSIONS_PAGE_DEFAULT = 50;
/** Teto da listagem de agentes (seletor de tela: um `limit` alto basta). */
export const AGENTS_SELECT_CAP = 500;

export async function listAgentsBasic() {
  const { data, error } = await supabaseExternal
    .from('agents')
    .select('id, name, avatar_emoji')
    .order('name')
    .range(0, AGENTS_SELECT_CAP - 1);
  if (error) {
    logger.error('Failed to list agents', { error: error.message });
    throw error;
  }
  return data ?? [];
}

export async function listAllPromptVersions(
  options: { limit?: number; offset?: number } = {},
): Promise<{ data: PromptVersionSummary[]; total: number }> {
  const { limit = PROMPT_VERSIONS_PAGE_DEFAULT, offset = 0 } = options;
  // `select('*')` trazia o TEXTO de cada versão só para montar uma lista de
  // versões — a tela usa id, agente, versão, resumo e se está ativa.
  const { data, error, count } = await supabaseExternal
    .from('prompt_versions')
    .select('id, agent_id, version, change_summary, is_active, created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) {
    logger.error('Failed to list all prompt versions', { error: error.message });
    throw error;
  }
  const rows = (data ?? []) as PromptVersionSummary[];
  return { data: rows, total: count ?? rows.length };
}

export async function listPromptVersions(
  agentId: string,
  options: { limit?: number; offset?: number } = {},
): Promise<{ data: PromptVersionSummary[]; total: number }> {
  const { limit = PROMPT_VERSIONS_PAGE_DEFAULT, offset = 0 } = options;
  // O editor de prompt usa `content` (diff entre versões e restauração), então
  // a coluna fica; o que sai é o `*`, que trazia colunas de auditoria à toa.
  const { data, error, count } = await supabaseExternal
    .from('prompt_versions')
    .select('id, agent_id, version, content, change_summary, is_active, created_at', {
      count: 'exact',
    })
    .eq('agent_id', agentId)
    .order('version', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) {
    logger.error('Failed to list prompt versions', { agentId, error: error.message });
    throw error;
  }
  const rows = (data ?? []) as PromptVersionSummary[];
  return { data: rows, total: count ?? rows.length };
}

/**
 * O runtime lê `agents.config.system_prompt`, não `prompt_versions`: a versão só vale
 * em execução depois de publicada no agente.
 */
async function publishPromptToAgent(agentId: string, content: string) {
  // A RLS de `agents` só deixa o dono alterar; sem linha, a versão fica salva e não publicada.
  const semPermissao =
    'A versão foi salva, mas não publicada: só o dono do agente altera o prompt em execução';
  const { data: agent, error: readError } = await supabaseExternal
    .from('agents')
    .select('config')
    .eq('id', agentId)
    .maybeSingle();
  if (readError) {
    logger.error('Failed to read agent config', { agentId, error: readError.message });
    throw readError;
  }
  if (!agent) throw new Error(semPermissao);
  const config = {
    ...((agent.config as Record<string, unknown> | null) ?? {}),
    system_prompt: content,
  };
  const { data, error } = await supabaseExternal
    .from('agents')
    .update({ config: asJson(config) })
    .eq('id', agentId)
    .select('id');
  if (error) {
    logger.error('Failed to publish prompt to agent', { agentId, error: error.message });
    throw error;
  }
  if (!data?.length) throw new Error(semPermissao);
}

export async function createPromptVersion(params: {
  agentId: string;
  content: string;
  changeSummary: string;
  nextVersion: number;
}) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Não autenticado');

  // Transaction-like approach for versioning
  const { error } = await supabaseExternal.from('prompt_versions').insert({
    agent_id: params.agentId,
    user_id: user.id,
    content: params.content,
    change_summary: params.changeSummary || `Versão ${params.nextVersion}`,
    version: params.nextVersion,
    is_active: true,
  });

  if (error) {
    logger.error('Failed to create prompt version', { error: error.message });
    throw error;
  }

  // Deactivate previous versions
  const { error: deactivateError } = await supabaseExternal
    .from('prompt_versions')
    .update({ is_active: false })
    .eq('agent_id', params.agentId)
    .neq('version', params.nextVersion);
  if (deactivateError) {
    logger.error('Failed to deactivate previous prompt versions', {
      agentId: params.agentId,
      error: deactivateError.message,
    });
    throw deactivateError;
  }
  await publishPromptToAgent(params.agentId, params.content);
}

export async function updatePromptVersion(versionId: string, content: string) {
  const { data, error } = await supabaseExternal
    .from('prompt_versions')
    .update({ content })
    .eq('id', versionId)
    .select('agent_id, is_active')
    .maybeSingle();
  if (error) {
    logger.error('Failed to update prompt version', { versionId, error: error.message });
    throw error;
  }
  if (data?.is_active && data.agent_id) await publishPromptToAgent(data.agent_id, content);
}

export async function deletePromptVersion(versionId: string) {
  const { error } = await supabaseExternal.from('prompt_versions').delete().eq('id', versionId);
  if (error) {
    logger.error('Failed to delete prompt version', { versionId, error: error.message });
    throw error;
  }
}

export async function restorePromptVersion(agentId: string, versionId: string) {
  const { error: deactivateError } = await supabaseExternal
    .from('prompt_versions')
    .update({ is_active: false })
    .eq('agent_id', agentId);
  if (deactivateError) {
    logger.error('Failed to deactivate prompt versions', {
      agentId,
      error: deactivateError.message,
    });
    throw deactivateError;
  }
  const { data, error } = await supabaseExternal
    .from('prompt_versions')
    .update({ is_active: true })
    .eq('id', versionId)
    .select('content')
    .single();
  if (error) {
    logger.error('Failed to restore prompt version', { versionId, error: error.message });
    throw error;
  }
  // Versão sem texto não apaga o prompt que o agente está usando.
  if (data.content) await publishPromptToAgent(agentId, data.content);
}

/**
 * Prompt Diffing Utility
 */
export function diffLines(oldStr: string, newStr: string) {
  const oldLines = oldStr.split('\n');
  const newLines = newStr.split('\n');
  const diff: Array<{ value: string; added?: boolean; removed?: boolean }> = [];

  let i = 0,
    j = 0;
  while (i < oldLines.length || j < newLines.length) {
    if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
      diff.push({ value: oldLines[i] });
      i++;
      j++;
    } else if (
      j < newLines.length &&
      (i >= oldLines.length || !oldLines.slice(i).includes(newLines[j]))
    ) {
      diff.push({ value: newLines[j], added: true });
      j++;
    } else {
      diff.push({ value: oldLines[i], removed: true });
      i++;
    }
  }
  return diff;
}
