/**
 * _shared/skills.ts — Injeção determinística de skills instaladas no runtime.
 *
 * Espelha `src/lib/promptCompiler.ts` (buildSkillsSection) para que o prompt
 * executado em produção seja idêntico ao pré-visualizado no Agent Builder.
 *
 * Garantias:
 *  - Sanitização (remove HTML/quebras de linha/controle) → sem prompt injection
 *    estrutural vindo do registry.
 *  - Deduplicação por id/nome e ordenação alfabética → prompt determinístico
 *    (cache-friendly e reprodutível em evals).
 *  - Limite defensivo de 25 skills → evita estouro de janela de contexto.
 *  - Falha suave: qualquer erro de banco retorna o prompt original.
 */

export const MAX_PROMPT_SKILLS = 25;

export interface RuntimeSkill {
  id?: string | null;
  name?: string | null;
  description?: string | null;
  category?: string | null;
}

function sanitizeSkillText(value: string, maxLen: number): string {
  const flat = value
    // Remove tags e caracteres de controle que poderiam quebrar a estrutura.
    .replace(/<[^>]*>/g, ' ')
    // deno-lint-ignore no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (flat.length <= maxLen) return flat;
  return `${flat.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

/** Constrói a seção markdown "## Skills disponíveis" (string vazia se não houver skills). */
export function buildSkillsSection(skills?: RuntimeSkill[] | null): string {
  if (!Array.isArray(skills) || skills.length === 0) return '';

  const seen = new Set<string>();
  const clean: Array<{ name: string; description: string; category: string }> = [];

  for (const skill of skills) {
    if (!skill) continue;
    const name = sanitizeSkillText(String(skill.name ?? ''), 80);
    if (!name) continue;
    const key = String(skill.id ?? name.toLowerCase()).trim();
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push({
      name,
      description: sanitizeSkillText(String(skill.description ?? ''), 160),
      category: sanitizeSkillText(String(skill.category ?? ''), 32),
    });
  }

  if (clean.length === 0) return '';

  clean.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const shown = clean.slice(0, MAX_PROMPT_SKILLS);
  const overflow = clean.length - shown.length;

  const lines = shown.map((s) => {
    const cat = s.category ? ` _(${s.category})_` : '';
    const desc = s.description ? ` — ${s.description}` : '';
    return `- **${s.name}**${cat}${desc}`;
  });

  if (overflow > 0) {
    lines.push(`- _(+${overflow} skill${overflow === 1 ? '' : 's'} adicionais não listadas)_`);
  }

  return ['## Skills disponíveis', '', ...lines].join('\n');
}

/** Anexa a seção de skills ao final de um system prompt, sem duplicar. */
export function appendSkillsToPrompt(systemPrompt: string, skills?: RuntimeSkill[] | null): string {
  const section = buildSkillsSection(skills);
  if (!section) return systemPrompt;
  if (systemPrompt.includes('## Skills disponíveis')) return systemPrompt;
  return `${systemPrompt.trimEnd()}\n\n${section}`;
}

const palavras = (texto: string): Set<string> =>
  new Set(
    texto
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length > 3),
  );

/**
 * Carregamento progressivo no servidor (mesma ideia de `src/services/progressiveSkillLoader.ts`):
 * agente com mais skills do que cabem no prompt leva as que têm a ver com a pergunta. Antes o corte em
 * MAX_PROMPT_SKILLS era por ordem alfabética, e a skill certa podia ficar de fora pelo nome.
 * Nome conta em dobro; empate mantém a ordem recebida. Cabendo todas, nada muda.
 */
export function selecionarSkillsParaTarefa(
  skills: RuntimeSkill[],
  tarefa: string,
  limite = MAX_PROMPT_SKILLS,
): RuntimeSkill[] {
  if (skills.length <= limite) return skills;
  const alvo = palavras(tarefa);
  const pontos = (skill: RuntimeSkill): number => {
    const doNome = [...palavras(String(skill.name ?? ''))].filter((p) => alvo.has(p)).length;
    const daDescricao = [...palavras(String(skill.description ?? ''))].filter((p) =>
      alvo.has(p),
    ).length;
    return doNome * 2 + daDescricao;
  };
  return skills
    .map((skill, ordem) => ({ skill, ordem, pontos: pontos(skill) }))
    .sort((a, b) => b.pontos - a.pontos || a.ordem - b.ordem)
    .slice(0, limite)
    .map((s) => s.skill);
}

/**
 * Carrega as skills instaladas de um agente. Nunca lança: em caso de erro,
 * registra e retorna lista vazia para que a execução do agente continue.
 *
 * Duas leituras em vez do embed `skill_registry(*)`: não há FK entre as duas tabelas, o PostgREST
 * recusava a consulta inteira (PGRST200) e o agente rodava sem nenhuma skill, sem aviso.
 */
export async function loadAgentSkills(
  // deno-lint-ignore no-explicit-any -- cliente Supabase tipado dinamicamente na borda.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supa: any,
  agentId: string,
): Promise<RuntimeSkill[]> {
  if (!agentId) return [];
  try {
    const { data: instaladas, error: erroInstaladas } = await supa
      .from('agent_installed_skills')
      .select('skill_id')
      .eq('agent_id', agentId)
      .limit(100);
    if (erroInstaladas) throw erroInstaladas;
    const ids = (Array.isArray(instaladas) ? instaladas : [])
      .map((row: { skill_id?: string | null }) => row?.skill_id)
      .filter((id): id is string => Boolean(id));
    if (ids.length === 0) return [];

    const { data, error } = await supa
      .from('skill_registry')
      .select('id, name, description, category')
      .in('id', ids);
    if (error) throw error;
    return (Array.isArray(data) ? data : []).filter((s: RuntimeSkill) => Boolean(s?.name));
  } catch (err) {
    const motivo = (err as { message?: string } | null)?.message ?? String(err);
    console.error(`[skills] skills do agente ${agentId} não carregadas:`, motivo);
    return [];
  }
}

/**
 * Conta quantas skills foram efetivamente injetadas no prompt (pós-sanitização,
 * deduplicação e corte em MAX_PROMPT_SKILLS). É a fonte da verdade exibida na UI:
 * evita divergência entre "selecionadas" e "realmente listadas no prompt".
 */
export function countInjectedSkills(skills?: RuntimeSkill[] | null): number {
  const section = buildSkillsSection(skills);
  if (!section) return 0;
  return section.split('\n').filter((line) => line.startsWith('- **')).length;
}

/**
 * Etapa 187 — seção do skillbook (habilidades que o agente aprendeu com execuções reais).
 *
 * Precedência deliberada: as skills **instaladas pelo usuário** vêm primeiro no prompt
 * (`## Skills disponíveis`), e o skillbook vai depois, com teto próprio de 8 linhas
 * (`read_skillbook`). Assim uma habilidade aprendida pela máquina nunca desloca uma skill
 * que o usuário escolheu, e o total injetado nunca passa de MAX_PROMPT_SKILLS.
 */
export const MAX_SKILLBOOK_LINES = 8;
export const SKILLBOOK_MIN_CONFIDENCE = 0.5;

export interface SkillbookEntry {
  skill_name?: string | null;
  pattern?: string | null;
  description?: string | null;
  confidence?: number | string | null;
}

export function buildSkillbookSection(entries?: SkillbookEntry[] | null): string {
  if (!Array.isArray(entries) || entries.length === 0) return '';

  const lines: string[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!entry) continue;
    const name = sanitizeSkillText(String(entry.skill_name ?? ''), 80);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const pattern = sanitizeSkillText(String(entry.pattern ?? entry.description ?? ''), 200);
    const confidence = Number(entry.confidence ?? 0);
    const pct = Number.isFinite(confidence) ? `${Math.round(confidence * 100)}%` : '—';
    lines.push(`- **${name}** — ${pattern || 'sem padrão registrado'} _(confiança ${pct})_`);
    if (lines.length >= MAX_SKILLBOOK_LINES) break;
  }

  if (lines.length === 0) return '';
  return ['## Habilidades aprendidas', '', ...lines].join('\n');
}

