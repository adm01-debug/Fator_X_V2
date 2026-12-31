/**
 * Etapa 255 — loadL1/loadL2 e as janelas temporais.
 *
 * Dois defeitos independentes:
 *
 * 1. `loadL1`/`loadL2` montavam um `.in('id', [...])` com todos os ids de uma
 *    vez. O PostgREST põe o `in` na URL; com algumas centenas de ids a URL
 *    estoura o limite do servidor e responde 414 — a busca semântica falha
 *    INTEIRA. Fatiar em lotes resolve sem perder nenhum item.
 *
 * 2. `getTemporalSnapshot` lia o período todo sem teto. Os gráficos agregam
 *    por janela, então paginar cortaria a série; a saída é teto + `count`
 *    exato + sinal `parcial`, que a tela precisa mostrar.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const { fromMock } = vi.hoisted(() => ({ fromMock: vi.fn() }));
const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { from: fromMock, rpc: rpcMock },
}));
vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { loadL1, loadL2 } from '@/services/contextTiersService';
import { getTemporalSnapshot } from '@/services/temporalKnowledgeService';

/** Builder em que `.in()` registra o lote e devolve as linhas correspondentes. */
function builderDeChunks(paginaPorId: Record<string, unknown>) {
  const selects: string[] = [];
  const lotes: string[][] = [];
  const b = {
    select: vi.fn(function (this: unknown, cols: string) {
      selects.push(cols);
      return b;
    }),
    in: vi.fn(function (this: unknown, _col: string, ids: string[]) {
      lotes.push(ids);
      return Promise.resolve({
        data: ids.map((id) => paginaPorId[id]).filter(Boolean),
        error: null,
      });
    }),
  };
  return { b, selects, lotes };
}

beforeEach(() => {
  fromMock.mockReset();
  rpcMock.mockReset();
});

describe('loadL1 / loadL2 — fatiamento do .in()', () => {
  it('pede mais de 200 ids em lotes separados e devolve todos os itens', async () => {
    const ids = Array.from({ length: 450 }, (_, i) => `c${i}`);
    const linha = (id: string) => ({
      id,
      document_id: 'd1',
      content: `conteudo ${id}`,
      token_count: 10,
      metadata: { collection_id: 'col-1' },
    });
    const porId: Record<string, unknown> = {};
    for (const id of ids) porId[id] = linha(id);

    const { b, lotes } = builderDeChunks(porId);
    fromMock.mockReturnValue(b);

    const tiers = await loadL2(ids);

    expect(lotes).toHaveLength(3);
    expect(lotes.every((l) => l.length <= 200)).toBe(true);
    expect(lotes.flat()).toHaveLength(450);
    expect(tiers).toHaveLength(450);
    expect(new Set(tiers.map((t) => t.chunk_id)).size).toBe(450);
  });

  it('loadL1 lê os tiers das colunas do banco e não baixa o conteúdo', async () => {
    const { b, selects } = builderDeChunks({
      c1: {
        id: 'c1',
        document_id: 'd1',
        l0_abstract: 'resumo',
        l1_overview: 'visão geral',
        token_count: 7,
        metadata: {},
      },
    });
    fromMock.mockReturnValue(b);

    const [tier] = await loadL1(['c1']);

    expect(tier.l0_abstract).toBe('resumo');
    expect(tier.l1_overview).toBe('visão geral');
    expect(tier.l2_content).toBe('');
    expect(selects[0]).not.toMatch(/\bcontent\b/);
  });

  it('lista vazia ou com ids repetidos não gera requisição inútil', async () => {
    const { b, lotes } = builderDeChunks({ c1: { id: 'c1', document_id: 'd1', content: 'a', token_count: 1, metadata: {} } });
    fromMock.mockReturnValue(b);

    expect(await loadL1([])).toEqual([]);
    expect(lotes).toHaveLength(0);

    await loadL1(['c1', 'c1', 'c1']);
    expect(lotes).toHaveLength(1);
    expect(lotes[0]).toEqual(['c1']);
  });
});

describe('getTemporalSnapshot — teto de varredura sinalizado', () => {
  function builderDeJanela(rows: unknown[], count: number) {
    const b = {
      select: vi.fn().mockReturnThis(),
      gte: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue({ data: rows, error: null, count }),
    };
    return b;
  }

  it('aplica teto e marca parcial quando o período tem mais linhas que o teto', async () => {
    const hoje = new Date().toISOString();
    const rows = [{ id: 'm1', created_at: hoje, relevance_score: 0.5 }];
    const b = builderDeJanela(rows, 9000);
    fromMock.mockReturnValue(b);

    const snap = await getTemporalSnapshot('7d');

    expect(b.range).toHaveBeenCalledWith(0, 4999);
    expect(snap.parcial).toBe(true);
  });

  it('não marca parcial quando tudo coube no teto', async () => {
    const hoje = new Date().toISOString();
    const b = builderDeJanela([{ id: 'm1', created_at: hoje, relevance_score: 0.5 }], 1);
    fromMock.mockReturnValue(b);

    const snap = await getTemporalSnapshot('7d');

    expect(snap.parcial).toBe(false);
  });
});
