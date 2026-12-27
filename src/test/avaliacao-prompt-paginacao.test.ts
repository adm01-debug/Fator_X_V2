/**
 * Etapa 258 — telas de análise: paginar o que é listagem, teto no que é cálculo.
 *
 * A causa raiz do plano é a decisão de calcular no navegador: quem escreve tela
 * de análise não põe limite porque o limite parece errado. O corte é o mesmo da
 * 251/255 — **listagem** recebe página; **insumo de cálculo** recebe teto com
 * sinal. O que esta etapa não pode fazer é truncar em silêncio dados que viram
 * número na tela (score de avaliação, contagem de erro da evolução).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const state = {
  rows: [] as unknown[],
  count: 0,
  ranges: [] as Array<[number, number]>,
  selects: [] as string[],
};

vi.mock('@/integrations/supabase/externalClient', () => {
  function builder() {
    const res = { data: state.rows, error: null, count: state.count };
    const b: Record<string, unknown> = {};
    const self = () => b;
    b.select = (cols: string) => {
      state.selects.push(cols);
      return b;
    };
    b.eq = self;
    b.gte = self;
    b.order = self;
    b.range = (from: number, to: number) => {
      state.ranges.push([from, to]);
      return Promise.resolve(res);
    };
    b.insert = self;
    b.update = self;
    b.delete = self;
    b.single = () => Promise.resolve({ data: null, error: null });
    return b;
  }
  return { supabaseExternal: { from: () => builder() } };
});

vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { listAllPromptVersions } from '@/services/promptVersionService';
import { reflectAndEvolve, TRACES_WINDOW_CAP } from '@/services/agentEvolutionService';

describe('etapa 258 — prompt e evolução', () => {
  beforeEach(() => {
    state.rows = [];
    state.count = 0;
    state.ranges = [];
    state.selects = [];
  });

  it('listAllPromptVersions pagina por padrão 50 e devolve total', async () => {
    state.rows = [{ id: 'p1' }];
    state.count = 320;
    const r = await listAllPromptVersions();
    expect(state.ranges[0]).toEqual([0, 49]);
    expect(r.total).toBe(320);
  });

  it('listAllPromptVersions não baixa o texto do prompt (a listagem não o exibe)', async () => {
    await listAllPromptVersions();
    const cols = state.selects[0];
    expect(cols).not.toContain('*');
    expect(cols).not.toContain('content');
    expect(cols).toContain('change_summary');
  });

  it('listAllPromptVersions respeita offset explícito', async () => {
    await listAllPromptVersions({ limit: 10, offset: 30 });
    expect(state.ranges[0]).toEqual([30, 39]);
  });

  it('o teto de traces da evolução é o mesmo da janela de agregação', () => {
    // 5000 é o valor registrado no plano; mudar isso muda a base do relatório.
    expect(TRACES_WINDOW_CAP).toBe(5000);
  });

  it.each([
    ['cabe na janela', 2, false],
    ['passa do teto', TRACES_WINDOW_CAP + 1, true],
  ])('a evolução pede até o teto e avisa quando o período %s', async (_caso, total, parcial) => {
    state.rows = [
      { level: 'info', event: 'ok' },
      { level: 'info', event: 'ok' },
    ];
    state.count = total;
    const relatorio = await reflectAndEvolve('ag-1', 24);
    expect(state.ranges[0]).toEqual([0, TRACES_WINDOW_CAP - 1]);
    expect(relatorio.parcial).toBe(parcial);
  });
});
