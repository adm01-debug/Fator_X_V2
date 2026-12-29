/**
 * Retrato forense: uma linha em `forensic_snapshots` por decisão do agente, encadeada por SHA-256.
 *
 * É a fonte de `/security/forensic-snapshots` e do replay. O encadeamento é
 * `sha256(previous_hash:input_hash:output_hash:decision_rationale)`, começando em `genesis`.
 * Sem import externo de propósito: a edge e o teste Vitest carregam este mesmo arquivo.
 */

export const HASH_INICIAL = 'genesis';
/** O retrato prova a decisão; o conteúdo integral continua em `workflow_runs`. */
const TETO_TEXTO = 4_000;
/** `agent_id` é uuid no banco: um id de rascunho do editor faria a linha inteira ser recusada. */
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export interface Decisao {
  /** `llm_inference`, `tool_call`, `approval_request`, `workflow_step`… */
  tipo: string;
  motivo: string;
  antes: unknown;
  depois: unknown;
  agentId?: string | null;
  metadata?: Record<string, unknown>;
}

export interface RetratoGravado {
  step_index: number;
  state_before: unknown;
  state_after: unknown;
  decision_rationale: string | null;
  input_hash: string | null;
  output_hash: string | null;
  chain_hash: string | null;
  previous_hash: string | null;
}

/** O pedaço do cliente Supabase que o gravador usa; o tipo inteiro do SDK estoura o TS2589. */
export interface BancoDoRetrato {
  from(tabela: 'forensic_snapshots'): ConsultaDoRetrato;
}

/** O que o gravador envia; os campos JSON sao `unknown` porque ja foram serializados. */
export interface LinhaDoRetrato extends Record<string, unknown> {
  workspace_id: string | null;
  execution_id: string;
  agent_id: string | null;
  step_index: number;
  decision_type: string;
  state_before: unknown;
  state_after: unknown;
  decision_rationale: string;
  input_hash: string;
  output_hash: string;
  chain_hash: string;
  previous_hash: string | null;
  metadata: unknown;
}

/** O encadeamento que o gravador usa, reduzido ao que ele realmente chama. */
export interface ConsultaDoRetrato {
  insert(linha: LinhaDoRetrato): Promise<{ error: { message: string } | null }>;
  select(colunas: string): FiltroDoRetrato;
}

/**
 * `.eq().order().limit()` da leitura que retoma a cadeia. Os elos sao opcionais
 * porque os testes fornecem atalhos; o gravador so encadeia o caminho completo.
 */
export interface FiltroDoRetrato {
  eq?(coluna: string, valor: string): FiltroDoRetrato;
  order?(coluna: string, opcoes: { ascending: boolean }): FiltroDoRetrato;
  limit(n: number): Promise<{
    data: Array<{ step_index: number; chain_hash: string | null }> | null;
    error: { message: string } | null;
  }>;
}

/** O cliente do banco aceita qualquer encadeamento que caiba em `ConsultaDoRetrato`. */
export type BancoCompativel = {
  from(tabela: 'forensic_snapshots'): ConsultaDoRetrato;
};

export interface ContextoDoRetrato {
  /** Cliente de serviço: a tabela não tem policy de INSERT para o usuário. */
  banco: BancoDoRetrato;
  executionId: string;
  workspaceId: string;
  /** Tira segredo e dado pessoal antes do hash (na edge, `redactPIIFromObject`). */
  limpar: (valor: unknown) => unknown;
}

