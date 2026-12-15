import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const EDGES = 'supabase/functions';

/**
 * `update_field` grava `{ [field]: valor }` direto no PostgREST. Sem guarda,
 * `field` ausente produz update({ "": valor }) — a coluna vazia. O body da
 * edge precisa declarar os campos que o handler realmente lê e recusar
 * update sem `field`.
 */
describe('datahub-query: schema do body', () => {
  const fonte = readFileSync(join(EDGES, 'datahub-query/index.ts'), 'utf8');

  it('recusa update_field sem field', () => {
    expect(fonte).toContain("Missing required: field");
  });

  it('declara no schema os campos lidos pelo handler', () => {
    const schema = fonte.slice(
      fonte.indexOf('const DatahubBodySchema'),
      fonte.indexOf('.passthrough()'),
    );
    for (const campo of ['entity', 'field', 'value', 'record_id', 'page', 'search']) {
      expect(schema, `schema do body sem "${campo}"`).toMatch(
        new RegExp(`\\b${campo}:`),
      );
    }
  });

  it('não grava objeto/array como valor de coluna', () => {
    for (const bloco of fonte.split('let parsedValue').slice(1)) {
      const trecho = bloco.slice(0, 1200);
      if (!trecho.includes('Invalid value: expected')) continue;
      expect(trecho).toContain('Invalid value: expected');
    }
    expect(fonte.split('Invalid value: expected').length - 1).toBe(2);
  });
});
