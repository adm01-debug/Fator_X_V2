/** Leitura do grafo gravado pelo editor e escolha do próximo nó. Sem rede e sem banco. */
import { evaluateExpression } from '../_shared/safe-expression.ts';
import { entradaDoNo, lerItens, lerJson, type Estado, type No } from './nos.ts';

export interface Aresta {
  from: string;
  to: string;
  condition?: string;
  sourceHandle?: string | null;
  label?: unknown;
}

export interface Grafo {
  nodes: No[];
  edges: Aresta[];
  entry_node: string;
}

type Json = Record<string, unknown>;

/** Nomes do editor (`src/components/workflows/nodes`) para os do motor. */
export const NODE_ALIAS: Record<string, string> = {
  condition: 'conditional',
  human_approval: 'hitl_gate',
  output: 'end',
  cron_trigger: 'trigger',
  webhook_trigger: 'trigger',
  start: 'trigger',
  // Etapa criada pelo formulário "Novo workflow": só tem nome.
  executor: 'llm_call',
};

/** `{ id, type, data: { label, config } }` do editor ou `{ id, type, label, config }` antigo. */
function lerNo(bruto: Json): No {
  const data = (bruto.data ?? {}) as Json;
  const tipo = String(bruto.type ?? data.type ?? '');
  const config = { ...((data.config ?? data) as Json), ...((bruto.config ?? {}) as Json) };
  return {
    id: String(bruto.id),
    type: tipo === 'executor' && config.agent_id ? 'agent' : (NODE_ALIAS[tipo] ?? tipo),
    label: String(bruto.label ?? data.label ?? tipo),
    config,
  };
}

export function montarGrafo(config: Json): Grafo {
  const nodes = ((config.nodes ?? []) as Json[]).map(lerNo);
  const ids = new Set(nodes.map((n) => n.id));
  // O editor grava source/target; o motor lia from/to. Aresta para nó apagado não conta.
  const edges = ((config.edges ?? []) as Json[])
    .map((e) => ({
      ...e,
      from: String(e.from ?? e.source ?? ''),
      to: String(e.to ?? e.target ?? ''),
    }))
    .filter((e) => ids.has(e.from) && ids.has(e.to)) as Aresta[];
  const comEntrada = new Set(edges.map((e) => e.to));
  // Sem entrada declarada, começa no gatilho ou no primeiro nó que ninguém aponta. `step_0` só
  // existe no grafo montado a partir de `workflow_steps`.
  const inicio =
    nodes.find((n) => n.type === 'trigger') ?? nodes.find((n) => !comEntrada.has(n.id)) ?? nodes[0];
  return { nodes, edges, entry_node: String(config.entry_node || inicio?.id || '') };
}

/** Workflow sem desenho: as etapas gravadas rodam em sequência. */
export function grafoDasEtapas(etapas: Json[]): Grafo {
  const nodes: No[] = etapas.map((e, i) => ({
    id: `step_${i}`,
    type: e.agent_id ? 'agent' : 'llm_call',
    label: String(e.name ?? `Etapa ${i + 1}`),
    config: { role: e.role, agent_id: e.agent_id },
  }));
  return {
    nodes,
    edges: nodes.slice(1).map((n, i) => ({ from: `step_${i}`, to: n.id })),
    entry_node: nodes[0]?.id ?? '',
  };
}

/** `contains:x`, `length>n` e `default`, escritos na própria aresta. */
function condicaoDaAresta(condicao: string, estado: Estado): boolean {
  const saida = entradaDoNo(estado).toLowerCase();
  const cond = condicao.toLowerCase();
  if (cond.includes('contains:')) return saida.includes(cond.split('contains:')[1].trim());
  if (cond === 'default' || cond === 'else') return true;
  if (cond.startsWith('length>')) return saida.length > (parseInt(cond.split('>')[1]) || 0);
  return false;
}

/** Ramo que a aresta representa: `sim`/`true` ou `nao`/`false`; sem marca, nulo. */
function ramoDaAresta(aresta: Aresta): boolean | null {
  const marca = String(aresta.sourceHandle ?? aresta.label ?? '')
    .trim()
    .toLowerCase();
  if (marca === 'sim' || marca === 'true') return true;
  if (marca === 'nao' || marca === 'não' || marca === 'false') return false;
  return null;
}

