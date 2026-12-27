/**
 * Apoio dos testes `lote2-e1-*`: roda o handler real das edges Deno no Vitest, com um banco em
 * memória no lugar do supabase-js. Os `vi.mock` ficam em cada teste (o Vitest os iça por arquivo).
 */
import { z } from 'zod';
import { vi } from 'vitest';

export type Linha = Record<string, unknown>;
export type Handler = (req: Request) => Promise<Response>;
type Resposta = { data: unknown; error: { code?: string; message: string } | null; count?: number };

export const CHAVE_DE_SERVICO = 'chave-de-servico';
export const SUPABASE_URL = 'https://projeto-de-teste.supabase.co';

export const estado = {
  handler: null as Handler | null,
  tabelas: {} as Record<string, Linha[]>,
  /** Tabelas que respondem com erro na leitura. */
  comErro: new Set<string>(),
  gravacoes: [] as Array<{ tabela: string; op: 'insert' | 'update'; valores: Linha }>,
  rpc: {} as Record<string, (args: Linha) => Resposta>,
  rpcChamadas: [] as Array<{ fn: string; args: Linha }>,
  /** Expressões recebidas por `.or()`, como iriam para o PostgREST. */
  filtrosOr: [] as string[],
};

export function limparEstado(): void {
  estado.tabelas = {};
  estado.comErro = new Set();
  estado.gravacoes = [];
  estado.rpc = {};
  estado.rpcChamadas = [];
  estado.filtrosOr = [];
}

export const gravado = (tabela: string, op: 'insert' | 'update') =>
  estado.gravacoes.filter((g) => g.tabela === tabela && g.op === op).map((g) => g.valores);

function consulta(tabela: string) {
  const filtros: Array<(l: Linha) => boolean> = [];
  let limite = Infinity;
  let ordenar: ((a: Linha, b: Linha) => number) | null = null;
  let op: 'select' | 'insert' | 'update' = 'select';
  let valores: Linha = {};
  let inseridas: Linha[] = [];
  // Coluna de tabela embutida (`crm_cadences.is_active`) não é conferida aqui.
  const filtrar = (coluna: string, teste: (v: unknown) => boolean) => {
    if (!coluna.includes('.')) filtros.push((l) => teste(l[coluna]));
    return q;
  };
  const executar = (): Resposta => {
    if (estado.comErro.has(tabela)) {
      return { data: null, error: { code: '42501', message: `permission denied for ${tabela}` } };
    }
    if (op === 'insert') return { data: inseridas, error: null };
    const achadas = (estado.tabelas[tabela] ?? [])
      .filter((l) => filtros.every((f) => f(l)))
      .sort(ordenar ?? (() => 0))
      .slice(0, limite);
    if (op === 'update') achadas.forEach((l) => Object.assign(l, valores));
    return { data: achadas.map((l) => ({ ...l })), error: null, count: achadas.length };
  };
  const primeira = (): Resposta => {
    const r = executar();
    return { ...r, data: (r.data as Linha[] | null)?.[0] ?? null };
  };
  const q = {
    select: () => q,
    insert(v: Linha | Linha[]) {
      op = 'insert';
      const jaExistem = estado.tabelas[tabela]?.length ?? 0;
      inseridas = (Array.isArray(v) ? v : [v]).map((l, i) => ({ id: `${tabela}-novo-${jaExistem + i}`, ...l })); // prettier-ignore
      estado.tabelas[tabela] = [...(estado.tabelas[tabela] ?? []), ...inseridas];
      for (const l of Array.isArray(v) ? v : [v])
        estado.gravacoes.push({ tabela, op: 'insert', valores: l });
      return q;
    },
    /** Só o modo `ignoreDuplicates`: chave que já existe não devolve linha. */
    upsert(v: Linha, opcoes: { onConflict: string }) {
      const chave = opcoes.onConflict;
      if ((estado.tabelas[tabela] ?? []).some((l) => l[chave] === v[chave])) {
        op = 'insert';
        inseridas = [];
        return q;
      }
      return q.insert(v);
    },
    update(v: Linha) {
      op = 'update';
      valores = v;
      estado.gravacoes.push({ tabela, op: 'update', valores: v });
      return q;
    },
    eq: (c: string, v: unknown) => filtrar(c, (x) => x === v),
    is: (c: string, v: unknown) => filtrar(c, (x) => (x ?? null) === v),
    in: (c: string, v: unknown[]) => filtrar(c, (x) => v.includes(x)),
    lte: (c: string, v: string) => filtrar(c, (x) => String(x) <= v),
    gte: (c: string, v: string) => filtrar(c, (x) => String(x) >= v),
    neq: (c: string, v: unknown) => filtrar(c, (x) => x !== v),
    /** Só a forma plana (`a.is.null,a.neq.2`); com `and(...)` dentro, não filtra. */
    or(expr: string) {
      estado.filtrosOr.push(expr);
      if (expr.includes('(')) return q;
      const partes = expr.split(',').map((p) => p.split('.'));
      filtros.push((l) =>
        partes.some(([coluna, operador, valor]) => {
          const v = l[coluna] ?? null;
          if (operador === 'is') return v === null;
          return operador === 'neq' ? v !== null && String(v) !== valor : String(v) === valor;
        }),
      );
      return q;
    },
    textSearch: () => q,
    ilike: () => q,
    not: (c: string, _op: string, v: unknown) => filtrar(c, (x) => (x ?? null) !== v),
    order(coluna: string, opcoes: { ascending?: boolean } = {}) {
      const sinal = opcoes.ascending === false ? -1 : 1;
      ordenar = (a, b) => sinal * String(a[coluna] ?? '').localeCompare(String(b[coluna] ?? ''), undefined, { numeric: true }); // prettier-ignore
      return q;
    },
    limit(n: number) {
      limite = n;
      return q;
    },
    range(de: number, ate: number) {
      limite = ate - de + 1;
      return q;
    },
    single: async () => primeira(),
    maybeSingle: async () => primeira(),
    then: (ok: (r: Resposta) => unknown, erro?: (e: unknown) => unknown) =>
      Promise.resolve().then(executar).then(ok, erro),
  };
  return q;
}

