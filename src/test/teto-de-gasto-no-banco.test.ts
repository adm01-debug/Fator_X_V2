/**
 * Teto de gasto da IA — recado 11560 do mural (tarefa #282 do Promo_Ecossistema).
 *
 * Dois defeitos medidos no `llm-gateway`:
 *  1. a soma vinha de `.select('cost_usd')` sem paginação — o PostgREST devolve no máximo 1000
 *     linhas; acima disso a soma ficava menor que a real e o teto não segurava (1500 linhas ×
 *     US$ 0,005 = US$ 7,50 no banco contra US$ 5,00 nas primeiras 1000);
 *  2. duas chamadas simultâneas liam o mesmo total abaixo do teto e as duas gastavam.
 *
 * O bloco testado é EXTRAÍDO do `supabase/functions/llm-gateway/index.ts` real (do `export function
 * tetoEmUsd` até o marcador do `checkBudget`) — o Deno não roda dentro do vitest por causa do
 * `import ... from 'https://...'`, então nada é copiado à mão: se o gateway mudar o bloco, o teste
 * muda junto e falha se o comportamento quebrar.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// O bloco gerado nasce do gateway real: se o arquivo de apoio sumir ou ficar velho, o teste o
// reescreve antes de importar (a fonte da verdade e sempre o gateway).
const GERADO = resolve(__dirname, 'teto-bloco-gerado.ts');
function geraBloco(): void {
  const prov = readFileSync(resolve(RAIZ, 'supabase/functions/_shared/ai-provider.ts'), 'utf8');
  const a = FONTE.indexOf('export function tetoEmUsd');
  const b = FONTE.indexOf('// ═══ Budget Check');
  const ateFim = (text: string, marca: string): string => {
    const i = text.indexOf(marca);
    if (i < 0) throw new Error('nao achei ' + marca);
    let nivel = 0;
    for (let k = text.indexOf('{', i); k < text.length; k++) {
      if (text[k] === '{') nivel++;
      else if (text[k] === '}') { nivel--; if (nivel === 0) return text.slice(i, k + 1); }
    }
    throw new Error('bloco nao fechou ' + marca);
  };
  const precos = ateFim(prov, 'const PRICES_PER_1M').replace(/^const /, 'export const ');
  const fi = prov.indexOf('FALLBACK_PRICE_PER_1M');
  const fallback = prov.slice(prov.lastIndexOf('export const ', fi), prov.indexOf(';', fi) + 1);
  const custo = ateFim(prov, 'export function aiCostUsd');
  const ts = '// GUARD: arquivo GERADO por teto-de-gasto-no-banco.test.ts a partir de ai-provider.ts + llm-gateway/index.ts. Nao editar a mao.\n' +
    'type SupabaseClient = { rpc: (nome: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> };\n' +
    'declare const Deno: { env: { get: (nome: string) => string | undefined } };\n' +
    [precos, fallback, custo].join('\n') + '\n' + FONTE.slice(a, b).replace(/\(err: unknown\)/g, '(_err: unknown)').replace(/console\.warn\([^;]*\);/g, 'void 0; // aviso silenciado no arquivo gerado');
  writeFileSync(GERADO, ts);
}

const RAIZ = resolve(__dirname, '../..');
const FONTE = readFileSync(resolve(RAIZ, 'supabase/functions/llm-gateway/index.ts'), 'utf8');

interface Modulo {
  tetoEmUsd: () => number;
  tokensDeEntradaEstimados: (mensagens: Array<{ content?: unknown }>) => number;
  custoMaximoEstimado: (model: string, entrada: number, saida: number) => number;
  tetoDeGasto: (
    sb: unknown,
    teto?: number,
  ) => Promise<{ allowed: boolean; reason?: string; gasto: number }>;
  reservarGasto: (
    sb: unknown,
    p: { model: string; tokensEntrada: number; maxTokens: number; workspaceId?: string; teto?: number },
  ) => Promise<{ allowed: boolean; reason?: string; reservaId: string | null; estimado: number }>;
  liberarGasto: (sb: unknown, id: string | null) => Promise<void>;
}

geraBloco();

let m: Modulo;

beforeAll(async () => {
  m = (await import('./teto-bloco-gerado')) as unknown as Modulo;
});

describe('teto de gasto — a soma vem do banco, não de 1000 linhas do PostgREST', () => {
  const chamadas: unknown[][] = [];
  const cliente = {
    rpc: (...args: unknown[]) => {
      chamadas.push(args);
      return Promise.resolve({ data: 1.25, error: null });
    },
  };

  beforeEach(() => {
    chamadas.length = 0;
  });

  it('o gateway chama ia_gasto_total e NÃO lê usage_records', () => {
    expect(FONTE).toMatch(/rpc\('ia_gasto_total'\)/);
    expect(FONTE).not.toMatch(/\.from\('usage_records'\)[\s\S]{0,80}\.select\('cost_usd'\)/);
  });

  it('soma pela RPC ia_gasto_total: 1.25 abaixo de 5 libera', async () => {
    await expect(m.tetoDeGasto(cliente, 5)).resolves.toEqual({ allowed: true, gasto: 1.25 });
    expect(chamadas[0]).toEqual(['ia_gasto_total']);
  });

  it('1500 registros somando US$ 7,50 barram (as 1000 linhas do PostgREST somariam US$ 5,00)', async () => {
    const r = await m.tetoDeGasto(
      { rpc: async () => ({ data: 7.5, error: null }) },
      5,
    );
    expect(r.allowed).toBe(false);
    expect(r.reason).toMatch(/^teto_gasto_excedido/);
  });

  it('exatamente no teto já recusa', async () => {
    const r = await m.tetoDeGasto({ rpc: async () => ({ data: 5, error: null }) }, 5);
    expect(r.allowed).toBe(false);
  });

  it.each([
    ['erro do banco', { data: null, error: { message: 'sem conexão' } }],
    ['valor não numérico', { data: 'muitos', error: null }],
    ['sem dado', { data: undefined, error: null }],
  ])('não conseguiu medir (%s) → recusa, não libera', async (_caso, resposta) => {
    const r = await m.tetoDeGasto({ rpc: async () => resposta }, 5);
    expect(r.allowed).toBe(false);
    expect(r.reason).toMatch(/^teto_gasto_nao_medido/);
  });
});

describe('reserva antes da chamada — duas simultâneas não passam juntas', () => {
  it('reserva o custo máximo do modelo e devolve a reserva', async () => {
    const rpc = vi.fn(async () => ({ data: 'reserva-1', error: null }));
    const r = await m.reservarGasto({ rpc }, { model: 'deepseek-flash', tokensEntrada: 1200, maxTokens: 4000, teto: 5 });
    expect(r.allowed).toBe(true);
    expect(r.reservaId).toBe('reserva-1');
    expect(rpc).toHaveBeenCalledWith(
      'ia_reservar_gasto',
      expect.objectContaining({ p_estimado_usd: r.estimado, p_teto_usd: 5, p_modelo: 'deepseek-flash' }),
    );
    expect(r.estimado).toBeGreaterThan(0);
    expect(r.estimado).toBeCloseTo(m.custoMaximoEstimado('deepseek-flash', 1200, 4000), 12);
  });

  it('sem espaço no teto a reserva devolve null e a chamada é barrada', async () => {
    const r = await m.reservarGasto(
      { rpc: vi.fn(async () => ({ data: null, error: null })) },
      { model: 'deepseek-flash', tokensEntrada: 10, maxTokens: 10 },
    );
    expect(r.allowed).toBe(false);
    expect(r.reservaId).toBeNull();
    expect(r.reason).toMatch(/^teto_gasto_excedido/);
  });

  it('erro na reserva não libera a chamada', async () => {
    const r = await m.reservarGasto(
      { rpc: vi.fn(async () => ({ data: null, error: { message: 'sem conexão' } })) },
      { model: 'deepseek-flash', tokensEntrada: 10, maxTokens: 10 },
    );
    expect(r.allowed).toBe(false);
    expect(r.reason).toMatch(/^teto_gasto_nao_medido/);
  });

  it('o gateway reserva ANTES do modelo e recusa com 402 quando a reserva não cabe', () => {
    // A reserva acontece depois do chain e do texto, antes do stream: o índice de `reservarGasto(`
    // no handler precisa vir antes do primeiro `recordUsage`.
    const corpo = FONTE.slice(FONTE.indexOf("serveComTelemetria('llm-gateway'"));
    const reserva = corpo.indexOf('reservarGasto(');
    const grava = corpo.indexOf('recordUsage(');
    expect(reserva).toBeGreaterThan(0);
    expect(grava).toBeGreaterThan(0);
    expect(reserva).toBeLessThan(grava);
    // A recusa por teto/nao-medido vira 402 (Budget exceeded), antes de chamar o provedor.
    expect(corpo).toMatch(/if \(!reserva\.allowed\)[\s\S]{0,200}status: 402/);
    expect(FONTE).toMatch(/liberarGasto\(supabase, reservaId\)|liberarReserva/);
  });
});

describe('liberação da reserva', () => {
  it('chama ia_liberar_gasto com o id', async () => {
    const rpc = vi.fn(async () => ({ data: true, error: null }));
    await m.liberarGasto({ rpc }, 'reserva-1');
    expect(rpc).toHaveBeenCalledWith('ia_liberar_gasto', { p_reserva_id: 'reserva-1' });
  });

  it('sem id não chama nada', async () => {
    const rpc = vi.fn();
    await m.liberarGasto({ rpc }, null);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('falha ao liberar não lança (a validade da reserva resolve depois)', async () => {
    await expect(
      m.liberarGasto({ rpc: async () => ({ data: null, error: { message: 'boom' } }) }, 'reserva-1'),
    ).resolves.toBeUndefined();
  });
});

describe('estimativa do custo máximo', () => {
  it('modelo com preço conhecido usa a tabela do repositório (deepseek-flash: 0,15 entrada / 0,60 saída por 1M)', () => {
    expect(m.custoMaximoEstimado('deepseek-flash', 1_000_000, 0)).toBeCloseTo(0.15, 6);
    expect(m.custoMaximoEstimado('deepseek-flash', 0, 1_000_000)).toBeCloseTo(0.6, 6);
  });

  it('modelo sem preço cai no preço de chute — nunca zero (zero furaria o teto)', () => {
    expect(m.custoMaximoEstimado('modelo-inexistente-xyz', 1000, 4000)).toBeGreaterThan(0);
  });

  it('tokens de entrada contam o texto de todas as mensagens', () => {
    expect(m.tokensDeEntradaEstimados([{ content: 'abcd'.repeat(100) }])).toBeGreaterThan(90);
    expect(m.tokensDeEntradaEstimados([])).toBeGreaterThanOrEqual(0);
  });
});
