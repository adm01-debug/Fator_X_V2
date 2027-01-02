/**
 * E133 — acao que so aparece no hover do mouse fica inacessivel para quem usa
 * teclado. Toda classe `opacity-0 group-hover:opacity-100` precisa de uma
 * contraparte de foco na mesma string:
 *   - `group-focus-within:opacity-100` quando e o container que reagrupa botoes;
 *   - `focus-visible:opacity-100` / `focus:opacity-100` / `focus-within:opacity-100`
 *     quando o proprio elemento (ou o botao dentro dele) recebe foco.
 * Icone decorativo leva `aria-hidden="true"` e nao precisa de foco proprio.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const RAIZ = process.cwd();
const REVELA = /(?:group-)?focus(?:-visible|-within)?:opacity-100/;

function arquivos(dir) {
  return readdirSync(dir).flatMap((nome) => {
    const p = join(dir, nome);
    return statSync(p).isDirectory() ? arquivos(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

/** Varre strings de className e devolve os trechos escondidos sem revelacao por foco. */
export function varrerFonte(fonte) {
  const problemas = [];
  const linhas = fonte.split("\n");
  linhas.forEach((linha, i) => {
    if (!/opacity-0\s+group-hover:opacity-100/.test(linha)) return;
    if (/aria-hidden="true"/.test(linha)) return;
    if (REVELA.test(linha)) return;
    problemas.push({ linha: i + 1, trecho: linha.trim().slice(0, 120) });
  });
  return problemas;
}

export function auditar(raiz = join(RAIZ, "src")) {
  const achados = [];
  for (const arquivo of arquivos(raiz)) {
    if (/\.test\.tsx$/.test(arquivo)) continue;
    for (const p of varrerFonte(readFileSync(arquivo, "utf8"))) {
      achados.push({ arquivo: relative(RAIZ, arquivo), ...p });
    }
  }
  return achados;
}

const achados = auditar();
if (achados.length) {
  console.error(`acoes so no hover sem revelacao por foco: ${achados.length}`);
  for (const a of achados) console.error(`  ${a.arquivo}:${a.linha} ${a.trecho}`);
  process.exit(1);
}
console.log("acoes so no hover sem revelacao por foco: 0");
