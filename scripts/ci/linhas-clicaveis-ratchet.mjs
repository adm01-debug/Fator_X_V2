/**
 * E134 — linha/cartao clicavel so responde ao mouse. Se o container tem `onClick`,
 * o item precisa de um descendente que receba foco e ative por teclado
 * (`<button>`, `<a href>`, `role="button" tabIndex={0}` ou um componente que ja
 * seja focavel, como `Button` ou `Link`).
 *
 * Aceite: 0 containers com clique sem descendente focavel.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const RAIZ = process.cwd();
const CONTAINER = /<(TableRow|tr|div|li|Card)\b[^>]*\bonClick=/;
const FOCAVEL = /<button\b|<a\b[^>]*href=|\brole="button"|<Button\b|<Link\b|<a\s*$/;

function arquivos(dir) {
  return readdirSync(dir).flatMap((nome) => {
    const p = join(dir, nome);
    return statSync(p).isDirectory() ? arquivos(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

/** Devolve os containers clicaveis do arquivo e se o bloco tem alvo focavel. */
export function varrerFonte(fonte) {
  const problemas = [];
  const linhas = fonte.split("\n");
  linhas.forEach((linha, i) => {
    if (!CONTAINER.test(linha)) return;
    const bloco = linhas.slice(i, i + 120).join("\n");
    if (FOCAVEL.test(bloco.split("\n").slice(0, 60).join("\n"))) return;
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
  console.error(`linhas clicaveis sem alvo focavel: ${achados.length}`);
  for (const a of achados) console.error(`  ${a.arquivo}:${a.linha} ${a.trecho}`);
  process.exit(1);
}
console.log("linhas clicaveis sem alvo focavel: 0");
