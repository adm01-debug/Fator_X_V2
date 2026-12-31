import { describe, it, expect } from 'vitest';
import { runGraph, type StepTrace } from '../../supabase/functions/_shared/workflowGraph';

const no = (id: string, type = 'agent') => ({ id, type });
const eco = async (node: { id: string }, _ctx: unknown, data: unknown) => `${data}>${node.id}`;

describe('runGraph — percurso do agent-workflow-runner', () => {
  const nodes = [no('t', 'trigger'), no('c', 'condition'), no('sim'), no('nao'), no('fim')];
  const edges = [
    { source: 't', target: 'c' },
    { source: 'c', target: 'sim' },
    { source: 'c', target: 'nao', sourceHandle: 'false' },
    { source: 'nao', target: 'fim' },
  ];
  const rodar = async (branch: boolean) => {
    const steps: StepTrace[] = [];
    const output = await runGraph(
      nodes,
      edges,
      'x',
      async (node, ctx, data) => (node.type === 'condition' ? { branch } : eco(node, ctx, data)),
      steps,
    );
    return { output, ids: steps.map((s) => s.node_id) };
  };

  it('condição verdadeira não executa o ramo falso nem o que depende dele', async () => {
    const r = await rodar(true);
    expect(r.ids).toEqual(['t', 'c', 'sim']);
    // o resultado da condição não vira entrada do nó seguinte
    expect(r.output).toBe('x>t>sim');
  });

  it('condição falsa segue só a aresta marcada como falsa', async () => {
    const r = await rodar(false);
    expect(r.ids).toEqual(['t', 'c', 'nao', 'fim']);
  });

  it('ciclo é erro, não nó sumido', async () => {
    await expect(
      runGraph(
        [no('a'), no('b'), no('c')],
        [
          { source: 'a', target: 'b' },
          { source: 'b', target: 'c' },
          { source: 'c', target: 'b' },
        ],
        '',
        eco,
      ),
    ).rejects.toThrow('ciclo');
  });

  it('falha de um nó propaga e preserva o que já rodou', async () => {
    const steps: StepTrace[] = [];
    await expect(
      runGraph(
        [no('a'), no('b')],
        [{ source: 'a', target: 'b' }],
        '',
        async (node) => {
          if (node.id === 'b') throw new Error('quebrou');
          return 'ok';
        },
        steps,
      ),
    ).rejects.toThrow('quebrou');
    expect(steps.map((s) => s.node_id)).toEqual(['a']);
  });
});
