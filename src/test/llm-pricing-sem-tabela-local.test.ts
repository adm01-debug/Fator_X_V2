/**
 * Etapa 125 (COST-03): o front NAO mantem tabela de preco propria.
 *
 * Antes existia `LLM_PRICING` com 10 modelos que o sistema nao chama, e
 * `getModelPrice` devolvia `google/gemini-2.5-flash` por fallback — bastava o
 * modelo nao estar na tabela para a tela exibir um custo inventado.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  LLM_MODELS,
  costFromTokens,
  getModelPrice,
  listModelPrices,
} from '@/lib/llmPricing';

describe('etapa 125 — preco da IA tem fonte unica', () => {
  it('nao exporta mais a tabela de precos local', async () => {
    const mod = await import('@/lib/llmPricing');
    expect('LLM_PRICING' in mod).toBe(false);
  });

  it('catálogo nao carrega preco nenhum (preco vem de model_pricing)', () => {
    expect(LLM_MODELS.length).toBeGreaterThan(0);
    for (const m of LLM_MODELS) {
      expect(m.input_per_million).toBeNull();
      expect(m.output_per_million).toBeNull();
    }
  });

  it('modelo desconhecido devolve null em vez de inventar outro modelo', () => {
    expect(getModelPrice('modelo/que-nao-existe')).toBeNull();
    expect(getModelPrice(undefined)).toBeNull();
    expect(getModelPrice(null)).toBeNull();
    // o fallback antigo era exatamente este modelo
    expect(getModelPrice('modelo/que-nao-existe')?.model).not.toBe(
      'google/gemini-2.5-flash',
    );
  });

  it('custo sem preco e desconhecido (NaN), nunca zero', () => {
    expect(Number.isNaN(costFromTokens(null, 1000, 500))).toBe(true);
    expect(
      Number.isNaN(
        costFromTokens(
          { input_per_million: null, output_per_million: null },
          1000,
          500,
        ),
      ),
    ).toBe(true);
  });

  it('custo com preco continua exato por 1M de tokens', () => {
    const custo = costFromTokens(
      { input_per_million: 0.28, output_per_million: 0.42 },
      1_000_000,
      1_000_000,
    );
    expect(custo).toBeCloseTo(0.7, 10);
    expect(Number.isNaN(costFromTokens(null, 0, 0))).toBe(true);
  });

  it('listModelPrices usa o catalogo sem preco', () => {
    expect(listModelPrices()).toEqual(LLM_MODELS);
  });

  it('nenhum arquivo do front declara preco de token hardcoded', () => {
    const raiz = resolve(process.cwd(), 'src');
    const arquivos = [
      'lib/llmPricing.ts',
      'services/costCalculatorService.ts',
      'hooks/useCostEstimate.ts',
    ];
    for (const rel of arquivos) {
      const conteudo = readFileSync(resolve(raiz, rel), 'utf8');
      const declaracao = conteudo.match(/(?:const|let)\s+\w*(?:PRICE|PRICING)\w*\s*[:=]/gi) ?? [];
      const comNumero = declaracao.filter((d) =>
        /PRICES_PER_1M|LLM_PRICING|PRICE_TABLE/i.test(d),
      );
      expect(comNumero, `${rel} voltou a declarar tabela de preco`).toEqual([]);
    }
  });
});
