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
    // O schema saiu do index.ts para `_shared/contracts.ts` (contrato 422 versionado,
    // commit e0dae1b): a edge agora chama `parseBody(req, DatahubQueryContracts, ...)`.
    // O guard segue o schema para onde ele foi, em vez de afrouxar a asserção.
    const contratos = readFileSync(join(EDGES, '_shared/contracts.ts'), 'utf8');
    expect(fonte).toContain('parseBody(req, DatahubQueryContracts');
    const inicio = contratos.indexOf('export const DatahubQueryContracts');
    expect(inicio, 'DatahubQueryContracts não existe em _shared/contracts.ts').toBeGreaterThan(-1);
    const schema = contratos.slice(inicio, contratos.indexOf('.passthrough()', inicio));
    for (const campo of ['entity', 'field', 'value', 'record_id', 'page', 'search']) {
      expect(schema, `schema do body sem "${campo}"`).toMatch(
        new RegExp(`\\b${campo}:`),
      );
    }
  });

  it('não grava objeto/array como valor de coluna', () => {
    const blocos = fonte.split('let parsedValue').slice(1);
    expect(blocos).toHaveLength(2);
    for (const bloco of blocos) {
      // A recusa tem de vir ANTES da gravação que usa o valor.
      const gravacao = bloco.search(/\[(?:field|\w*[fF]ield\w*)\]:\s*parsedValue/);
      const recusa = bloco.search(/else \{\s*return new Response\(\s*JSON\.stringify\(\{ error: 'Invalid value: expected/);
      expect(gravacao, 'gravação de parsedValue não encontrada').toBeGreaterThan(-1);
      expect(recusa, 'objeto/array chega à gravação sem recusa').toBeGreaterThan(-1);
      expect(recusa).toBeLessThan(gravacao);
    }
  });
});
