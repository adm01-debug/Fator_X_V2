/**
 * E139 — um formato so para numero, dinheiro e data.
 *
 * Toda funcao local que monta data ou moeda (`formatDate`, `fmtDate`, `formatWhen`,
 * `formatCurrency`...) precisa virar importacao de `src/lib/format.ts`. Este guarda
 * falha em declaracao local fora da lib, no lugar e nas exportacoes de servico.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const RAIZ = process.cwd();
const LIB = "src/lib/format.ts";

// Formatos que sempre passam por `src/lib/format.ts`.
const NOMES = new Set([
  "formatDate",
  "formatarData",
  "formatDateTime",
  "fmtDate",
  "formatWhen",
  "fmtDateTime",
  "formatMoney",
  "formatCurrency",
  "formatBrl",
  "formatBRL",
  "formatUsd",
  "formatUSD",
  "fmtUsd",
  "fmtBrl",
]);

// Modulos que geram arquivo para outra ferramenta mantem formato proprio (ISO/CSV).
const EXCECOES = new Set([
  "src/lib/templateEngine.ts", // nomes de arquivo gerados: AAAA-MM-DD
  "src/lib/skills/calibrationCsv.ts", // CSV: data ISO
]);

function arquivos(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? arquivos(p) : /\.(ts|tsx)$/.test(p) ? [p] : [];
  });
}

// `function nome(`, `const nome = (`, `const nome = function` e as arrow de uma linha.
// A declaracao de tipo (`: string`) e opcional; `= formatX(` so delega para a lib e nao conta.
const DECLARACAO =
  /(?:^|\n)\s*(?:export\s+)?(?:function\s+([A-Za-z_$][\w$]*)\s*\(|(?:const|let)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:\(|function\b))/g;

export function auditar() {
  const achados = [];
  for (const arquivo of arquivos(join(RAIZ, "src"))) {
    const rel = relative(RAIZ, arquivo).replace(/\\/g, "/");
    if (rel === LIB || /\.test\.(ts|tsx)$/.test(rel) || EXCECOES.has(rel)) continue;
    const fonte = readFileSync(arquivo, "utf8");
    for (const m of fonte.matchAll(DECLARACAO)) {
      const nome = m[1] ?? m[2];
      if (!NOMES.has(nome)) continue;
      const linha = fonte.slice(0, m.index).split("\n").length;
      // Uma linha que so chama a lib (`= formatMoney(`) e a propria delegacao: vale.
      // Delegacao para a lib: o corpo (entre `=` e `;`) chama um formatador de `src/lib/format.ts`.
      // A funcao pode ter guardas antes da chamada (`sem preco`), entao vale ate 400 caracteres.
      const corpo = fonte.slice(m.index, m.index + 400);
      if (/format(?:Date|Money|Number|Percent|Duration|Relative)[A-Za-z]*\(/.test(corpo)) {
        continue;
      }
      achados.push({ arquivo: rel, linha, nome });
    }
  }
  return achados;
}

const achados = auditar();
if (achados.length) {
  console.error(`formatos de data ou moeda declarados fora de ${LIB}: ${achados.length}`);
  for (const a of achados.slice(0, 40)) console.error(`  ${a.arquivo}:${a.linha} ${a.nome}`);
  process.exit(1);
}
console.log(`formatos de data ou moeda declarados fora de ${LIB}: 0`);
