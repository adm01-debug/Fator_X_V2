/**
 * Contrato de coluna nos services que passaram a usar `from()` tipado.
 *
 * Motivação (defeito real, medido ao regenerar o `types.ts` na etapa 167):
 * `initiateHandoff` gravava `reason_text` e `priority` em `workflow_handoffs`,
 * colunas que o banco não tem. Enquanto o acesso era por `fromTable()` — um
 * `SupabaseClient` relaxado — o compilador não olhava o payload e o PostgREST
 * respondia `PGRST204` só em runtime. Com `from()` tipado a divergência vira
 * erro de compilação; este teste impede que ela volte sem ninguém notar.
 *
 * As colunas são lidas do `types.ts` gerado do banco real, que é a lista
 * autoritativa — não de uma cópia à mão.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const TYPES = readFileSync('src/integrations/supabase/types.ts', 'utf8');

/** Colunas de `Row:` da tabela, como o banco as declara. */
function colunasDa(tabela: string): Set<string> {
  const inicio = TYPES.indexOf(`\n      ${tabela}: {`);
  expect(inicio, `tabela ${tabela} ausente do types.ts`).toBeGreaterThan(-1);
  const row = TYPES.indexOf('        Row: {', inicio);
  const fim = TYPES.indexOf('\n        }', row);
  expect(row, `bloco Row de ${tabela} não encontrado`).toBeGreaterThan(inicio);
  return new Set([...TYPES.slice(row, fim).matchAll(/^ {10}([a-z0-9_]+)\??:/gm)].map((m) => m[1]));
}

/**
 * Colunas citadas em `.eq()/.order()/.or()` agrupadas pela tabela do `.from()`
 * imediatamente anterior — um service toca mais de uma tabela e comparar tudo
 * contra uma só acusaria coluna errada (foi o que aconteceu na primeira versão).
 */
function colunasPorTabela(arquivo: string): Map<string, string[]> {
  const fonte = readFileSync(arquivo, 'utf8');
  const out = new Map<string, string[]>();
  const re =
    /\.from\(\s*['"`]([a-z0-9_]+)['"`][\s\S]{0,400}?\.(?:eq|neq|order|lte|gte)\(\s*(?:asColumn\()?['"`]([a-z0-9_]+)['"`]/g;
  for (const m of fonte.matchAll(re)) {
    const [, tabela, coluna] = m;
    out.set(tabela, [...(out.get(tabela) ?? []), coluna]);
  }
  return out;
}

const CASOS: Array<{ arquivo: string; tabelas: string[] }> = [
  { arquivo: 'src/services/agentHandoffService.ts', tabelas: ['workflow_handoffs'] },
  {
    arquivo: 'src/services/workflowCheckpointService.ts',
    tabelas: ['workflow_executions', 'workflow_checkpoints'],
  },
];

describe('colunas usadas nos services tipados existem no banco', () => {
  it.each(CASOS)('$arquivo usa só colunas reais das tabelas que toca', ({ arquivo, tabelas }) => {
    const usadas = colunasPorTabela(arquivo);
    expect(usadas.size, 'nenhuma coluna encontrada — regex quebrada?').toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const tabela of tabelas) {
      const reais = colunasDa(tabela);
      expect(reais.size).toBeGreaterThan(5);
      for (const coluna of new Set(usadas.get(tabela) ?? [])) {
        if (!reais.has(coluna)) offenders.push(`${tabela}.${coluna}`);
      }
    }
    expect(offenders, `colunas inexistentes: ${offenders.join(', ')}`).toEqual([]);
  });

  it('detecta coluna inventada (prova negativa do guard)', () => {
    const reais = colunasDa('workflow_handoffs');
    // Os dois nomes que o código realmente gravava e o banco nunca teve.
    expect(reais.has('reason_text')).toBe(false);
    expect(reais.has('priority')).toBe(false);
  });
});
