/**
 * Agent Self-Evolution Service — Agents that learn from experience
 * Inspired by ACE (kayba-ai) and OpenViking self-evolution
 *
 * Loop: Agent → Environment → Trace → Reflector → SkillManager → Skillbook → Agent
 */

import { supabaseExternal } from '@/integrations/supabase/externalClient';

export interface AgentSkill {
  id: string;
  agent_id: string;
  skill_name: string;
  description: string;
  pattern: string;
  success_count: number;
  failure_count: number;
  confidence: number;
  source_trace_id?: string;
  created_at: string;
  updated_at: string;
}

export interface EvolutionReport {
  agent_id: string;
  total_skills: number;
  avg_confidence: number;
  skills_discovered: AgentSkill[];
  improvements_suggested: string[];
  failure_patterns: string[];
  /** Quantos traces entraram na análise (o que foi lido, não o que existe). */
  traces_analisados: number;
  /** true quando a janela tem mais traces que o teto: o relatório é parcial. */
  parcial: boolean;
}

/**
 * Teto de traces lidos por janela de evolução. É **agregação** — paginar daria
 * contagem de erro errada com cara de certa —, então o teto vem com o sinal
 * `parcial` para a tela poder dizer que o relatório é de uma amostra.
 */
export const TRACES_WINDOW_CAP = 5000;

// Get agent's learned skills (Skillbook)
export async function getSkillbook(
  agentId: string,
  limit = 500,
): Promise<AgentSkill[]> {
  const { data, error } = await supabaseExternal
    .from('agent_skills')
    .select('*')
    .eq('agent_id', agentId)
    .order('confidence', { ascending: false })
    .range(0, limit - 1);
  if (error) throw error;
  return (data ?? []) as AgentSkill[];
}

// Record a skill learned from experience
export async function learnSkill(
  agentId: string,
  skillName: string,
  description: string,
  pattern: string,
  _traceId?: string,
): Promise<AgentSkill> {
  // Etapa 186: escrita atômica na RPC (`learn_agent_skill`). O upsert anterior
  // dependia de um índice único (agent_id, skill_name) que não existia na tabela.
  //
  // A RPC publicada tem 7 parâmetros (`p_workspace_id` e `p_user_id` além dos
  // cinco usados aqui). Chamada com 5, o PostgREST não resolvia a sobrecarga e
  // a skill nunca era gravada — o relatório dizia "aprendida" para nada.
  // Ela preenche workspace/usuário pela linha de `agents` quando a role não é
  // service_role, então os dois vão nulos e a função resolve por dentro.
  const { data, error } = await supabaseExternal.rpc('learn_agent_skill', {
    p_agent_id: agentId,
    p_skill_name: skillName,
    p_description: description,
    p_pattern: pattern,
    p_workspace_id: undefined,
    p_user_id: undefined,
    p_trace_id: _traceId,
  });
  if (error) throw error;
  return data as unknown as AgentSkill;
}

// Update skill confidence after execution
export async function updateSkillOutcome(
  skillId: string,
  success: boolean,
  skillName?: string,
  agentId?: string,
): Promise<void> {
  // Etapa 186: cálculo de confiança no banco (sem ler-e-escrever no cliente, que
  // perdia contagem com duas execuções simultâneas). Sem nome/agente, resolve pela
  // própria linha da habilidade.
  let name = skillName;
  let agent = agentId;
  if (!name || !agent) {
    const { data: skill } = await supabaseExternal
      .from('agent_skills')
      .select('agent_id, skill_name')
      .eq('id', skillId)
      .single();
    if (!skill) return;
    name = name ?? (skill.skill_name as string);
    agent = agent ?? (skill.agent_id as string);
  }
  const { error: outcomeError } = await supabaseExternal.rpc('record_agent_skill_outcome', {
    p_agent_id: agent,
    p_skill_name: name,
    p_success: success,
  });
  if (outcomeError) throw outcomeError;
}