/** Carrega o skillbook do agente. Falha suave: qualquer erro devolve lista vazia. */
export async function loadAgentSkillbook(
  // deno-lint-ignore no-explicit-any -- cliente Supabase tipado dinamicamente na borda.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supa: any,
  agentId: string,
): Promise<SkillbookEntry[]> {
  if (!agentId) return [];
  try {
    const { data, error } = await supa.rpc('read_skillbook', {
      p_agent_id: agentId,
      p_min_confidence: SKILLBOOK_MIN_CONFIDENCE,
      p_limit: MAX_SKILLBOOK_LINES,
    });
    if (error || !Array.isArray(data)) return [];
    return data as SkillbookEntry[];
  } catch {
    return [];
  }
}

/** Anexa skills instaladas + skillbook ao system prompt, nessa ordem e sem duplicar. */
export function appendSkillsAndSkillbookToPrompt(
  systemPrompt: string,
  skills?: RuntimeSkill[] | null,
  skillbook?: SkillbookEntry[] | null,
): string {
  const installed = Math.min(Array.isArray(skills) ? skills.length : 0, MAX_PROMPT_SKILLS);
  const available = Math.max(0, MAX_PROMPT_SKILLS - installed);
  const book = buildSkillbookSection(skillbook);
  const withSkills = appendSkillsToPrompt(systemPrompt, skills);
  if (!book || available === 0 || systemPrompt.includes('## Habilidades aprendidas')) {
    return withSkills;
  }
  const trimmed = book
    .split('\n')
    .filter((line) => line.startsWith('- ') || line.startsWith('##'))
    .slice(0, available + 1)
    .join('\n');
  return `${withSkills.trimEnd()}\n\n${trimmed}`;
}

