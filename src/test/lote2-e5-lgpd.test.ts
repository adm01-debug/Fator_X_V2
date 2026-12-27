/**
 * LGPD: apagar e anonimizar não tocam em dado de outra pessoa e só alcançam as fontes que o dono
 * liberou; o caminho das demais fica provado aqui com o alcance ampliado. A exportação continua nas
 * quatro fontes de sempre e avisa quando cortou (LG-3, LG-6, LG-7).
 */
import { describe, it, expect } from 'vitest';
import {
  anonymizeSubject,
  deleteSubject,
  exportSubject,
  NOT_COVERED,
  type Db,
  type Query,
  type Result,
} from '../../supabase/functions/lgpd-manager/titular.ts';

type Row = Record<string, unknown>;

/** Banco em memória com o teto de 1000 linhas por resposta, como o PostgREST. */
function banco(tables: Record<string, Row[]>, failingTable?: string) {
  const removed: string[] = [];
  const db: Db = {
    from(table) {
      const filters: Array<(r: Row) => boolean> = [];
      let op: 'select' | 'delete' | 'update' = 'select';
      let patch: Row = {};
      let window: [number, number] = [0, 999];
      const run = (): Result => {
        if (table === failingTable) return { data: null, error: { message: 'boom' } };
        const rows = tables[table] ?? [];
        const hit = rows.filter((r) => filters.every((f) => f(r)));
        if (op === 'delete') tables[table] = rows.filter((r) => !hit.includes(r));
        if (op === 'update') hit.forEach((r) => Object.assign(r, patch));
        const [from, to] = window;
        return {
          data: op === 'select' ? hit.slice(from, Math.min(to + 1, from + 1000)) : null,
          error: null,
          count: hit.length,
        };
      };
      const query: Query = {
        select: () => query,
        order: () => query,
        match(filter) {
          filters.push((r) => Object.entries(filter).every(([k, v]) => r[k] === v));
          return query;
        },
        in(column, values) {
          filters.push((r) => values.includes(String(r[column])));
          return query;
        },
        range(from, to) {
          window = [from, to];
          return query;
        },
        delete() {
          op = 'delete';
          return query;
        },
        update(values) {
          op = 'update';
          patch = values;
          return query;
        },
        then: (ok, fail) => Promise.resolve(run()).then(ok, fail),
      };
      return query;
    },
    storage: {
      from: () => ({
        remove: async (paths) => {
          removed.push(...paths);
          return { error: null };
        },
      }),
    },
  };
  return { db, tables, removed };
}

const dados = (): Record<string, Row[]> => ({
  chat_threads: [
    { id: 't1', user_id: 'ana', title: 'Meu CPF' },
    { id: 't2', user_id: 'bia', title: 'Outra' },
  ],
  chat_messages: [
    // Mensagem sem user_id: só a conversa diz de quem é.
    {
      id: 'm1',
      thread_id: 't1',
      content: 'oi',
      attachments: [{ storagePath: 'ana/x/1.pdf' }, { storagePath: 'bia/y/2.pdf' }],
    },
    { id: 'm2', thread_id: 't2', content: 'da bia', attachments: [] },
  ],
  sessions: [{ id: 's1', user_id: 'ana' }],
  // O gateway grava session_traces sem user_id.
  session_traces: [{ id: 'st1', session_id: 's1', input: { message: 'segredo' } }],
  agent_traces: Array.from({ length: 2300 }, (_, i) => ({ id: `a${i}`, user_id: 'ana' })),
  workflow_runs: [{ id: 'w1', user_id: 'ana', input: { q: 'x' } }],
  workflow_step_runs: [{ id: 'ws1', workflow_run_id: 'w1', output: 'segredo' }],
  oracle_history: [{ id: 'o1', user_id: 'ana', query: 'meu salário' }],
  usage_records: [{ id: 'u1', user_id: 'ana', cost_usd: 2 }],
  workspace_members: [{ id: 'wm1', user_id: 'ana', name: 'Ana', email: 'ana@x.com' }],
});

/** Alcance ampliado: hoje desligado, à espera do dono. */
const AMPLIADO = new Set([
  'chat_threads',
  'chat_messages',
  'sessions',
  'session_traces',
  'agent_traces',
  'workflow_runs',
  'workflow_step_runs',
  'oracle_history',
  'workspace_members',
  'attachments',
  'usage_records',
]);

