/**
 * Etapa 199 do docs/qa/04-PLANO.md: o teto de custo da pesquisa nao existia de fato.
 * `totalCost` era `const 0` (nunca somado), o llm-gateway responde `tokens.total` e
 * `cost_usd` mas a edge lia `usage.total_tokens` (teto de tokens tambem em zero), e o
 * historico era gravado em colunas que nao existem (`result`, `total_cost`,
 * `latency_ms`) — o insert falhava e `oracle_history` ficava com 0 linhas.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(
  resolve(process.cwd(), 'supabase/functions/oracle-research/index.ts'),
  'utf8',
);

describe('oracle-research — orcamento real e historico persistido', () => {
  it('acumula o custo devolvido pelo gateway (nao `const 0`)', () => {
    expect(src).not.toMatch(/const totalCost = 0/);
    expect(src).toMatch(/let totalCost = 0/);
    expect(src).toMatch(/totalCost \+= costOf\(/);
  });

  it('para o laco quando estoura o teto de custo', () => {
    // O bloco é multi-linha: comparar uma linha só reprovava código correto.
    expect(src).toMatch(
      /if \(totalCost > maxCostUsd\) \{\s*stoppedReason = 'budget_cost';\s*break;\s*\}/,
    );
    expect(src).toMatch(/'budget_cost'/);
  });

  it('le `tokens.total`, que e o campo que o llm-gateway responde', () => {
    expect(src).not.toMatch(/usage\?\.total_tokens/);
    expect(src).toMatch(/function tokensOf/);
    expect(src).toMatch(/totalTokens \+= tokensOf\(/);
  });

  it('grava o historico nas colunas reais de oracle_history', () => {
    // Bloco do insert no historico: precisa ter `results` e as colunas reais.
    const start = src.indexOf(".from('oracle_history')");
    const insert = src.slice(start, src.indexOf('});', start));
    expect(insert).toMatch(/results: \{/);
    expect(insert).not.toMatch(/result: \{ report/);
    expect(insert).not.toMatch(/total_cost: /);
    expect(insert).not.toMatch(/\blatency_ms: totalLatency/);
    expect(src).toMatch(/results: \{/);
    expect(src).toMatch(/total_cost_usd: totalCost/);
    expect(src).toMatch(/total_latency_ms: totalLatency/);
    expect(src).toMatch(/user_id: user\.id/);
    expect(src).toMatch(/user_id: userIdForCatch/);
  });
});

describe('oracle-research — teto de tempo e custo da falha', () => {
  it('confere o tempo dentro da iteração, não só no início', () => {
    expect(src.match(/timeUp\(\)/g)?.length).toBeGreaterThanOrEqual(3);
    expect(src).toMatch(/if \(searchCut\) \{\s*stoppedReason = 'budget_time';/);
  });

  it('o histórico de uma falha grava o que já foi gasto, não zero', () => {
    const inicio = src.lastIndexOf(".from('oracle_history')");
    const insert = src.slice(inicio);
    expect(insert).toMatch(/total_cost_usd: totalCost/);
    expect(insert).toMatch(/total_tokens: totalTokens/);
  });
});
