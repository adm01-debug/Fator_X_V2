#!/usr/bin/env node
/**
 * Gera `src/lib/llm-price-table.generated.ts` a partir de `_shared/ai-provider.ts`.
 *
 * A edge `cost-calculator` e o front precisam do mesmo preco. Antes existiam duas listas, e elas
 * divergiram (`gemini-2.5-pro` de saida a 10 no front e 5 na edge). O front nao pode importar de
 * `supabase/` (quebra o bundle do Vite), entao a lista e GERADA — a fonte continua sendo uma so.
 *
 * Uso: node scripts/llm-price-table.mjs [--check]
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const FONTE = path.join(RAIZ, 'supabase/functions/_shared/ai-provider.ts');
const DESTINO = path.join(RAIZ, 'src/lib/llm-price-table.generated.ts');

const texto = await readFile(FONTE, 'utf8');
const inicio = texto.indexOf('const PRICES_PER_1M');
if (inicio < 0) throw new Error('PRICES_PER_1M nao encontrado em ai-provider.ts');
const bloco = texto.slice(inicio, texto.indexOf('\n};', inicio));

const NUMERO = String.raw`(\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+)`;
const ENTRADA = new RegExp(
  String.raw`(["'\x60])([^"'\x60]+)\1\s*:\s*\[\s*${NUMERO}\s*,\s*${NUMERO}\s*,?\s*\]`,
  'gi',
);
const semComentario = bloco.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const tabela = {};
for (const m of semComentario.matchAll(ENTRADA)) {
  tabela[m[2]] = [Number(m[3].replaceAll('_', '')), Number(m[4].replaceAll('_', ''))];
}
if (!Object.keys(tabela).length) throw new Error('nenhum preco extraido de PRICES_PER_1M');
// O --check compara o arquivo gerado com esta mesma extracao: entrada que ela nao entende sumia dos
// dois lados e saia "em dia". Toda entrada do bloco (cada `chave: [`) tem de ter sido lida.
const declaradas = [...semComentario.matchAll(/(?:["'`][^"'`\n]+["'`]|\b[A-Za-z_$][\w$]*)\s*:\s*\[(?!\s*number)/g)];
if (declaradas.length !== Object.keys(tabela).length) {
  const lidas = new Set(Object.keys(tabela));
  const perdidas = declaradas
    .map((m) => m[0].replace(/\s*:\s*\[$/, '').replace(/^["'`]|["'`]$/g, ''))
    .filter((chave) => !lidas.has(chave));
  throw new Error(
    `PRICES_PER_1M tem ${declaradas.length} entradas e so ${lidas.size} foram lidas` +
      (perdidas.length ? ` (nao lidas: ${perdidas.join(', ')})` : ' (chave repetida?)'),
  );
}

const linhas = Object.entries(tabela)
  .map(([id, [pu, pc]]) => `  ${JSON.stringify(id)}: [${pu}, ${pc}],`)
  .join('\n');

const saida = `// ARQUIVO GERADO — nao editar. Fonte: supabase/functions/_shared/ai-provider.ts.
// Regenere com: node scripts/llm-price-table.mjs
//
// Reserva local do front quando a edge cost-calculator esta indisponivel. Mesma unidade da fonte:
// USD por 1 milhao de tokens.

export const LLM_PRICE_PER_1M: Record<string, [number, number]> = {
${linhas}
};
`;

const check = process.argv.includes('--check');
let atual = null;
try {
  atual = await readFile(DESTINO, 'utf8');
} catch {
  atual = null;
}

if (check) {
  if (atual !== saida) {
    console.error('llm-price-table.generated.ts desatualizado. Rode: node scripts/llm-price-table.mjs');
    process.exit(1);
  }
  console.log(`Tabela de preco do front em dia: ${Object.keys(tabela).length} modelos.`);
} else {
  await writeFile(DESTINO, saida);
  console.log(`Gerado ${path.relative(RAIZ, DESTINO)} com ${Object.keys(tabela).length} modelos.`);
}