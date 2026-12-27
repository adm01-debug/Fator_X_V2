/**
 * Etapa 257 — listagens do Super Cérebro com teto e contagem real.
 *
 * O plano aponta 15 leituras sem limite em 6 arquivos. O contrato da etapa 249
 * manda `limit`/`offset`/`{ data, total }` nas listagens. O ponto delicado é o
 * `listNotes`: ele alimenta Bases, Kanban e o grafo, que precisam do conjunto
 * inteiro — paginar lá mostraria 50 notas como se fossem todas. Por isso ele
 * recebe teto + `truncated`, e não página. O bundle E2EE segue a mesma lógica:
 * é exportação, e backup truncado é pior que lentidão.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const state = {
  rows: [] as unknown[],
  count: 0,
  // Título por id, para a hidratação feita com `.in('id', lote)`.
  titulos: new Map<string, string>(),
  calls: [] as Array<{ table: string; op: string; arg: unknown }>,
  filtros: [] as Array<[string, unknown]>,
};

vi.mock('@/integrations/supabase/externalClient', () => {
  function builder(table: string) {
    const res = { data: state.rows, error: null, count: state.count };
    const b: Record<string, unknown> = {};
    const self = () => b;
    b.select = self;
    b.eq = (col: string, val: unknown) => {
      state.filtros.push([col, val]);
      return b;
    };
    b.or = self;
    b.order = self;
    b.in = (_col: string, ids: unknown[]) => {
      state.calls.push({ table, op: 'in', arg: ids });
      // `await ….in('id', lote)` é o fim da cadeia: devolver o builder deixava `data` undefined e
      // todo título saía vazio sem ninguém notar.
      const data = ids
        .map((id) => String(id))
        .filter((id) => state.titulos.has(id))
        .map((id) => ({ id, title: state.titulos.get(id) }));
      return Promise.resolve({ data, error: null, count: data.length });
    };
    b.limit = (n: number) => {
      state.calls.push({ table, op: 'limit', arg: n });
      return b;
    };
    b.range = (from: number, to: number) => {
      state.calls.push({ table, op: 'range', arg: [from, to] });
      return Promise.resolve(res);
    };
    b.insert = self;
    b.update = self;
    b.delete = self;
    b.single = () => Promise.resolve({ data: null, error: null });
    return b;
  }
  return { supabaseExternal: { from: (t: string) => builder(t) } };
});

vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { listNotes, listBacklinks, listOutgoingLinks } from '@/services/notesService';

describe('etapa 257 — paginação do Super Cérebro', () => {
  beforeEach(() => {
    state.rows = [];
    state.count = 0;
    state.titulos = new Map();
    state.calls = [];
    state.filtros = [];
  });

  it('listNotes devolve total e marca truncamento em vez de cortar em silêncio', async () => {
    state.rows = [{ id: 'n1' }];
    state.count = 2500;
    const r = await listNotes('c1');
    const range = state.calls.find((c) => c.op === 'range')?.arg as number[];
    expect(range[0]).toBe(0);
    expect(range[1]).toBeGreaterThanOrEqual(1999);
    expect(r.total).toBe(2500);
    expect(r.truncated).toBe(true);
    expect(r.data).toHaveLength(1);
  });

  it('listNotes sem filtro traz arquivadas; com incluirArquivadas=false filtra no servidor', async () => {
    state.filtros = [];
    await listNotes('c1');
    expect(state.filtros).toEqual([['collection_id', 'c1']]);
    state.filtros = [];
    await listNotes('c1', { incluirArquivadas: false });
    expect(state.filtros).toEqual([
      ['collection_id', 'c1'],
      ['is_archived', false],
    ]);
  });

  it('listBacklinks fatia os ids da hidratação de títulos', async () => {
    state.rows = Array.from({ length: 200 }, (_, i) => ({
      id: `l${i}`,
      source_type: 'note',
      source_id: `src-${i}`,
      link_kind: 'mentions',
      context: null,
      created_at: '2026-01-01',
    }));
    state.count = 200;
    await listBacklinks('note', 't1');
    const lotes = state.calls.filter((c) => c.op === 'in' && c.table === 'notebook_notes');
    expect(lotes).toHaveLength(1);
    expect((lotes[0].arg as unknown[]).length).toBe(200);
    // 200 ids = exatamente o lote; 201 já exige segunda requisição
    state.rows = Array.from({ length: 201 }, (_, i) => ({
      id: `l${i}`,
      source_type: 'note',
      source_id: `src-${i}`,
      link_kind: 'mentions',
      context: null,
      created_at: '2026-01-01',
    }));
    state.calls = [];
    // Um título de cada lote e um id sem nota: quem veio aparece, quem faltou é avisado.
    state.titulos = new Map([
      ['src-0', 'Primeira'],
      ['src-200', 'Do segundo lote'],
    ]);
    const { data } = await listBacklinks('note', 't1');
    expect(state.calls.filter((c) => c.op === 'in').length).toBe(2);
    expect(data).toHaveLength(201);
    expect(data[0].source_title).toBe('Primeira');
    expect(data[200].source_title).toBe('Do segundo lote');
    expect(data[1].source_title).toBe('(sem título)');
  });

  it('listBacklinks devolve { data, total }', async () => {
    state.rows = [];
    state.count = 7;
    const r = await listBacklinks('note', 't1');
    expect(r.total).toBe(7);
    expect(r.data).toEqual([]);
  });

  it('listOutgoingLinks aplica teto explícito', async () => {
    await listOutgoingLinks('n1', 10);
    const range = state.calls.find((c) => c.op === 'range')?.arg as number[];
    expect(range).toEqual([0, 9]);
  });
});
