/**
 * Guard estático: os limites da pesquisa profunda têm de ser os mesmos no front
 * e na edge.
 *
 * Contexto (por que este arquivo existe): o diálogo de configuração
 * (`src/lib/validations/researchConfig.ts`) aceitava teto de custo de USD 50 e
 * a edge (`oracle-research`) recusava acima de USD 20. O usuário salvava 50,
 * via "Máximo USD 50.00" como se estivesse válido, e toda pesquisa seguinte era
 * recusada pelo schema do servidor — sem nada ligando o erro à tela onde o
 * número foi salvo (etapa 200 do docs/qa/04-PLANO.md).
 *
 * Os dois schemas são escritos à mão, em runtimes diferentes, e nada os
 * comparava. O guard é estático (lê os arquivos, não executa o código) pelo
 * mesmo motivo de `architecture-dual-client.test.ts`: a divergência é barata de
 * reintroduzir e cara de detectar.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const front = readFileSync(
  resolve(process.cwd(), 'src/lib/validations/researchConfig.ts'),
  'utf-8',
);
const edge = readFileSync(
  resolve(process.cwd(), 'supabase/functions/oracle-research/index.ts'),
  'utf-8',
);

function num(re: RegExp, src: string, label: string): number {
  const m = src.match(re);
  if (!m) throw new Error(`não achei ${label}`);
  return Number(m[1].replace(/_/g, ''));
}

// O front guarda latência em SEGUNDOS (`maxLatencySec`) e a edge em
// MILISSEGUNDOS (`max_latency_ms`) — a comparação converte. Sem isso o guard
// acusaria um falso positivo de 1000x.
const casos = [
  {
    campo: 'max_tokens',
    frontMin: num(/maxTokens[\s\S]{0,160}?\.min\(([\d_]+)/, front, 'maxTokens.min'),
    frontMax: num(/maxTokens[\s\S]{0,160}?\.max\(([\d_]+)/, front, 'maxTokens.max'),
    edgeMin: num(/max_tokens:[^\n]*?\.min\(([\d_]+)/, edge, 'max_tokens.min'),
    edgeMax: num(/max_tokens:[^\n]*?\.max\(([\d_]+)/, edge, 'max_tokens.max'),
    fator: 1,
  },
  {
    campo: 'max_sources',
    frontMin: num(/maxSources[\s\S]{0,160}?\.min\(([\d_]+)/, front, 'maxSources.min'),
    frontMax: num(/maxSources[\s\S]{0,160}?\.max\(([\d_]+)/, front, 'maxSources.max'),
    edgeMin: num(/max_sources:[^\n]*?\.min\(([\d_]+)/, edge, 'max_sources.min'),
    edgeMax: num(/max_sources:[^\n]*?\.max\(([\d_]+)/, edge, 'max_sources.max'),
    fator: 1,
  },
  {
    campo: 'max_latency',
    frontMin: num(/maxLatencySec[\s\S]{0,160}?\.min\(([\d_]+)/, front, 'maxLatencySec.min'),
    frontMax: num(/maxLatencySec[\s\S]{0,160}?\.max\(([\d_]+)/, front, 'maxLatencySec.max'),
    edgeMin: num(/max_latency_ms:[^\n]*?\.min\(([\d_]+)/, edge, 'max_latency_ms.min'),
    edgeMax: num(/max_latency_ms:[^\n]*?\.max\(([\d_]+)/, edge, 'max_latency_ms.max'),
    fator: 1000,
  },
  {
    campo: 'max_cost_usd',
    frontMin: num(/maxCostUsd[\s\S]{0,400}?\.min\(([\d.]+)/, front, 'maxCostUsd.min'),
    frontMax: num(/maxCostUsd[\s\S]{0,400}?\.max\(([\d.]+)/, front, 'maxCostUsd.max'),
    edgeMin: num(/max_cost_usd:[^\n]*?\.min\(([\d.]+)/, edge, 'max_cost_usd.min'),
    edgeMax: num(/max_cost_usd:[^\n]*?\.max\(([\d.]+)/, edge, 'max_cost_usd.max'),
    fator: 1,
  },
];

describe('limites da pesquisa profunda — front × edge', () => {
  it.each(casos)('$campo tem o mesmo mínimo e máximo nos dois lados', (c) => {
    expect(c.frontMin * c.fator).toBe(c.edgeMin);
    expect(c.frontMax * c.fator).toBe(c.edgeMax);
  });
});