/** Próximo nó da condição; '' quando o ramo escolhido não leva a lugar nenhum. */
function desviar(no: No, saidas: Aresta[], estado: Estado): string {
  const expressao = String(no.config.expression ?? '').trim();
  if (expressao) {
    const atalho = /^(contains:|length>)/i.test(expressao);
    const valor = lerJson(entradaDoNo(estado));
    const resultado = atalho
      ? condicaoDaAresta(expressao, estado)
      : !!evaluateExpression(expressao, { input: valor, output: valor, state: estado });
    // Aresta sem marca saindo de condição é o "então".
    return saidas.find((a) => (ramoDaAresta(a) ?? true) === resultado)?.to ?? '';
  }
  const porAresta = saidas.find((a) => a.condition && condicaoDaAresta(a.condition, estado));
  if (porAresta) return porAresta.to;
  if (!saidas.some((a) => a.condition)) throw new Error('escreva a expressão da condição');
  return saidas.find((a) => !a.condition)?.to ?? '';
}

/** Alguém alcança `destino` partindo de `origem`? */
function alcanca(grafo: Grafo, origem: string, destino: string): boolean {
  const vistos = new Set<string>();
  const fila = [origem];
  while (fila.length) {
    const atual = fila.shift() as string;
    if (atual === destino) return true;
    if (vistos.has(atual)) continue;
    vistos.add(atual);
    fila.push(...grafo.edges.filter((e) => e.from === atual).map((e) => e.to));
  }
  return false;
}

const ITENS_POR_LACO = 100;

/**
 * Visita um laço: entrega o próximo item aos nós seguintes ou, esgotada a lista, devolve o que cada
 * volta produziu. Sem aresta de volta desenhada, o corpo é tudo que vem depois do laço.
 */
export function visitarLaco(no: No, grafo: Grafo, estado: Estado): string {
  const saidas = grafo.edges.filter((e) => e.from === no.id);
  const volta = saidas.find((e) => alcanca(grafo, e.to, no.id));
  const corpo = (volta ?? saidas[0])?.to ?? '';
  const chave = `${no.id}_loop`;
  const abertos = (estado._loops ??= []);

  type Laco = { itens: unknown[]; indice: number; resultados: unknown[] };
  let laco = estado[chave] as Laco | undefined;
  if (!abertos.includes(no.id) || !laco) {
    const teto = Math.min(
      ITENS_POR_LACO,
      Math.max(1, Number(no.config.max_iterations) || ITENS_POR_LACO),
    );
    const itens = lerItens(estado, String(no.config.items_path ?? '').trim());
    if (itens.length > teto)
      throw new Error(`a lista tem ${itens.length} itens e o laço aceita ${teto}`);
    laco = { itens, indice: 0, resultados: [] };
    estado[chave] = laco;
    abertos.push(no.id);
  } else {
    // Laço de dentro que terminou no meio do caminho não segura o de fora.
    abertos.splice(abertos.indexOf(no.id) + 1);
    laco.resultados.push(lerJson(entradaDoNo(estado)));
    laco.indice++;
  }

  if (corpo && laco.indice < laco.itens.length) {
    const item = laco.itens[laco.indice];
    estado._output = typeof item === 'string' ? item : JSON.stringify(item);
    // A trava de ciclo conta por volta: quem limita o laço é o tamanho da lista.
    estado._iteration_count = {};
    return corpo;
  }
  abertos.splice(abertos.indexOf(no.id));
  delete estado[chave];
  estado._output = JSON.stringify(laco.resultados);
  return saidas.find((e) => volta && e !== volta && !alcanca(grafo, e.to, no.id))?.to ?? '';
}

export function proximoNo(no: No, grafo: Grafo, estado: Estado): string {
  const saidas = grafo.edges.filter((e) => e.from === no.id);
  const proximo =
    no.type === 'conditional' && saidas.length ? desviar(no, saidas, estado) : saidas[0]?.to;
  // Fim do caminho dentro de um laço volta para ele buscar o próximo item.
  return proximo || estado._loops?.at(-1) || '';
}
