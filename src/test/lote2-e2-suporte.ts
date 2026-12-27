/**
 * Apoio dos testes `lote2-e2-*`: roda o handler real das edges Deno no Vitest, com um banco em
 * memória no lugar do supabase-js. Os `vi.mock` ficam em cada teste (o Vitest os iça por arquivo).
 */
import { Buffer } from 'node:buffer';
import { z } from 'zod';
import { vi } from 'vitest';

export type Linha = Record<string, unknown>;
export type Handler = (req: Request) => Promise<Response>;
type Erro = { code?: string; message: string };
type Resposta = { data: unknown; error: Erro | null; count?: number };
type Op = 'insert' | 'update' | 'upsert';

export const CHAVE_DE_SERVICO = 'chave-de-servico';
export const SUPABASE_URL = 'https://projeto-de-teste.supabase.co';

export const estado = {
  handler: null as Handler | null,
  tabelas: {} as Record<string, Linha[]>,
  /** Erro devolvido por operação: `'chunks:insert'`, `'traces:select'`. */
  erros: {} as Record<string, Erro>,
  gravacoes: [] as Array<{ tabela: string; op: Op; valores: Linha; chave: string }>,
  rpc: {} as Record<string, (args: Linha, chave: string) => Resposta>,
  segredos: {} as Record<string, string>,
};

export function limparEstado(): void {
  estado.tabelas = {};
  estado.erros = {};
  estado.gravacoes = [];
  // A cota global responde sempre no banco real; sem resposta a edge recusa, como deve.
  estado.rpc = { check_rate_limit_shared: () => ({ data: { allowed: true }, error: null }) };
}

export const gravado = (tabela: string, op: Op = 'insert') =>
  estado.gravacoes.filter((g) => g.tabela === tabela && g.op === op).map((g) => g.valores);

