import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  MODELS,
  formatContextWindow,
  formatInputPer1M,
} from '@/components/agents/wizard/wizardConstants';
import { QUICK_AGENT_TEMPLATES } from '@/data/quickAgentTemplates';
import { LLM_PRICE_PER_1M } from '@/lib/llm-price-table.generated';

/**
 * Tabela de preco do front. E gerada de `_shared/ai-provider.ts` por
 * `node scripts/llm-price-table.mjs`, entao continua sendo a mesma fonte unica;
 * `pricing-tabela-unica.test.ts` garante que a copia nao divirja.
 */
function edgePrices(): Record<string, number> {
  const prices: Record<string, number> = {};
  for (const [id, [entrada]] of Object.entries(LLM_PRICE_PER_1M)) prices[id] = entrada;
  return prices;
}

describe('catalogo de modelos do wizard', () => {
  it('todo modelo recomendado por template tem card no wizard', () => {
    const ids = new Set(MODELS.map((m) => m.id));
    const faltando = Object.values(QUICK_AGENT_TEMPLATES)
      .map((t) => t.recommendedModel)
      .filter((id) => !ids.has(id));
    expect(faltando).toEqual([]);
  });

  it('preco do wizard espelha a tabela unica de ai-provider.ts', () => {
    const prices = edgePrices();
    const divergentes = MODELS.filter(
      (m) => m.inputPer1M !== undefined && prices[m.id] !== m.inputPer1M,
    ).map((m) => ({ id: m.id, wizard: m.inputPer1M, edge: prices[m.id] }));
    expect(divergentes).toEqual([]);
  });

  it('todo modelo do smart-model-router tem preco na tabela unica', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'supabase/functions/smart-model-router/index.ts'),
      'utf8',
    );
    const ids = [...src.matchAll(/\{ id: '([^']+)',\s+tier:/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(0);
    const prices = edgePrices();
    expect(ids.filter((id) => prices[id] === undefined)).toEqual([]);
  });

  it('formata janela de contexto em M/k e devolve null sem numero', () => {
    expect(formatContextWindow(1_000_000)).toBe('1M');
    expect(formatContextWindow(200_000)).toBe('200k');
    expect(formatContextWindow(undefined)).toBeNull();
    expect(formatContextWindow(0)).toBeNull();
  });

  it('formata preco de entrada por 1M com virgula e null sem preco', () => {
    expect(formatInputPer1M(0.075)).toBe('US$ 0,075');
    expect(formatInputPer1M(2.5)).toBe('US$ 2,50');
    expect(formatInputPer1M(undefined)).toBeNull();
  });
});
