/**
 * E138 — grade de colunas fixas quebra no celular.
 *
 * `grid-cols-2` vira `grid-cols-1 sm:grid-cols-2`; `grid-cols-3` e `grid-cols-4`
 * viram `grid-cols-2 lg:grid-cols-N`. Toda ocorrencia sem variante de largura
 * falha aqui, com excecao declarada abaixo (medidor de 3 numeros curtos).
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const RAIZ = process.cwd();

// Medidores compactos (numero + rotulo curto) cabem em 3 colunas no celular.
const EXCECOES = new Map([["src/components/knowledge/RealtimeVectorCharts.tsx", 2]]);

function arquivos(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? arquivos(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

/**
 * Remove `grid-cols-N`s que ja tem versao responsiva na mesma string:
 * `grid-cols-2 lg:grid-cols-4` esta resolvido (2 no celular, 4 no desktop).
 */
export function semVersaoResponsiva(classe) {
  const tokens = classe.split(/\s+/).filter(Boolean);
  // Larguras de onde a grade realmente cresce (tem mais de uma coluna declarada).
  const larguras = tokens
    .map((t) => t.match(/^(?:(.+):)?grid-cols-(\d+)$/))
    .filter(Boolean)
    .filter(([, , n]) => Number(n) > 1)
    .map(([, bp]) => bp ?? "base");

  const fixas = tokens.filter((t) => /^grid-cols-[234]$/.test(t));
  // Duas colunas a partir do menor tamanho (base ou sm) e o celular ok.
  const duasColunasCedo = larguras.includes("base") || larguras.includes("sm");
  return fixas.filter((t) => (t === "grid-cols-2" ? !duasColunasCedo : true));
}

export function auditar() {
  const achados = [];
  for (const arquivo of arquivos(join(RAIZ, "src"))) {
    if (/\.test\.tsx$/.test(arquivo)) continue;
    const rel = relative(RAIZ, arquivo).replace(/\\/g, "/");
    const fonte = readFileSync(arquivo, "utf8");
    let permitidas = EXCECOES.get(rel) ?? 0;
    fonte.split("\n").forEach((linha, i) => {
      // Cada string de classe da linha; a comparacao de breakpoints vale dentro dela.
      for (const classe of linha.match(/["'`]([^"'`]*)["'`]/g) ?? []) {
        for (const fixa of semVersaoResponsiva(classe.slice(1, -1))) {
          if (permitidas > 0) {
            permitidas -= 1;
            continue;
          }
          achados.push({ arquivo: rel, linha: i + 1, valor: fixa });
        }
      }
    });
  }
  return achados;
}

const achados = auditar();
if (achados.length) {
  console.error(`grades de colunas fixas sem versao para celular: ${achados.length}`);
  for (const a of achados.slice(0, 40)) console.error(`  ${a.arquivo}:${a.linha} ${a.valor}`);
  process.exit(1);
}
console.log("grades de colunas fixas sem versao para celular: 0");
