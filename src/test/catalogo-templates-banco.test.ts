import { describe, it, expect } from 'vitest';
import { enrichTemplate, type AgentTemplateRaw } from '@/data/agentTemplates';

const linhaDoBanco: AgentTemplateRaw = {
  id: 'uuid-1',
  name: 'Nexus Supervisor',
  description: 'Orquestrador mae que roteia para os squads.',
  icon: '🧠',
  category: 'core',
  tags: ['core', 'supervisor'],
  config: {
    persona: 'coordinator',
    model: 'claude-sonnet-4.6',
    temperature: 0.3,
    system_prompt: 'Voce e o Nexus Supervisor.',
    tools: ['routing_a2a', 'web_search'],
    guardrails: ['input_validation', 'pii_redaction'],
    memory_types: ['short_term', 'shared'],
  },
};

describe('enrichTemplate com linha de agent_templates', () => {
  it('deriva emoji, model, prompt, tools e memory do config aninhado', () => {
    const t = enrichTemplate(linhaDoBanco);
    expect(t.emoji).toBe('🧠');
    expect(t.model).toBe('claude-sonnet-4.6');
    expect(t.prompt).toBe('Voce e o Nexus Supervisor.');
    expect(t.tools).toEqual(['routing_a2a', 'web_search']);
    expect(t.memory).toEqual(['short_term', 'shared']);
    expect(t.type).toBe('coordinator');
  });

  it('preserva os campos de identidade que a galeria filtra', () => {
    const t = enrichTemplate(linhaDoBanco);
    expect(t.name).toBe('Nexus Supervisor');
    expect(t.category).toBe('core');
    expect(t.tags).toContain('supervisor');
  });
});
