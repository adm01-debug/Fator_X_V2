import { describe, expect, it } from 'vitest';
import { AGENT_TEMPLATES, enrichTemplate } from '@/data/agentTemplates';
import { ROTEIROS_DE_VENDA } from '@/data/roteirosDeVenda';
import { agenteDoModelo } from '@/lib/agenteDoModelo';
import { dbRowToAgent } from '@/stores/agentBuilderHelpers';

const modelo = (id: string) => AGENT_TEMPLATES.find((t) => t.id === id)!;

describe('agente criado a partir de um modelo', () => {
  it.each(AGENT_TEMPLATES.map((t) => [t.id, t] as const))(
    '%s: o prompt fica onde as edges leem, sem config dentro de config',
    (_id, t) => {
      const a = agenteDoModelo(t);
      expect(a.system_prompt).toBe(t.config.system_prompt);
      expect(a).not.toHaveProperty('config');
      expect(a.template_id).toBe(t.id);
      expect(a.temperature).toBeGreaterThan(1);
      expect(a.guardrails.length).toBeGreaterThan(0);
      expect(a.tools.every((f) => f.name && f.description)).toBe(true);
    },
  );

  it('gravado e lido de volta pelo construtor, mantém prompt, travas e testes', () => {
    const a = agenteDoModelo(modelo('spec_vendas_closer'));
    const lido = dbRowToAgent({ id: 'x', name: a.name, model: a.model, config: { ...a } });
    expect(lido.system_prompt).toBe(a.system_prompt);
    expect(lido.test_cases).toHaveLength(4);
    expect(lido.human_in_loop).toBe(true);
    expect(lido.reasoning).toBe('react');
  });

  it('normaliza modelo e persona para os valores que o construtor conhece', () => {
    expect(agenteDoModelo(modelo('customer_support')).model).toBe('claude-sonnet-4.6');
    const haiku = AGENT_TEMPLATES.find((t) => t.config.model.includes('haiku'))!;
    expect(agenteDoModelo(haiku).model).toBe('claude-haiku-4.5');
    expect(agenteDoModelo(modelo('spec_vendas_sdr')).persona).toBe('specialist');
  });

  it('modelo do banco: memória, travas e ferramentas saem dos rótulos dele', () => {
    const a = agenteDoModelo(
      enrichTemplate({
        id: 'uuid',
        name: 'Do banco',
        description: 'd',
        icon: '🧾',
        category: 'Vendas & Atendimento',
        tags: [],
        config: {
          persona: 'analyst',
          model: 'gemini-2.5-pro',
          temperature: 0.2,
          system_prompt: 'Prompt do banco',
          tools: ['datahub_query', 'gerador_pdf'],
          guardrails: ['input_validation', 'pii_redaction', 'blocked_topics'],
          memory_types: ['short_term', 'shared'],
        },
      }),
    );
    expect(a.model).toBe('gemini-2.5-pro');
    expect(a.guardrails.map((g) => g.id)).toEqual(['input_injection', 'input_pii']);
    expect(a.tools.map((f) => [f.name, f.enabled])).toEqual([
      ['datahub_query', true],
      ['gerador_pdf', false],
    ]);
    expect([a.memory_shared, a.memory_episodic]).toEqual([true, false]);
  });
});

describe('roteiros de venda', () => {
  const roteiros = Object.entries(ROTEIROS_DE_VENDA);

  it('os sete existem na galeria e chegam completos', () => {
    expect(roteiros).toHaveLength(7);
    for (const [id, r] of roteiros) {
      const cfg = modelo(id)?.config;
      expect(cfg, id).toBeDefined();
      expect(cfg.system_prompt, id).toBe(r.system_prompt);
      expect(
        r.test_cases.some((c) => c.category === 'safety'),
        id,
      ).toBe(true);
      expect(r.human_in_loop_triggers.length, id).toBeGreaterThan(0);
    }
  });

  // Repositório público, e o dono do número é o Promo Gifts.
  it.each(roteiros)('%s: não fixa preço, percentual nem alçada no prompt', (_id, r) => {
    const texto = `${r.system_prompt} ${r.few_shot_examples.map((e) => e.expected_output).join(' ')}`;
    expect(texto).not.toMatch(/R\$\s*\d|\d+\s*%/);
    expect(texto).not.toMatch(/bitrix/i);
  });

  it('o exemplo do qualificador é o JSON que o prompt pede', () => {
    for (const e of ROTEIROS_DE_VENDA.lead_qualifier.few_shot_examples) {
      expect(Object.keys(JSON.parse(e.expected_output))).toEqual([
        'classificacao',
        'nota',
        'bant',
        'justificativa',
        'encaminhar_para',
        'faltando',
      ]);
    }
  });
});
