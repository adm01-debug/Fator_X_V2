/**
 * Dados do titular: onde moram e como exportar, apagar e anonimizar.
 *
 * Sem import de Deno de propósito: roda também no Vitest (`src/test/lgpd-titular.test.ts`).
 *
 * `agent_memories_v2` fica de fora porque não tem coluna de titular (só agente e
 * workspace); vai em `NOT_COVERED`, com o que a ação ainda não alcança, para quem pediu saber.
 */

export type Scope = 'all' | 'memories' | 'sessions' | 'traces' | 'evaluations';
export type Titular = { user_id: string; workspace_id?: string | null };
type Row = Record<string, unknown>;

export interface Result {
  data: Row[] | null;
  error: { message: string } | null;
  count?: number | null;
}

export interface Query extends PromiseLike<Result> {
  select(columns: string): Query;
  match(filter: Row): Query;
  in(column: string, values: string[]): Query;
  order(column: string): Query;
  range(from: number, to: number): Query;
  delete(options: { count: 'exact' }): Query;
  update(values: Row, options: { count: 'exact' }): Query;
}

export interface Db {
  from(table: string): Query;
  storage: {
    from(bucket: string): {
      remove(paths: string[]): PromiseLike<{ error: { message: string } | null }>;
    };
  };
}

export const MAX_ROWS = 20_000;
const PAGE = 1000;
const ID_CHUNK = 100;
const ATTACHMENTS_BUCKET = 'chat-attachments';
const ANON = '[anonimizado]';

interface Source {
  key: string;
  table: string;
  /** `null` = só entra na exportação completa (cadastro e registros legais). */
  scope: Exclude<Scope, 'all'> | null;
  /** Coluna de ordenação estável para paginar. */
  order?: string;
  /** Linhas que não carregam o titular: chega-se a elas pelo registro pai. */
  parent?: { table: string; column: string };
}

/** A ordem importa na exclusão: filhos antes dos pais, para a contagem não sumir no cascade. */
const SOURCES: Source[] = [
  { key: 'memories', table: 'agent_memories', scope: 'memories' },
  {
    key: 'chat_messages',
    table: 'chat_messages',
    scope: 'sessions',
    parent: { table: 'chat_threads', column: 'thread_id' },
  },
  { key: 'chat_threads', table: 'chat_threads', scope: 'sessions' },
  {
    key: 'session_traces',
    table: 'session_traces',
    scope: 'traces',
    parent: { table: 'sessions', column: 'session_id' },
  },
  { key: 'sessions', table: 'sessions', scope: 'sessions' },
  { key: 'traces', table: 'traces', scope: 'traces' },
  { key: 'spans', table: 'spans', scope: 'traces' },
  { key: 'agent_traces', table: 'agent_traces', scope: 'traces' },
  {
    key: 'workflow_step_runs',
    table: 'workflow_step_runs',
    scope: 'traces',
    parent: { table: 'workflow_runs', column: 'workflow_run_id' },
  },
  { key: 'workflow_runs', table: 'workflow_runs', scope: 'traces' },
  { key: 'agent_workflow_runs', table: 'agent_workflow_runs', scope: 'traces' },
  { key: 'oracle_history', table: 'oracle_history', scope: 'traces' },
  { key: 'workflow_executions', table: 'workflow_executions', scope: 'traces' },
  { key: 'evaluations', table: 'agent_eval_runs', scope: 'evaluations' },
  { key: 'consent_records', table: 'consent_records', scope: null },
  { key: 'deletion_requests', table: 'data_deletion_requests', scope: null },
  { key: 'workspace_members', table: 'workspace_members', scope: null },
  {
    key: 'workspace_member_emails',
    table: 'workspace_member_emails',
    scope: null,
    order: 'member_id',
  },
];

/**
 * GUARD: a exportação devolve só estas quatro fontes. Incluir outra é dado novo saindo do sistema, e
 * isso é decisão do dono.
 */
const EXPORTAVEIS = new Set(['memories', 'sessions', 'traces', 'evaluations']);

/**
 * GUARD: o que apagar e anonimizar alcançam. As duas ações não têm volta, então ampliar a lista é
 * decisão do dono (ordem de 25/12/2026: nada de exclusão física nova). As demais fontes de `SOURCES`
 * já têm o caminho pronto e testado: para ligar, acrescente a chave aqui. Enquanto isso, a resposta
 * diz em `not_covered` o que ficou de fora, para ninguém achar que tudo saiu.
 */
const APAGAVEIS: ReadonlySet<string> = new Set(['memories', 'sessions', 'traces', 'evaluations']);
const ANONIMIZAVEIS: ReadonlySet<string> = new Set(['memories', 'sessions', 'deletion_requests']);

