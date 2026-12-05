/**
 * Skill Demand Service — cruza o Registry de skills com os vínculos ativos
 * template ↔ skill para medir a demanda real de cada skill.
 *
 * Leitura apenas: a agregação acontece no cliente porque ambos os conjuntos
 * são pequenos (centenas de linhas) e a política RLS de leitura já permite
 * qualquer usuário autenticado. Evita criar uma RPC só para um COUNT.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';
import {
  buildSkillDemandRows,
  type DemandLinkInput,
  type DemandSkillInput,
  type SkillDemandRow,
} from '@/lib/skills/skillDemand';

/**
 * Teto dos dois conjuntos lidos pela demanda. A agregação (quantos vínculos
 * cada skill recebeu) acontece no cliente — truncar aqui não dá lista parcial,
 * dá **número errado com cara de certo**, então o teto vem sempre acompanhado
 * de `parcial` e a tela diz que a leitura não cobriu o catálogo.
 */
export const SKILL_DEMAND_CAP = 5000;

export interface SkillDemandResult {
  rows: SkillDemandRow[];
  /** true quando o catálogo ou os vínculos passaram do teto: demanda subestimada. */
  parcial: boolean;
  skillsLidas: number;
  vinculosLidos: number;
}

/** Lê catálogo + vínculos e devolve as linhas de demanda já ordenadas. */
export async function fetchSkillDemand(): Promise<SkillDemandResult> {
  const [skillsResult, linksResult] = await Promise.all([
    supabaseExternal
      .from('skill_registry')
      .select(
        'id, name, slug, department, department_confidence, department_source, quality_score, source_repo, description, tags, is_meta_collection',
        { count: 'exact' },
      )
      .order('id')
      .limit(SKILL_DEMAND_CAP),
    supabaseExternal
      .from('template_skill_links')
      .select('skill_id, template_id', { count: 'exact' })
      .is('deleted_at', null)
      .order('skill_id')
      .limit(SKILL_DEMAND_CAP),
  ]);

  if (skillsResult.error) {
    logger.error('fetchSkillDemand: skills failed', { error: skillsResult.error.message });
    throw new Error(skillsResult.error.message);
  }
  if (linksResult.error) {
    logger.error('fetchSkillDemand: links failed', { error: linksResult.error.message });
    throw new Error(linksResult.error.message);
  }

  const skills = (skillsResult.data ?? []) as unknown as DemandSkillInput[];
  const links = (linksResult.data ?? []) as unknown as DemandLinkInput[];
  return {
    rows: buildSkillDemandRows(skills, links),
    parcial:
      (skillsResult.count ?? skills.length) > skills.length ||
      (linksResult.count ?? links.length) > links.length,
    skillsLidas: skills.length,
    vinculosLidos: links.length,
  };
}