// Self-reflection: analyze traces and generate evolution report
export async function reflectAndEvolve(
  agentId: string,
  windowHours = 24,
): Promise<EvolutionReport> {
  const since = new Date(Date.now() - windowHours * 3600_000).toISOString();

  // A análise só olha `level` e `event`: `select('*')` baixava o prompt e a
  // resposta inteiros de cada trace (as colunas de maior payload) para nada.
  const { data: traces, error: erroTraces, count: totalTraces } = await supabaseExternal
    .from('agent_traces')
    .select('id, level, event, created_at', { count: 'exact' })
    .eq('agent_id', agentId)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .range(0, TRACES_WINDOW_CAP - 1);
  if (erroTraces) throw erroTraces;
  const tracos = (traces ?? []) as Array<{ level: string | null; event: string | null }>;

  const skillsBefore = await getSkillbook(agentId);
  const knownNames = new Set(skillsBefore.map((sk) => sk.skill_name));

  const failurePatterns: string[] = [];
  const improvements: string[] = [];
  const learnedNow: string[] = [];

  for (const t of tracos) {
    if (t.level === 'error') {
      const event = typeof t.event === 'string' ? t.event : '';
      failurePatterns.push(`Error in ${event}: check logs`);
    }
  }

  // Consolida padroes recorrentes de erro em skills concretas. Sem isso o relatorio
  // anunciava "N skill(s) nova(s) aprendida(s)" sem gravar nada em agent_skills.
  const failureCounts = new Map<string, number>();
  for (const t of tracos) {
    if (t.level !== 'error') continue;
    const event = typeof t.event === 'string' && t.event ? t.event : 'unknown';
    failureCounts.set(event, (failureCounts.get(event) ?? 0) + 1);
  }

  for (const [event, count] of failureCounts) {
    if (count < 2) continue; // padrao isolado nao vira skill
    const skillName = `avoid-${event}`.slice(0, 120);
    if (knownNames.has(skillName)) continue;
    try {
      await learnSkill(
        agentId,
        skillName,
        `Erro recorrente em "${event}" (${count} ocorrencias na janela).`,
        `Antes de executar "${event}", valide os pre-requisitos e os dados de entrada.`,
      );
      learnedNow.push(skillName);
      knownNames.add(skillName);
    } catch {
      // falha ao gravar uma skill nao pode derrubar o relatorio inteiro
    }
  }

  const skills = learnedNow.length > 0 ? await getSkillbook(agentId) : skillsBefore;

  if (skills.length === 0) {
    improvements.push(
      traces && traces.length > 0
        ? 'Nenhum padrao de erro repetido o bastante para virar skill'
        : 'Sem traces na janela: habilite tracing detalhado para o agente evoluir',
    );
  }
  const lowConf = skills.filter((s) => s.confidence < 0.5);
  if (lowConf.length > 0) {
    improvements.push(`${lowConf.length} skills with low confidence — review training data`);
  }

  return {
    agent_id: agentId,
    total_skills: skills.length,
    avg_confidence: skills.length
      ? skills.reduce((s, sk) => s + sk.confidence, 0) / skills.length
      : 0,
    skills_discovered:
      learnedNow.length > 0 ? skills.filter((sk) => learnedNow.includes(sk.skill_name)) : skills,
    improvements_suggested: improvements,
    failure_patterns: failurePatterns,
    traces_analisados: tracos.length,
    parcial: (totalTraces ?? tracos.length) > tracos.length,
  };
}

// Build a prompt section from the agent's skillbook
export function buildSkillbookPrompt(skills: AgentSkill[]): string {
  const highConf = skills.filter((s) => s.confidence >= 0.5);
  if (highConf.length === 0) return '';
  const lines = highConf.map(
    (s) => `- ${s.skill_name}: ${s.pattern} (confidence: ${(s.confidence * 100).toFixed(0)}%)`,
  );
  return `<learned_skills>\n${lines.join('\n')}\n</learned_skills>`;
}

// Reflect on execution traces to find patterns
export async function reflectOnTraces(
  _agentId: string,
  traces: Array<{ input: string; output: string; success: boolean; tools_used: string[] }>,
): Promise<{ lessons_learned: string[]; failure_patterns: string[] }> {
  const lessons: string[] = [];
  const failures: string[] = [];

  const toolFreq: Record<string, number> = {};
  const toolFails: Record<string, number> = {};

  for (const t of traces) {
    for (const tool of t.tools_used) {
      toolFreq[tool] = (toolFreq[tool] ?? 0) + 1;
      if (!t.success) toolFails[tool] = (toolFails[tool] ?? 0) + 1;
    }
  }

  for (const [tool, count] of Object.entries(toolFreq)) {
    if (count >= 2) lessons.push(`Tool "${tool}" used ${count} times — consider as a core skill`);
  }
  for (const [tool, count] of Object.entries(toolFails)) {
    if (count >= 2) failures.push(`Tool "${tool}" failed ${count} times — investigate reliability`);
  }

  return { lessons_learned: lessons, failure_patterns: failures };
}

// Prune skills that have very low confidence
export async function pruneWeakSkills(agentId: string, minConfidence = 0.2): Promise<number> {
  const { data, error } = await supabaseExternal
    .from('agent_skills')
    .delete()
    .eq('agent_id', agentId)
    .lt('confidence', minConfidence)
    .select('id');
  if (error) throw error;
  return data?.length ?? 0;
}
