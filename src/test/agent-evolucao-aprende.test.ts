import { describe, it, expect, vi, beforeEach } from 'vitest';

const upserts: Array<Record<string, unknown>> = [];
let skillbook: Array<Record<string, unknown>> = [];

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: () => ({
      select: () => ({
        eq: (col: string, val: unknown) => ({
          gte: () => ({
            order: () => ({
              range: () => Promise.resolve({ data: traces, error: null, count: traces.length }),
            }),
          }),
          order: () => ({
            range: () =>
              Promise.resolve({
                data: col === 'agent_id' ? skillbook : [],
                error: null,
                count: skillbook.length,
              }),
          }),
          single: () => Promise.resolve({ data: null, error: null }),
          _val: val,
        }),
      }),
      upsert: (row: Record<string, unknown>) => {
        upserts.push(row);
        skillbook = [...skillbook, row];
        return {
          select: () => ({ single: () => Promise.resolve({ data: row, error: null }) }),
        };
      },
      update: () => ({ eq: () => Promise.resolve({ error: null }) }),
    }),
    // Etapa 186: `learnSkill` grava pela RPC `learn_agent_skill` (escrita atômica).
    rpc: (fn: string, args: Record<string, unknown>) => {
      if (fn === 'learn_agent_skill') {
        const row = {
          agent_id: args.p_agent_id,
          skill_name: args.p_skill_name,
          description: args.p_description,
          pattern: args.p_pattern,
        };
        upserts.push(row);
        skillbook = [...skillbook, row];
        return Promise.resolve({ data: row, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
  },
}));

let traces: Array<Record<string, unknown>> = [];

describe('reflectAndEvolve grava o que aprende', () => {
  beforeEach(() => {
    upserts.length = 0;
    skillbook = [];
    traces = [];
  });

  it('nao grava nada quando nao ha padrao repetido', async () => {
    traces = [{ level: 'error', event: 'timeout' }];
    const { reflectAndEvolve } = await import('@/services/agentEvolutionService');
    await reflectAndEvolve('agent-1', 24);
    expect(upserts).toHaveLength(0);
  });

  it('converte erro repetido em skill persistida', async () => {
    traces = [
      { level: 'error', event: 'rate_limit' },
      { level: 'error', event: 'rate_limit' },
      { level: 'error', event: 'rate_limit' },
    ];
    const { reflectAndEvolve } = await import('@/services/agentEvolutionService');
    await reflectAndEvolve('agent-1', 24);
    expect(upserts).toHaveLength(1);
    expect(upserts[0]).toMatchObject({ agent_id: 'agent-1', skill_name: 'avoid-rate_limit' });
  });

  it('nao duplica skill que o agente ja possui', async () => {
    skillbook = [{ agent_id: 'agent-1', skill_name: 'avoid-rate_limit', confidence: 0.6 }];
    traces = [
      { level: 'error', event: 'rate_limit' },
      { level: 'error', event: 'rate_limit' },
    ];
    const { reflectAndEvolve } = await import('@/services/agentEvolutionService');
    await reflectAndEvolve('agent-1', 24);
    expect(upserts).toHaveLength(0);
  });

  it('nao anuncia como novas as skills que ja existiam', async () => {
    skillbook = [{ agent_id: 'agent-1', skill_name: 'avoid-rate_limit', confidence: 0.6 }];
    const { reflectAndEvolve } = await import('@/services/agentEvolutionService');
    const report = await reflectAndEvolve('agent-1', 24);
    expect(report.total_skills).toBe(1);
    expect(report.skills_discovered).toEqual([]);
  });
});
