/**
 * Etapa 261 — GRC/resiliência. Duas regras, decididas por quem consume a lista:
 *  - listagem de tabela de tela → teto de 50 (`GRC_PAGE_SIZE`);
 *  - lista que a própria tela conta (matriz 5x5 de riscos, "Total em aberto" e
 *    MTTR de vulnerabilidades, cartões por status de game day, contadores de
 *    janela de congelamento) → leitura completa em páginas de 50, senão o número
 *    exibido vira o tamanho da página com cara de total.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const state = {
  rows: [] as unknown[],
  ranges: [] as Array<[number, number]>,
  limits: [] as number[],
  table: '',
};

vi.mock('@/integrations/supabase/externalClient', () => {
  function builder(table: string) {
    const b: Record<string, unknown> = {};
    b.select = () => b;
    b.eq = () => b;
    b.order = () => b;
    b.limit = (n: number) => {
      state.limits.push(n);
      return b;
    };
    b.range = (from: number, to: number) => {
      state.ranges.push([from, to]);
      state.table = table;
      return Promise.resolve({ data: state.rows.slice(from, to + 1), error: null });
    };
    b.select = () => b;
    return b;
  }
  return { supabaseExternal: { from: (t: string) => builder(t) } };
});

import { listRisks } from '@/services/riskService';
import { listWorkspaceVulnerabilities } from '@/services/sbomService';
import { listGameDays } from '@/services/gameDayService';
import { listFreezeWindows } from '@/services/freezeWindowService';

const linhas = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `id-${i}` }));

beforeEach(() => {
  state.rows = [];
  state.ranges = [];
  state.limits = [];
  state.table = '';
});

describe('GRC — leitura completa onde a tela conta', () => {
  it.each([
    ['riscos', listRisks],
    ['vulnerabilidades', listWorkspaceVulnerabilities],
    ['game days', listGameDays],
    ['janelas de congelamento', listFreezeWindows],
  ])('%s devolve a lista inteira em páginas de 50', async (_nome, fn) => {
    state.rows = linhas(120);
    const out = await fn('ws-1');
    expect(out).toHaveLength(120);
    expect(state.ranges).toEqual([
      [0, 49],
      [50, 99],
      [100, 149],
    ]);
    expect(state.limits).toEqual([]);
  });

  it('para na primeira página incompleta', async () => {
    state.rows = linhas(30);
    const out = await listRisks('ws-1');
    expect(out).toHaveLength(30);
    expect(state.ranges).toEqual([[0, 49]]);
  });
});

describe('GRC — teto nas listagens de tabela', () => {
  it('lista de game days não usa limite fixo quando há mais de uma página', async () => {
    // guarda contra alguém "simplificar" a leitura completa para .limit(50)
    state.rows = linhas(51);
    const out = await listGameDays('ws-1');
    expect(out).toHaveLength(51);
  });
});
