/**
 * E136 — o texto de apoio apagado (`text-muted-foreground/20` a `/60`) cai
 * abaixo do contraste minimo. Regra: `text-muted-foreground` sem opacidade.
 *
 * Unica excecao: icone decorativo dentro de um `sr-only`/`aria-hidden` contexto
 * ja coberto, e o separador tipografico `·` (que nao transmite informacao).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const RAIZ = process.cwd();
const BAIXA = /text-muted-foreground\/(?:20|30|40|50|60)\b/;
const SEPARADOR = /text-muted-foreground\/40 mx-1">·</;

function arquivos(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? arquivos(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

export function varrerFonte(fonte) {
  const achados = [];
  fonte.split("\n").forEach((linha, i) => {
    if (!BAIXA.test(linha) || SEPARADOR.test(linha)) return;
    achados.push({ linha: i + 1, trecho: linha.trim().slice(0, 120) });
  });
  return achados;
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
  console.error(`texto de apoio abaixo do contraste minimo: ${achados.length}`);
  for (const a of achados) console.error(`  ${a.arquivo}:${a.linha} ${a.trecho}`);
  process.exit(1);
}
console.log("texto de apoio abaixo do contraste minimo: 0");
