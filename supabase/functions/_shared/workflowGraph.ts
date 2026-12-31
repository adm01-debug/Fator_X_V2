/**
 * Percurso do grafo de `agent_workflows`, sem I/O (importado pela edge e por teste Vitest).
 *
 * - Ciclo é erro: a ordenação topológica antiga descartava em silêncio os nós do ciclo.
 * - `condition` escolhe o ramo: aresta marcada como falsa (`sourceHandle`, `label` ou
 *   `data.branch`) só segue quando a condição é falsa; as demais, só quando é verdadeira.
 * - O resultado da condição não vira dado do nó seguinte: ele recebe o que entrou nela.
 */

export interface GraphNode {
  id: string;
  type: string;
}

export interface GraphEdge {
  source: string;
  target: string;
  sourceHandle?: string | null;
  label?: unknown;
  data?: { branch?: unknown } | null;
}

export interface StepTrace {
  node_id: string;
  type: string;
  output: unknown;
  latency_ms: number;
}

export function topoSort<N extends GraphNode>(nodes: N[], edges: GraphEdge[]): N[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const indeg = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  const adj = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue;
    adj.get(e.source)!.push(e.target);
    indeg.set(e.target, indeg.get(e.target)! + 1);
  }
  const queue = [...indeg].filter(([, d]) => d === 0).map(([id]) => id);
  const order: N[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(byId.get(id)!);
    for (const next of adj.get(id)!) {
      indeg.set(next, indeg.get(next)! - 1);
      if (indeg.get(next) === 0) queue.push(next);
    }
  }
  if (order.length !== byId.size) {
    throw new Error('O workflow tem um ciclo entre nós; remova a ligação de volta.');
  }
  return order;
}

function followsTrueBranch(edge: GraphEdge): boolean {
  const mark = String(edge.data?.branch ?? edge.sourceHandle ?? edge.label ?? '')
    .trim()
    .toLowerCase();
  return !['false', 'falso', 'não', 'nao', 'no'].includes(mark);
}

/**
 * Executa os nós alcançáveis em ordem topológica e devolve o último dado produzido.
 * `steps` é preenchido conforme avança, para quem chama gravar o que rodou até a falha.
 */
export async function runGraph<N extends GraphNode>(
  nodes: N[],
  edges: GraphEdge[],
  input: unknown,
  execute: (node: N, ctx: Record<string, unknown>, data: unknown) => Promise<unknown>,
  steps: StepTrace[] = [],
  hooks: {
    onStart?: (node: N) => Promise<void>;
    onStep?: (step: StepTrace) => Promise<void>;
  } = {},
): Promise<unknown> {
  const order = topoSort(nodes, edges);
  const types = new Map(order.map((n) => [n.id, n.type]));
  const ctx: Record<string, unknown> = { __input: input };
  const executed = new Set<string>();
  let data: unknown = input;

  for (const node of order) {
    const incoming = edges.filter((e) => e.target === node.id && types.has(e.source));
    const reached =
      incoming.length === 0 ||
      incoming.some((e) => {
        if (!executed.has(e.source)) return false;
        if (types.get(e.source) !== 'condition') return true;
        const result = ctx[e.source] as { branch?: boolean } | null;
        return Boolean(result?.branch) === followsTrueBranch(e);
      });
    if (!reached) continue;

    await hooks.onStart?.(node);
    const startedAt = Date.now();
    const output = await execute(node, ctx, data);
    ctx[node.id] = output;
    executed.add(node.id);
    if (node.type !== 'condition') data = output;

    const step = {
      node_id: node.id,
      type: node.type,
      output,
      latency_ms: Date.now() - startedAt,
    };
    steps.push(step);
    await hooks.onStep?.(step);
  }

  return executed.size ? data : null;
}