function consulta(tabela: string, chave: string) {
  const filtros: Array<(l: Linha) => boolean> = [];
  let limite = Infinity;
  let inicio = 0;
  let op: 'select' | 'delete' | Op = 'select';
  let valores: Linha = {};
  let inseridas: Linha[] = [];
  const filtrar = (teste: (l: Linha) => boolean) => {
    filtros.push(teste);
    return q;
  };
  const entrar = (nova: 'insert' | 'upsert', v: Linha | Linha[]) => {
    op = nova;
    const linhas = Array.isArray(v) ? v : [v];
    inseridas = linhas.map((l, i) => ({ id: `${tabela}-novo-${i}`, ...l }));
    for (const l of linhas) estado.gravacoes.push({ tabela, op: nova, valores: l, chave });
    if (estado.erros[`${tabela}:${nova}`]) return q;
    const antigas = (estado.tabelas[tabela] ?? []).filter(
      (a) => nova === 'insert' || !inseridas.some((n) => n.id === a.id),
    );
    estado.tabelas[tabela] = [...antigas, ...inseridas];
    return q;
  };
  const executar = (): Resposta => {
    const erro = estado.erros[`${tabela}:${op}`];
    if (erro) return { data: null, error: erro };
    if (op === 'insert' || op === 'upsert') return { data: inseridas, error: null };
    const achadas = (estado.tabelas[tabela] ?? [])
      .filter((l) => filtros.every((f) => f(l)))
      .slice(inicio, inicio + limite);
    if (op === 'update') achadas.forEach((l) => Object.assign(l, valores));
    if (op === 'delete') {
      estado.tabelas[tabela] = (estado.tabelas[tabela] ?? []).filter((l) => !achadas.includes(l));
    }
    return { data: achadas.map((l) => ({ ...l })), error: null, count: achadas.length };
  };
  const primeira = (): Resposta => {
    const r = executar();
    return { ...r, data: (r.data as Linha[] | null)?.[0] ?? null };
  };
  const q = {
    select: () => q,
    insert: (v: Linha | Linha[]) => entrar('insert', v),
    upsert(v: Linha | Linha[], opcoes: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
      const coluna = opcoes.onConflict;
      const repetida =
        opcoes.ignoreDuplicates &&
        !!coluna &&
        !Array.isArray(v) &&
        (estado.tabelas[tabela] ?? []).some((l) => l[coluna] === v[coluna]);
      if (!repetida) return entrar('upsert', v);
      op = 'upsert';
      return q;
    },
    update(v: Linha) {
      op = 'update';
      valores = v;
      estado.gravacoes.push({ tabela, op: 'update', valores: v, chave });
      return q;
    },
    delete() {
      op = 'delete';
      return q;
    },
    eq: (c: string, v: unknown) => filtrar((l) => l[c] === v),
    neq: (c: string, v: unknown) => filtrar((l) => l[c] !== v),
    is: (c: string, v: unknown) => filtrar((l) => (l[c] ?? null) === v),
    in: (c: string, v: unknown[]) => filtrar((l) => v.includes(l[c])),
    lte: (c: string, v: string) => filtrar((l) => String(l[c]) <= v),
    gte: (c: string, v: string) => filtrar((l) => String(l[c]) >= v),
    gt: (c: string, v: string) => filtrar((l) => String(l[c]) > v),
    lt: (c: string, v: number) => filtrar((l) => Number(l[c]) < v),
    match: (m: Linha) => filtrar((l) => Object.entries(m).every(([c, v]) => l[c] === v)),
    not: (c: string, _op: string, v: unknown) => filtrar((l) => (l[c] ?? null) !== v),
    ilike: (c: string, v: string) =>
      filtrar((l) => String(l[c]).toLowerCase().includes(v.replace(/%/g, '').toLowerCase())),
    like: (c: string, v: string) => filtrar((l) => String(l[c]).startsWith(v.replace(/%.*/, ''))),
    or: () => q,
    order: () => q,
    limit(n: number) {
      limite = n;
      return q;
    },
    range(de: number, ate: number) {
      inicio = de;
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

/** `Bearer usuario:<id>` é uma pessoa; qualquer outra coisa não tem usuário. */
const pessoa = (token: string) => {
  const id = token.startsWith('usuario:') ? token.slice('usuario:'.length) : null;
  return id ? { id, email: `${id}@x.br` } : null;
};

function createClient(
  _url: string,
  chave: string,
  opcoes?: { global?: { headers?: Record<string, string> } },
) {
  const credencial = (opcoes?.global?.headers?.Authorization ?? chave).replace(/^Bearer\s+/i, '');
  return {
    auth: {
      getUser: async (token = credencial) => {
        const user = pessoa(token);
        return { data: { user }, error: user ? null : { message: 'invalid JWT' } };
      },
    },
    from: (tabela: string) => consulta(tabela, credencial),
    storage: { from: () => ({ upload: async () => ({ data: {}, error: null }) }) },
    rpc: async (fn: string, args: Linha = {}) =>
      estado.rpc[fn]?.(args, credencial) ?? { data: null, error: null },
  };
}

export const modSupabase = { createClient };
export const modZod = { z };
export const modHttp = {
  serve: (h: Handler) => {
    estado.handler = h;
  },
};
export const modBase64 = {
  encode: (d: ArrayBuffer | string) =>
    Buffer.from(typeof d === 'string' ? d : new Uint8Array(d)).toString('base64'),
};
export const modTelemetria = {
  handlerComTelemetria: (_nome: string, h: Handler) => h,
  serveComTelemetria: (_nome: string, h: Handler) => {
    estado.handler = h;
  },
};

export function simularDeno(extras: Record<string, string> = {}): void {
  estado.segredos = {
    SUPABASE_URL,
    SUPABASE_ANON_KEY: 'chave-publica',
    SUPABASE_SERVICE_ROLE_KEY: CHAVE_DE_SERVICO,
    DEEPSEEK_API_KEY: 'chave-ia',
    HF_API_TOKEN: 'chave-hf',
    ...extras,
  };
  vi.stubGlobal('Deno', {
    env: { get: (k: string) => estado.segredos[k] },
    serve: (h: Handler) => {
      estado.handler = h;
    },
  });
}

// O módulo da edge só chama `serve` na primeira importação.
const carregadas = new Map<string, Handler>();

/** Importa a edge com um `Deno` simulado e devolve o handler dela. */
export async function carregarEdge(
  nome: string,
  segredos: Record<string, string> = {},
): Promise<Handler> {
  simularDeno(segredos);
  const pronta = carregadas.get(nome);
  if (pronta) return pronta;
  await carregar(`${nome}/index.ts`);
  carregadas.set(nome, estado.handler as Handler);
  return estado.handler as Handler;
}

/** Importa um módulo de `supabase/functions`. O tsc do app não deve seguir o código Deno. */
export function carregar(caminho: string) {
  const modulo = `../../supabase/functions/${caminho}`;
  return import(/* @vite-ignore */ modulo);
}

export function pedido(
  corpo: unknown,
  autorizacao: string | null = 'Bearer usuario:u1',
  cabecalhos: Record<string, string> = {},
  busca = '',
): Request {
  return new Request(`https://edge.local/funcao${busca}`, {
    method: 'POST',
    headers: {
      ...(autorizacao && { Authorization: autorizacao }),
      'Content-Type': 'application/json',
      ...cabecalhos,
    },
    body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
  });
}

export const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** Troca o `fetch` global por `responder` e devolve a lista de chamadas feitas. */
export function interceptarFetch(
  responder: (url: string, init: RequestInit) => Response | Promise<Response>,
): Array<{ url: string; init: RequestInit; corpo: Linha }> {
  const chamadas: Array<{ url: string; init: RequestInit; corpo: Linha }> = [];
  vi.stubGlobal('fetch', async (entrada: string | URL | Request, init: RequestInit = {}) => {
    const url = entrada instanceof Request ? entrada.url : String(entrada);
    const corpo =
      typeof init.body === 'string' && init.body.startsWith('{') ? JSON.parse(init.body) : {};
    chamadas.push({ url, init, corpo });
    return responder(url, init);
  });
  return chamadas;
}
