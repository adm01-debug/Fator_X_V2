/**
 * LGPD: exportar, apagar e anonimizar alcançam conversas, rastros e execuções do titular,
 * sem corte silencioso em 1000 linhas e sem tocar em dado de outra pessoa.
 */
import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import {
  anonymizeSubject,
  deleteSubject,
  exportSubject,
  type Db,
  type Query,
  type Result,
} from '../../supabase/functions/lgpd-manager/titular.ts';
import { buildExportZip } from '@/services/lgpdService';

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
  workspace_members: [{ id: 'wm1', user_id: 'ana', name: 'Ana', email: 'ana@x.com' }],
});

describe('exportSubject', () => {
  it('traz conversas e rastros do titular, sem cortar em 1000 linhas', async () => {
    const { db } = banco(dados());
    const out = await exportSubject(db, { user_id: 'ana' }, 'all');

    expect(out.data.chat_messages.map((m) => m.id)).toEqual(['m1']);
    expect(out.data.session_traces.map((m) => m.id)).toEqual(['st1']);
    expect(out.data.workflow_runs).toHaveLength(1);
    expect(out.data.agent_traces).toHaveLength(2300);
    expect(out.truncated).toEqual([]);
    expect(out.not_covered).toContain('agent_memories_v2');
  });

  it('não devolve exportação pela metade quando uma leitura falha', async () => {
    const { db } = banco(dados(), 'agent_traces');
    await expect(exportSubject(db, { user_id: 'ana' }, 'all')).rejects.toThrow('boom');
  });

  it('o ZIP tem um JSON por fonte e o manifesto', async () => {
    const { db } = banco(dados());
    const out = await exportSubject(db, { user_id: 'ana' }, 'sessions');
    const bytes = await buildExportZip({ action: 'export_data', user_id: 'ana', ...out });
    const zip = await JSZip.loadAsync(bytes);

    expect(Object.keys(zip.files).sort()).toEqual([
      'chat_messages.json',
      'chat_threads.json',
      'manifesto.json',
      'sessions.json',
    ]);
  });
});

describe('deleteSubject', () => {
  it('apaga só o que é do titular, inclusive os anexos da pasta dele', async () => {
    const { db, tables, removed } = banco(dados());
    const out = await deleteSubject(db, { user_id: 'ana' }, 'all');

    expect(out.failed).toEqual([]);
    expect(tables.chat_messages.map((m) => m.id)).toEqual(['m2']);
    expect(tables.chat_threads.map((m) => m.id)).toEqual(['t2']);
    expect(tables.session_traces).toEqual([]);
    expect(tables.agent_traces).toEqual([]);
    expect(tables.workflow_runs).toEqual([]);
    expect(tables.workspace_members).toHaveLength(1);
    expect(removed).toEqual(['ana/x/1.pdf']);
  });

  it('informa a fonte que falhou em vez de contar zero', async () => {
    const { db } = banco(dados(), 'workflow_runs');
    const out = await deleteSubject(db, { user_id: 'ana' }, 'traces');

    expect(out.failed).toEqual(['workflow_runs']);
    expect(out.counts.workflow_runs).toBeUndefined();
  });
});

describe('anonymizeSubject', () => {
  it('limpa texto de conversa, rastro e cadastro de equipe do titular', async () => {
    const { db, tables } = banco(dados());
    const out = await anonymizeSubject(db, { user_id: 'ana' }, 'ref1');

    expect(out.failed).toEqual([]);
    expect(tables.chat_messages[0].content).toBe('[anonimizado]');
    expect(tables.chat_messages[1].content).toBe('da bia');
    expect(tables.session_traces[0].input).toBeNull();
    expect(tables.workflow_runs[0].input).toBeNull();
    expect(tables.workspace_members[0]).toMatchObject({ name: '[anonimizado]', email: null });
  });
});
