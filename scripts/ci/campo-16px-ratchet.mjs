/**
 * E137 — no iPhone a tela da zoom ao tocar num campo com letra menor que 16 px.
 *
 * Regra: `Input`, `Textarea`, `SelectTrigger` e todo `<input>`/`<textarea>` avulso
 * usam `text-body-lg` no celular e `md:text-body-sm` no desktop; nenhum campo
 * escreve tamanho menor (`text-xs`, `text-meta`, `text-body-sm` puro) na propria classe.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const RAIZ = process.cwd();
const BASE = join(RAIZ, "src/components/ui");
const PEQUENO = /(?<![:\w-])text-(?:xs|meta|body-sm)\b/;

function arquivos(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? arquivos(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

/** Campos que o componente base renderiza. */
export function auditarBase() {
  const achados = [];
  for (const nome of ["input.tsx", "textarea.tsx", "select.tsx"]) {
    const fonte = readFileSync(join(BASE, nome), "utf8");
    const bloco = fonte.match(/(?:<input|<textarea|<SelectPrimitive\.Trigger)[\s\S]*?className=\{cn\(\s*["'`]([^"'`]+)/);
    if (!bloco || !/text-body-lg/.test(bloco[1]) || !/md:text-body-sm/.test(bloco[1])) {
      achados.push({ arquivo: `src/components/ui/${nome}`, problema: "sem text-body-lg md:text-body-sm" });
    }
  }
  return achados;
}

/** Campos escritos a mao com classe de tamanho pequeno. */
export function auditarCampos(raiz = join(RAIZ, "src")) {
  const achados = [];
  const tag = /<(Input|Textarea)\b((?:[^>"']|"[^"]*"|'[^']*')*?)>/gs;
  for (const arquivo of arquivos(raiz)) {
    if (/\.test\.tsx$/.test(arquivo)) continue;
    const fonte = readFileSync(arquivo, "utf8");
    for (const m of fonte.matchAll(tag)) {
      if (!PEQUENO.test(m[2])) continue;
      achados.push({
        arquivo: relative(RAIZ, arquivo),
        linha: fonte.slice(0, m.index).split("\n").length,
        problema: "campo com letra menor que 16 px",
      });
    }
  }
  return achados;
}

export function auditar() {
  return [...auditarBase(), ...auditarCampos()];
}

const achados = auditar();
if (achados.length) {
  console.error(`campos com letra menor que 16 px no celular: ${achados.length}`);
  for (const a of achados) console.error(`  ${a.arquivo}:${a.linha ?? ""} ${a.problema}`);
  process.exit(1);
}
console.log("campos com letra menor que 16 px no celular: 0");