const ANEXOS = 'attachments';
const CONSUMO = 'usage_records';

/** Fontes com dado do titular que a ação não alcança. `agent_memories_v2` não tem coluna de titular. */
const foraDoAlcance = (alcance: ReadonlySet<string>): string[] => [
  ...[...SOURCES.map((s) => s.key), ANEXOS, CONSUMO].filter((chave) => !alcance.has(chave)),
  'agent_memories_v2',
];
export const NOT_COVERED = {
  delete: foraDoAlcance(APAGAVEIS),
  anonymize: foraDoAlcance(ANONIMIZAVEIS),
};
const EXPORT_LIMIT = 1000;

const inScope = (source: Source, scope: Scope) => scope === 'all' || source.scope === scope;

function chunks<T>(list: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += ID_CHUNK) out.push(list.slice(i, i + ID_CHUNK));
  return out;
}

/** Lê tudo em páginas; o servidor pode limitar a página, então só para na vazia. */
async function readAll(build: () => Query, order: string) {
  const rows: Row[] = [];
  while (rows.length <= MAX_ROWS) {
    const { data, error } = await build()
      .order(order)
      .range(rows.length, rows.length + PAGE - 1);
    if (error) throw new Error(error.message);
    if (!data?.length) return { rows, truncated: false };
    rows.push(...data);
  }
  return { rows: rows.slice(0, MAX_ROWS), truncated: true };
}

async function parentIds(db: Db, table: string, titular: Titular): Promise<string[]> {
  const { rows, truncated } = await readAll(
    () =>
      db
        .from(table)
        .select('id')
        .match({ ...titular }),
    'id',
  );
  if (truncated) throw new Error(`${table}: mais de ${MAX_ROWS} registros do titular`);
  return rows.map((r) => String(r.id));
}

/** Filtros que juntos alcançam todas as linhas do titular numa fonte. */
async function filtersFor(db: Db, source: Source, titular: Titular) {
  const own = (q: Query) => q.match({ ...titular });
  if (!source.parent) return [own];
  const ids = await parentIds(db, source.parent.table, titular);
  const { column } = source.parent;
  return [...chunks(ids).map((part) => (q: Query) => q.in(column, part)), own];
}

async function readSource(db: Db, source: Source, titular: Titular) {
  const byId = new Map<unknown, Row>();
  const loose: Row[] = [];
  let truncated = false;
  for (const filter of await filtersFor(db, source, titular)) {
    const page = await readAll(
      () => filter(db.from(source.table).select('*')),
      source.order ?? 'id',
    );
    truncated ||= page.truncated;
    for (const row of page.rows) {
      if (row.id === undefined) loose.push(row);
      else byId.set(row.id, row);
    }
  }
  return { rows: [...byId.values(), ...loose], truncated };
}

/** `truncated` lista as fontes com mais linhas do que couberam na resposta. */
export async function exportSubject(db: Db, titular: Titular, scope: Scope) {
  const data: Record<string, Row[]> = {};
  const counts: Record<string, number> = {};
  const truncated: string[] = [];
  for (const { key, table } of SOURCES.filter((s) => EXPORTAVEIS.has(s.key) && inScope(s, scope))) {
    const ler = (from: number, to: number) =>
      db
        .from(table)
        .select('*')
        .match({ ...titular })
        .order('id')
        .range(from, to);
    const { data: rows, error } = await ler(0, EXPORT_LIMIT - 1);
    if (error) throw new Error(error.message);
    data[key] = rows ?? [];
    counts[key] = data[key].length;
    if (counts[key] < EXPORT_LIMIT) continue;
    // O servidor já corta em 1000 linhas: só uma segunda leitura diz se ficou alguma de fora.
    const resto = await ler(EXPORT_LIMIT, EXPORT_LIMIT);
    if (resto.error) throw new Error(resto.error.message);
    if (resto.data?.length) truncated.push(key);
  }
  return { data, counts, truncated };
}

/**
 * Anexos das mensagens do titular. Só caminhos sob a pasta dele: `attachments` é
 * JSON escrito pelo cliente e não pode servir para apagar arquivo de outra pessoa.
 */
async function removeAttachments(db: Db, titular: Titular): Promise<number> {
  const source = SOURCES.find((s) => s.key === 'chat_messages') as Source;
  const { rows } = await readSource(db, source, titular);
  const prefix = `${titular.user_id}/`;
  const paths = rows
    .flatMap((r) => (Array.isArray(r.attachments) ? (r.attachments as Row[]) : []))
    .map((a) => a?.storagePath)
    .filter((p): p is string => typeof p === 'string' && p.startsWith(prefix) && !p.includes('..'));
  for (const part of chunks(paths)) {
    const { error } = await db.storage.from(ATTACHMENTS_BUCKET).remove(part);
    if (error) throw new Error(error.message);
  }
  return paths.length;
}