/**
 * Etapa 186 — registra no skillbook o resultado de uma execução, para cada habilidade que
 * estava no prompt. Chamado no fim da execução, **em linha** (sem nova edge call),
 * e nunca lança: uma falha aqui não pode derrubar a resposta do agente.
 *
 * Passe as duas listas (`[...skills, ...skillbook]`): a confiança mora em `agent_skills`, que só tem
 * as habilidades APRENDIDAS. Só com as instaladas, nenhuma linha casava e a confiança não mudava.
 *
 * Sucesso só é registrado quando houve skills no prompt e a execução terminou bem —
 * contar execução sem skill como "sucesso" inflaria a confiança de habilidade não usada.
 */
export async function recordSkillUsageOutcome(
  // deno-lint-ignore no-explicit-any -- cliente Supabase tipado dinamicamente na borda.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supa: any,
  agentId: string,
  skills: Array<RuntimeSkill | SkillbookEntry> | null | undefined,
  success: boolean,
): Promise<number> {
  if (!agentId || !Array.isArray(skills) || skills.length === 0) return 0;
  const nomeDe = (s: RuntimeSkill & SkillbookEntry) => String(s?.name ?? s?.skill_name ?? '').trim();
  const names = Array.from(
    new Set(skills.map(nomeDe).filter((name) => name.length > 0)),
  ).slice(0, MAX_PROMPT_SKILLS);
  if (names.length === 0) return 0;

  let updated = 0;
  for (const name of names) {
    try {
      const { error } = await supa.rpc('record_agent_skill_outcome', {
        p_agent_id: agentId,
        p_skill_name: name,
        p_success: success,
      });
      if (!error) updated++;
    } catch {
      // Falha suave por skill: as demais continuam sendo contabilizadas.
    }
  }
  return updated;
}
