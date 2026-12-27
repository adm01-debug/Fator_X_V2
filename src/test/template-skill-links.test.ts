/**
 * Guard de integridade dos vínculos template ↔ skill.
 *
 * Garante que TODO template departamental encontre skills instaláveis no
 * registry curado e que coletâneas (awesome-lists) nunca subam como vínculo
 * forte. Sem rede: usa o catálogo curado local como registry.
 */
import { describe, expect, it } from 'vitest';
import { AGENT_TEMPLATES } from '@/data/agentTemplates';
import { CURATED_SKILLS } from '@/data/curatedSkills';
import { linkSkillsToTemplate } from '@/services/templateSkillRegistry';
import type { AgentSkillDefinition } from '@/services/skillsRegistryService';

/** Converte o catálogo curado no formato do registry (como vem do banco). */
const registry: AgentSkillDefinition[] = CURATED_SKILLS.map((s, i) => ({
  id: `00000000-0000-4000-9000-${String(i).padStart(12, '0')}`,
  name: s.name,
  slug: s.slug,
  description: s.description,
  version: '1.0.0',
  author: 'Nexus',
  category: s.category,
  tags: s.tags,
  install_count: 0,
  rating: 0,
  skill_config: {},
  is_verified: true,
  is_public: true,
  created_at: new Date(0).toISOString(),
  department: s.department,
  quality_score: s.qualityScore,
}));

/** Coletânea sintética: deve ser penalizada e nunca virar vínculo forte. */
const genericSkill: AgentSkillDefinition = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'awesome ai agents',
  slug: 'awesome-ai-agents',
  description: 'A curated list of awesome AI agent resources',
  version: '1.0.0',
  author: 'github',
  category: 'knowledge',
  tags: ['awesome', 'list', 'ia'],
  install_count: 99999,
  rating: 5,
  skill_config: {},
  is_verified: false,
  is_public: true,
  created_at: new Date(0).toISOString(),
  department: 'ia',
  quality_score: 90,
};

describe('template ↔ skill links', () => {
  it('vincula todos os templates a pelo menos uma skill', () => {
    const semVinculo = AGENT_TEMPLATES.filter(
      (t) => linkSkillsToTemplate(t, registry, 6).length === 0,
    ).map((t) => t.id);

    expect(semVinculo).toEqual([]);
  });

  it('produz apenas vínculos fortes com o catálogo curado', () => {
    for (const template of AGENT_TEMPLATES) {
      const links = linkSkillsToTemplate(template, registry, 4);
      expect(links.some((l) => l.isStrongMatch)).toBe(true);
    }
  });

  /**
   * Para cada template, a melhor skill do catálogo contra a mesma skill vestida de coletânea.
   * Só as duas no registry: com o catálogo inteiro a coletânea nunca entrava no top 6, e as
   * asserções sobre ela não rodavam para nenhum dos templates.
   */
  const pares = AGENT_TEMPLATES.map((template) => {
    const original = linkSkillsToTemplate(template, registry, 1)[0].skill;
    const coletanea = {
      ...original,
      id: genericSkill.id,
      name: `awesome ${original.name}`,
      slug: `awesome-${original.slug}`,
    };
    return {
      id: template.id,
      original,
      links: linkSkillsToTemplate(template, [coletanea, original], 2),
    };
  });

  it('nunca marca coletâneas como vínculo forte', () => {
    for (const { id, original, links } of pares) {
      const forte = links.find((l) => l.skill.id === original.id);
      const generica = links.find((l) => l.skill.id === genericSkill.id);
      expect(forte?.isStrongMatch, id).toBe(true);
      expect(generica, `${id}: a coletânea sumiu e nada seria afirmado`).toBeDefined();
      expect(generica?.isStrongMatch, id).toBe(false);
      expect(generica?.score, `${id}: sem penalidade`).toBeLessThan(forte!.score / 2);
    }
  });

  it('mantém a coletânea fora do topo do ranking', () => {
    for (const { id, original, links } of pares) {
      expect(links.map((l) => l.skill.id), id).toEqual([original.id, genericSkill.id]);
    }
    const comGenerica = [...registry, genericSkill];
    for (const template of AGENT_TEMPLATES) {
      const links = linkSkillsToTemplate(template, comGenerica, 6);
      expect(links[0]?.skill.id).not.toBe(genericSkill.id);
    }
  });

  it('respeita o limite solicitado de vínculos por template', () => {
    for (const template of AGENT_TEMPLATES) {
      expect(linkSkillsToTemplate(template, registry, 3).length).toBeLessThanOrEqual(3);
    }
  });
});