/** Roda cada passo e junta as falhas, para o resultado nunca se passar por completo. */
function runner() {
  const counts: Record<string, number> = {};
  const failed: string[] = [];
  return {
    counts,
    failed,
    async step(key: string, run: () => Promise<number>) {
      try {
        counts[key] = await run();
      } catch (error) {
        console.error(`[lgpd-manager] falha em ${key}:`, error);
        failed.push(key);
      }
    },
  };
}

async function countOf(query: Query): Promise<number> {
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  return count ?? 0;
}

async function writeSource(
  db: Db,
  source: Source,
  titular: Titular,
  write: (q: Query) => Query,
): Promise<number> {
  let total = 0;
  for (const filter of await filtersFor(db, source, titular)) {
    total += await countOf(filter(write(db.from(source.table))));
  }
  return total;
}

/** Consentimentos, pedidos e vínculo de equipe não são apagados aqui. */
export async function deleteSubject(
  db: Db,
  titular: Titular,
  scope: Scope,
  alcance: ReadonlySet<string> = APAGAVEIS,
) {
  const { counts, failed, step } = runner();
  if (alcance.has(ANEXOS) && (scope === 'all' || scope === 'sessions')) {
    await step(ANEXOS, () => removeAttachments(db, titular));
  }
  for (const source of SOURCES.filter(
    (s) => alcance.has(s.key) && s.scope !== null && inScope(s, scope),
  )) {
    // Sem os anexos removidos, apagar as mensagens perderia o caminho dos arquivos.
    if (source.key === 'chat_messages' && failed.includes('attachments')) {
      failed.push(source.key);
      continue;
    }
    if (source.key === 'chat_threads' && failed.includes('chat_messages')) {
      failed.push(source.key);
      continue;
    }
    await step(source.key, () =>
      writeSource(db, source, titular, (q) => q.delete({ count: 'exact' })),
    );
  }
  if (alcance.has(CONSUMO) && scope === 'all') {
    await step(CONSUMO, () => desligarConsumo(db, titular));
  }
  return { counts, failed };
}

/** O gasto continua valendo para o orçamento do workspace; o que sai é de quem ele foi. */
const desligarConsumo = (db: Db, titular: Titular): Promise<number> =>
  countOf(
    db
      .from('usage_records')
      .update({ user_id: null }, { count: 'exact' })
      .match({ ...titular }),
  );

/** `ref` é o identificador irreversível que substitui o titular nos textos. */
export async function anonymizeSubject(
  db: Db,
  titular: Titular,
  ref: string,
  alcance: ReadonlySet<string> = ANONIMIZAVEIS,
) {
  const { counts, failed, step } = runner();
  const marker = { anonymized: true, ref };
  const changes: Record<string, Row> = {
    memories: { content: ANON, metadata: marker },
    chat_messages: { content: ANON, attachments: [] },
    chat_threads: { title: ANON },
    session_traces: { input: null, output: null, metadata: marker },
    sessions: { metadata: marker },
    spans: { attributes: {}, events: [], status_message: null },
    agent_traces: { input: null, output: null, metadata: marker },
    workflow_step_runs: { input: null, output: null, error: null },
    workflow_runs: { input: null, output: null, error: null },
    agent_workflow_runs: { input: null, output: null, trace: [], error_message: null },
    oracle_history: { query: ANON, results: [] },
    workflow_executions: { input: null, output: null, result: null, error: null },
    deletion_requests: { reason: `[anonimizado:${ref}]` },
    workspace_members: { name: ANON, email: null },
    workspace_member_emails: { email: `anonimizado-${ref}@anonimizado.invalid` },
  };

  if (alcance.has(ANEXOS)) await step(ANEXOS, () => removeAttachments(db, titular));
  for (const source of SOURCES.filter((s) => alcance.has(s.key))) {
    const change = changes[source.key];
    if (!change) continue;
    if (source.key === 'chat_messages' && failed.includes('attachments')) {
      failed.push(source.key);
      continue;
    }
    await step(source.key, () =>
      writeSource(db, source, titular, (q) => q.update(change, { count: 'exact' })),
    );
  }
  if (alcance.has(CONSUMO)) await step(CONSUMO, () => desligarConsumo(db, titular));
  return { counts, failed };
}
