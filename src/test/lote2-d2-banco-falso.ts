/**
 * Banco falso dos testes `lote2-d2-*`: guarda cada chamada e imita as duas respostas do
 * PostgREST que enganavam as telas — insert sem inquilino é recusado pela RLS, e
 * update/delete de linha alheia volta sem erro e com zero linhas.
 */
type Op = 'select' | 'insert' | 'update' | 'upsert' | 'delete';
type Linha = Record<string, unknown>;

export interface Chamada {
  tabela: string;
  op: Op;
  payload?: unknown;
  filtros: unknown[][];
}

export interface Resposta {
  data?: unknown;
  error?: { message: string } | null;
  count?: number | null;
}

export function criarBanco() {
  const chamadas: Chamada[] = [];
  const respostas = new Map<string, Resposta | ((c: Chamada) => Resposta)>();

  const padrao = (c: Chamada): Resposta => {
    if (c.op === 'select') return { data: [], count: 0 };
    if (c.op === 'insert' || c.op === 'upsert') {
      const linhas = (Array.isArray(c.payload) ? c.payload : [c.payload]) as Linha[];
      if (linhas.some((l) => !l.workspace_id || !l.user_id)) {
        return { data: null, error: { message: `violates row-level security: ${c.tabela}` } };
      }
      return { data: linhas.map((l, i) => ({ id: `novo-${i}`, ...l })) };
    }
    return { data: [{ id: 'x' }] };
  };

  const from = (tabela: string) => {
    const chamada: Chamada = { tabela, op: 'select', filtros: [] };
    let registrada = false;
    let unica = false;
    const b: Record<string, unknown> = {};
    for (const op of ['insert', 'update', 'upsert', 'delete'] as const) {
      b[op] = (payload?: unknown) => {
        chamada.op = op;
        chamada.payload = payload;
        return b;
      };
    }
    for (const m of [
      'select', 'eq', 'in', 'is', 'or', 'lt', 'lte', 'gte', 'match', 'ilike', 'filter', 'order',
      'range', 'limit',
    ]) {
      b[m] = (...args: unknown[]) => {
        chamada.filtros.push([m, ...args]);
        return b;
      };
    }
    b.single = b.maybeSingle = () => {
      unica = true;
      return b;
    };
    b.then = (ok: (r: unknown) => unknown, falha?: (e: unknown) => unknown) => {
      if (!registrada) chamadas.push(chamada);
      registrada = true;
      const r = respostas.get(`${tabela}.${chamada.op}`);
      const bruto = (typeof r === 'function' ? r(chamada) : r) ?? padrao(chamada);
      const data = unica && Array.isArray(bruto.data) ? (bruto.data[0] ?? null) : bruto.data;
      return Promise.resolve({
        data: data ?? null,
        error: bruto.error ?? null,
        count: bruto.count ?? null,
      }).then(ok, falha);
    };
    return b;
  };

  return {
    from,
    chamadas,
    responder: (tabela: string, op: Op, r: Resposta | ((c: Chamada) => Resposta)) =>
      respostas.set(`${tabela}.${op}`, r),
    gravado: (tabela: string) =>
      chamadas.find((c) => c.tabela === tabela && (c.op === 'insert' || c.op === 'upsert'))
        ?.payload as Linha | undefined,
    limpar: () => {
      chamadas.length = 0;
      respostas.clear();
    },
  };
}