describe('alcance em vigor', () => {
  it('apagar e anonimizar não encostam em conversa, anexo nem rastro de agente', async () => {
    for (const acao of [
      (db: Db) => deleteSubject(db, { user_id: 'ana' }, 'all'),
      (db: Db) => anonymizeSubject(db, { user_id: 'ana' }, 'ref1'),
    ]) {
      const { db, tables, removed } = banco(dados());
      const out = await acao(db);
      expect(out.failed).toEqual([]);
      expect(removed).toEqual([]);
      const antes = dados();
      for (const t of Object.keys(antes).filter((t) => t !== 'sessions')) {
        expect(tables[t]).toEqual(antes[t]);
      }
    }
  });

  it('a resposta diz o que ficou de fora', () => {
    expect(NOT_COVERED.delete).toEqual(
      expect.arrayContaining(['chat_messages', 'attachments', 'agent_traces', 'agent_memories_v2']),
    );
    expect(NOT_COVERED.delete).not.toContain('memories');
    expect(NOT_COVERED.anonymize).toContain('traces');
  });
});

describe('exportSubject', () => {
  it('não leva fonte nova para fora do sistema', async () => {
    const { db } = banco(dados());
    const out = await exportSubject(db, { user_id: 'ana' }, 'all');
    expect(Object.keys(out.data).sort()).toEqual(['evaluations', 'memories', 'sessions', 'traces']);
    expect(out.truncated).toEqual([]);
  });

  it('diz qual fonte passou do teto de linhas', async () => {
    const traces = Array.from({ length: 1001 }, (_, i) => ({ id: `t${i}`, user_id: 'ana' }));
    const out = await exportSubject(banco({ traces }).db, { user_id: 'ana' }, 'all');
    expect(out.counts.traces).toBe(1000);
    expect(out.truncated).toEqual(['traces']);
    // Mil linhas exatas não são corte.
    const exato = await exportSubject(
      banco({ traces: traces.slice(1) }).db,
      { user_id: 'ana' },
      'all',
    );
    expect(exato.truncated).toEqual([]);
  });

  it('não devolve exportação pela metade quando uma leitura falha', async () => {
    const { db } = banco(dados(), 'sessions');
    await expect(exportSubject(db, { user_id: 'ana' }, 'all')).rejects.toThrow('boom');
  });
});

describe('deleteSubject', () => {
  it('apaga só o que é do titular, inclusive os anexos da pasta dele', async () => {
    const { db, tables, removed } = banco(dados());
    const out = await deleteSubject(db, { user_id: 'ana' }, 'all', AMPLIADO);

    expect(out.failed).toEqual([]);
    expect(tables.chat_messages.map((m) => m.id)).toEqual(['m2']);
    expect(tables.chat_threads.map((m) => m.id)).toEqual(['t2']);
    expect(tables.session_traces).toEqual([]);
    expect(tables.agent_traces).toEqual([]);
    expect(tables.workflow_runs).toEqual([]);
    expect(tables.workflow_step_runs).toEqual([]);
    expect(tables.oracle_history).toEqual([]);
    // O gasto do workspace fica; o vínculo com a pessoa, não.
    expect(tables.usage_records).toEqual([{ id: 'u1', user_id: null, cost_usd: 2 }]);
    expect(tables.workspace_members).toHaveLength(1);
    expect(removed).toEqual(['ana/x/1.pdf']);
  });

  it('informa a fonte que falhou em vez de contar zero', async () => {
    const { db } = banco(dados(), 'agent_traces');
    const out = await deleteSubject(db, { user_id: 'ana' }, 'traces', AMPLIADO);

    expect(out.failed).toEqual(['agent_traces']);
    expect(out.counts.agent_traces).toBeUndefined();
  });
});

describe('anonymizeSubject', () => {
  it('limpa texto de conversa, rastro e cadastro de equipe do titular', async () => {
    const { db, tables } = banco(dados());
    const out = await anonymizeSubject(db, { user_id: 'ana' }, 'ref1', AMPLIADO);

    expect(out.failed).toEqual([]);
    expect(tables.chat_messages[0].content).toBe('[anonimizado]');
    expect(tables.chat_messages[1].content).toBe('da bia');
    expect(tables.session_traces[0].input).toBeNull();
    expect(tables.workflow_runs[0].input).toBeNull();
    expect(tables.workspace_members[0]).toMatchObject({ name: '[anonimizado]', email: null });
  });
});
