/**
 * E140 — locale explicito e idioma fixo na tela.
 *
 * `toLocaleString()` sem locale usa o idioma do computador do cliente: o mesmo
 * numero aparece com virgula para um e com ponto para outro, e a data muda de
 * ordem. Este guarda falha em `toLocale*()` sem argumento de locale no `src`.
 * Os formatos de tela passam por `src/lib/format.ts` (ver formato-unico-ratchet).
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const RAIZ = process.cwd();
const LIB = "src/lib/format.ts";

// Chamada de locale sem o primeiro argumento (o locale): `toLocaleString(` seguido de `)` ou `{`.
const SEM_LOCALE = /\.toLocale(?:String|DateString|TimeString)\(\s*(?:\)|\{)/g;

function arquivos(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? arquivos(p) : /\.(ts|tsx)$/.test(p) ? [p] : [];
  });
}

export function auditar() {
  const achados = [];
  for (const arquivo of arquivos(join(RAIZ, "src"))) {
    const rel = relative(RAIZ, arquivo).replace(/\\/g, "/");
    if (rel === LIB || /\.test\.(ts|tsx)$/.test(rel)) continue;
    const fonte = readFileSync(arquivo, "utf8");
    for (const m of fonte.matchAll(SEM_LOCALE)) {
      const linha = fonte.slice(0, m.index).split("\n").length;
      achados.push({ arquivo: rel, linha });
    }
  }
  return achados;
}

const achados = auditar();
if (achados.length) {
  console.error(`toLocale sem locale explicito (idioma do computador vaza para a tela): ${achados.length}`);
  for (const a of achados.slice(0, 40)) console.error(`  ${a.arquivo}:${a.linha}`);
  process.exit(1);
}
console.log("toLocale sem locale explicito (idioma do computador vaza para a tela): 0");