/** JSON com as chaves em ordem em todos os níveis: o `jsonb` não preserva a ordem gravada. */
export function canonicalizar(valor: unknown): string {
  if (valor === null || typeof valor !== 'object') return JSON.stringify(valor) ?? 'null';
  if (Array.isArray(valor)) return `[${valor.map(canonicalizar).join(',')}]`;
  const pares = Object.entries(valor as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${JSON.stringify(k)}:${canonicalizar(v)}`);
  return `{${pares.join(',')}}`;
}

export async function sha256(texto: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashes(antes: unknown, depois: unknown, motivo: string, anterior: string) {
  const entrada = await sha256(canonicalizar(antes));
  const saida = await sha256(canonicalizar(depois));
  return { entrada, saida, cadeia: await sha256(`${anterior}:${entrada}:${saida}:${motivo}`) };
}

/** Texto como o Postgres o devolve: sem NUL nem surrogate solto (o `jsonb` recusa) e com teto. */
function texto(valor: string): string {
  const limpo = valor
    .split('\u0000')
    .join('')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
  if (limpo.length <= TETO_TEXTO) return limpo;
  // Cortar no meio de um par deixaria um surrogate solto de novo.
  const corte = limpo.slice(0, TETO_TEXTO).replace(/[\uD800-\uDBFF]$/, '');
  return `${corte}… [${limpo.length} caracteres]`;
}

function encurtar(valor: unknown): unknown {
  if (typeof valor === 'string') return texto(valor);
  if (Array.isArray(valor)) return valor.map(encurtar);
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(
      Object.entries(valor as Record<string, unknown>).map(([k, v]) => [texto(k), encurtar(v)]),
    );
  }
  return valor;
}

/**
 * Devolve a função que grava uma decisão por vez, na ordem em que aconteceram.
 * Retomada de execução continua a cadeia do último passo gravado. Falha de gravação vai para o
 * log e nunca interrompe quem chamou.
 */
export function abrirRetrato(ctx: ContextoDoRetrato): (d: Decisao) => Promise<void> {
  let ultimo: { passo: number; hash: string } | null = null;

  const retomar = async (): Promise<{ passo: number; hash: string }> => {
    const leitura = ctx.banco.from('forensic_snapshots').select('step_index, chain_hash');
    const filtrada =
      leitura.eq?.('execution_id', ctx.executionId) ??
      leitura;
    const ordenada = filtrada.order?.('step_index', { ascending: false }) ?? filtrada;
    const { data, error } = await ordenada.limit(1);
    if (error) throw new Error(error.message);
    const linha = (data as Array<{ step_index: number; chain_hash: string | null }> | null)?.[0];
    return linha
      ? { passo: linha.step_index, hash: linha.chain_hash ?? HASH_INICIAL }
      : { passo: -1, hash: HASH_INICIAL };
  };

  return async (d) => {
    try {
      ultimo ??= await retomar();
      // Ida e volta por JSON: o hash tem de sair do que o banco vai guardar (data vira texto).
      const preparar = (v: unknown) =>
        encurtar(ctx.limpar(JSON.parse(JSON.stringify(v ?? null)) as unknown));
      const antes = preparar(d.antes);
      const depois = preparar(d.depois);
      const motivo = String(encurtar(ctx.limpar(d.motivo)));
      const passo = ultimo.passo + 1;
      const h = await hashes(antes, depois, motivo, ultimo.hash);
      const { error } = await ctx.banco.from('forensic_snapshots').insert({
        workspace_id: ctx.workspaceId,
        execution_id: ctx.executionId,
        agent_id: UUID.test(d.agentId ?? '') ? (d.agentId ?? null) : null,
        step_index: passo,
        decision_type: d.tipo,
        state_before: antes,
        state_after: depois,
        decision_rationale: motivo,
        input_hash: h.entrada,
        output_hash: h.saida,
        chain_hash: h.cadeia,
        previous_hash: ultimo?.hash ?? null,
        metadata: preparar(d.metadata ?? {}),
      });
      if (error) throw new Error(error.message);
      ultimo = { passo, hash: h.cadeia };
    } catch (e) {
      console.error('retrato forense não gravado', e instanceof Error ? e.message : String(e));
    }
  };
}

/** Refaz os hashes a partir do conteúdo: acusa linha alterada, trocada de ordem ou removida. */
export async function verificarCadeia(
  retratos: RetratoGravado[],
): Promise<{ integra: boolean; quebradaEm: number | null }> {
  let anterior = HASH_INICIAL;
  const emOrdem = [...retratos].sort((a, b) => a.step_index - b.step_index);
  for (const [i, r] of emOrdem.entries()) {
    const h = await hashes(r.state_before, r.state_after, r.decision_rationale ?? '', anterior);
    const confere =
      r.step_index === i &&
      r.previous_hash === anterior &&
      r.input_hash === h.entrada &&
      r.output_hash === h.saida &&
      r.chain_hash === h.cadeia;
    if (!confere) return { integra: false, quebradaEm: r.step_index };
    anterior = h.cadeia;
  }
  return { integra: true, quebradaEm: null };
}