/** `Authorization: Bearer usuario:<id>` é uma pessoa; qualquer outra coisa não tem usuário. */
function createClient(
  _url: string,
  chave: string,
  opcoes?: { global?: { headers?: Record<string, string> } },
) {
  const token = (opcoes?.global?.headers?.Authorization ?? chave).replace(/^Bearer\s+/i, '');
  const id = token.startsWith('usuario:') ? token.slice('usuario:'.length) : null;
  return {
    auth: {
      getUser: async () => ({ data: { user: id ? { id, email: `${id}@x.br` } : null }, error: null }),
    },
    from: consulta,
    rpc: async (fn: string, args: Linha = {}) => {
      // Contador compartilhado de cota: infraestrutura de toda edge paga; aqui sempre libera.
      if (fn === 'check_rate_limit_shared' && !estado.rpc[fn]) {
        return { data: { allowed: true }, error: null };
      }
      estado.rpcChamadas.push({ fn, args });
      return estado.rpc[fn]?.(args) ?? { data: null, error: null };
    },
    functions: { invoke: async () => ({ data: null, error: null }) },
  };
}

export const modSupabase = { createClient };
export const modZod = { z };
export const modHttp = {
  serve: (h: Handler) => {
    estado.handler = h;
  },
};
export const modTelemetria = {
  handlerComTelemetria: (_nome: string, h: Handler) => h,
  serveComTelemetria: (_nome: string, h: Handler) => {
    estado.handler = h;
  },
};

export const segredos: Record<string, string> = {};

/** Importa a edge com um `Deno` simulado e devolve o handler dela. */
export async function carregarEdge(nome: string): Promise<Handler> {
  Object.assign(segredos, {
    SUPABASE_URL,
    SUPABASE_ANON_KEY: 'chave-publica',
    SUPABASE_SERVICE_ROLE_KEY: CHAVE_DE_SERVICO,
    DEEPSEEK_API_KEY: 'chave-ia',
    HF_API_TOKEN: 'chave-hf',
  });
  vi.stubGlobal('Deno', {
    env: { get: (k: string) => segredos[k] },
    serve: (h: Handler) => {
      estado.handler = h;
    },
  });
  // Caminho em variável: o tsc do app não deve seguir o código Deno da edge.
  const edge = `../../supabase/functions/${nome}/index.ts`;
  await import(/* @vite-ignore */ edge);
  return estado.handler as Handler;
}

export function pedido(
  corpo: unknown,
  autorizacao = 'Bearer usuario:u1',
  cabecalhos: Record<string, string> = {},
): Request {
  return new Request('https://edge.local/funcao', {
    method: 'POST',
    headers: { Authorization: autorizacao, 'Content-Type': 'application/json', ...cabecalhos },
    body: JSON.stringify(corpo),
  });
}

/** Troca o `fetch` global por `responder` e devolve a lista de chamadas feitas. */
export function interceptarFetch(
  responder: (url: string, init: RequestInit) => Response | Promise<Response>,
): Array<{ url: string; init: RequestInit }> {
  const chamadas: Array<{ url: string; init: RequestInit }> = [];
  vi.stubGlobal('fetch', async (entrada: string | URL | Request, init: RequestInit = {}) => {
    const url = entrada instanceof Request ? entrada.url : String(entrada);
    chamadas.push({ url, init });
    return responder(url, init);
  });
  return chamadas;
}
