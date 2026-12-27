import { describe, it, expect } from 'vitest';

describe('Agent Self-Evolution', () => {
  it('builds skillbook prompt from skills', async () => {
    const { buildSkillbookPrompt } = await import('@/services/agentEvolutionService');
    
    const skills = [
      { id: '1', agent_id: 'a1', skill_name: 'web_search', description: 'Search web', pattern: 'Use DuckDuckGo for broad searches', success_count: 8, failure_count: 2, confidence: 0.8, created_at: '', updated_at: '' },
      { id: '2', agent_id: 'a1', skill_name: 'code_review', description: 'Review code', pattern: 'Check types first', success_count: 3, failure_count: 7, confidence: 0.3, created_at: '', updated_at: '' },
    ];
    
    const prompt = buildSkillbookPrompt(skills);
    expect(prompt).toContain('learned_skills');
    expect(prompt).toContain('web_search');
    expect(prompt).not.toContain('code_review'); // Low confidence excluded
  });

  it('returns empty for no skills', async () => {
    const { buildSkillbookPrompt } = await import('@/services/agentEvolutionService');
    expect(buildSkillbookPrompt([])).toBe('');
  });

  it('reflects on traces', async () => {
    const { reflectOnTraces } = await import('@/services/agentEvolutionService');
    const traces = [
      { input: 'search web', output: 'found results', success: true, tools_used: ['web_search', 'summarize'] },
      { input: 'search docs', output: 'found docs', success: true, tools_used: ['web_search', 'extract'] },
      { input: 'calc math', output: 'error: timeout', success: false, tools_used: ['calculator'] },
      { input: 'calc stats', output: 'error: timeout', success: false, tools_used: ['calculator'] },
    ];
    
    const result = await reflectOnTraces('agent1', traces);
    // Só a ferramenta usada 2+ vezes vira lição (summarize e extract aparecem uma vez cada) e
    // só a que falhou 2+ vezes vira padrão de falha.
    expect(result.lessons_learned).toHaveLength(2);
    expect(result.lessons_learned[0]).toMatch(/"web_search" used 2 times/);
    expect(result.lessons_learned[1]).toMatch(/"calculator" used 2 times/);
    expect(result.failure_patterns).toHaveLength(1);
    expect(result.failure_patterns[0]).toMatch(/"calculator" failed 2 times/);
  });

  it('uso ou falha isolada não vira lição nem padrão', async () => {
    const { reflectOnTraces } = await import('@/services/agentEvolutionService');
    const result = await reflectOnTraces('agent1', [
      { input: 'a', output: 'erro', success: false, tools_used: ['calculator', 'web_search'] },
      { input: 'b', output: 'ok', success: true, tools_used: ['calculator'] },
    ]);
    expect(result.lessons_learned).toHaveLength(1);
    expect(result.lessons_learned[0]).toContain('"calculator" used 2 times');
    expect(result.failure_patterns).toEqual([]);
  });
});
