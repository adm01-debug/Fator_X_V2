/**
 * evaluationsService tests — pure function scoring
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: vi.fn(),
    auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) },
    functions: { invoke: vi.fn() },
  },
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

describe('evaluationsService exports', () => {
  it('module exports the documented public surface', async () => {
    const mod = await import('@/services/evaluationsService');
    expect(typeof mod.listEvaluationRuns).toBe('function');
    expect(typeof mod.listEvaluationDatasets).toBe('function');
    expect(typeof mod.listTestCases).toBe('function');
    expect(typeof mod.createEvaluationRun).toBe('function');
    expect(typeof mod.updateEvaluationRun).toBe('function');
    expect(typeof mod.createEvaluationDataset).toBe('function');
    expect(typeof mod.createTestCase).toBe('function');
    expect(typeof mod.deleteTestCase).toBe('function');
    expect(typeof mod.runEvaluation).toBe('function');
    expect(typeof mod.invokeEvalJudge).toBe('function');
    expect(typeof mod.listAgentsForSelect).toBe('function');
  });
});

describe('evaluationsService types', () => {
  it('exports at least 10 functions', async () => {
    const mod = await import('@/services/evaluationsService');
    const fns = Object.values(mod).filter((v) => typeof v === 'function');
    expect(fns.length).toBeGreaterThanOrEqual(10);
  });

  it('CLEARScore and EvalResult types exist in module', async () => {
    const { runEvaluation } = await import('@/services/evaluationsService');
    // Resposta do agente e nota do juiz, na ordem em que o serviço as pede.
    const rede = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ content: 'Prazo de 5 dias', usage: { total_tokens: 100 } }))
      .mockResolvedValueOnce(Response.json({ content: '1.0' }))
      .mockRejectedValueOnce(new Error('rede caiu'));
    vi.stubGlobal('fetch', rede);
    try {
      const caso = { id: 'c1', input: 'prazo?', expected_output: 'Prazo de 5 dias' };
      const { results, clear } = await runEvaluation('ag-1', [caso, { ...caso, id: 'c2' }] as Parameters<
        typeof runEvaluation
      >[1]);

      expect(JSON.parse(rede.mock.calls[0][1].body).messages).toEqual([{ role: 'user', content: 'prazo?' }]);
      expect(results[0]).toMatchObject({
        test_case_id: 'c1',
        actual: 'Prazo de 5 dias',
        tokens_used: 100,
        status: 'pass',
        scores: { llm_judge: 1 },
      });
      // Chamada que caiu conta como reprovada, com o erro à vista, e não some da média.
      expect(results[1]).toMatchObject({ test_case_id: 'c2', actual: 'ERROR', status: 'fail' });
      expect(clear).toMatchObject({ reliability: 50, assurance: 50 });
      expect(clear.overall).toBeGreaterThan(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('recusa do gateway é ERROR, e falha do juiz não derruba a nota do agente', async () => {
    const { runEvaluation } = await import('@/services/evaluationsService');
    const rede = vi
      .fn()
      // Caso 1: o agente acerta e o juiz é recusado.
      .mockResolvedValueOnce(Response.json({ content: 'Prazo de 5 dias', usage: { total_tokens: 100 } }))
      .mockResolvedValueOnce(Response.json({ error: 'cota' }, { status: 429 }))
      // Caso 2: o próprio agente é recusado, com corpo JSON válido.
      .mockResolvedValueOnce(Response.json({ error: 'orçamento' }, { status: 402 }));
    vi.stubGlobal('fetch', rede);
    try {
      const caso = { id: 'c1', input: 'prazo?', expected_output: 'Prazo de 5 dias' };
      const { results, clear } = await runEvaluation('ag-1', [caso, { ...caso, id: 'c2' }] as Parameters<
        typeof runEvaluation
      >[1]);

      expect(results[0]).toMatchObject({ status: 'pass', scores: { llm_judge: null, combined: 1 } });
      expect(results[1]).toMatchObject({ actual: 'ERROR', status: 'fail' });
      expect(clear.assurance).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
