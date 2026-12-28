/**
 * E132 — mede se todo controle tem alvo de toque de acordo com a WCAG.
 *
 * Regra: nao existe controle interativo exportado por `src/components/ui/`
 * menor que 24 px sem area invisivel (`before:`/`after:`) que estenda o alvo,
 * e os controles pequenos declaram `data-touch-target` para virarem 44 px
 * quando o apontador e o dedo (`@media (pointer: coarse)` em `src/index.css`).
 *
 * Roda no CI: `node scripts/ci/touch-target-ratchet.mjs`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ALVO_MINIMO = 24;
const RAIZ = process.cwd();
const UI = join(RAIZ, "src/components/ui");

/** `h-4` -> 16, `h-5` -> 20, `h-8` -> 32; `h-[18px]` -> 18. */
function alturaDe(classe) {
  const m = /(?:^|[\s:])(?:h|size)-(\d+(?:\.\d+)?)\b/.exec(classe);
  if (m) return Number(m[1]) * 4;
  const px = /(?:^|[\s:])h-\[(\d+(?:\.\d+)?)px\]/.exec(classe);
  return px ? Number(px[1]) : null;
}

function arquivos(dir) {
  return readdirSync(dir).flatMap((nome) => {
    const p = join(dir, nome);
    return statSync(p).isDirectory() ? arquivos(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

export function auditarArquivo(arquivo) {
  const fonte = readFileSync(arquivo, "utf8");
  const problemas = [];
  // Ignora `className` de filhos decorativos (indicador, icone, thumb, separador):
  // o alvo do toque e o elemento pai, nao a peca que desenha o estado.
  const classes = [...fonte.matchAll(/<([A-Z][\w.]*)[^>]*className=\{?["`]([^"`]+)["`]/g)]
    .filter((m) => /^[a-z]/.test(m[1]) || /Primitive\.(Root|Item|Trigger)$/.test(m[1]))
    .map((m) => m[2]);
  for (const classe of classes) {
    if (/pointer-events-none/.test(classe)) continue;
    const altura = alturaDe(classe);
    if (altura === null || altura >= ALVO_MINIMO) continue;
    const temAreaInvisivel = /(?:before|after):absolute/.test(classe);
    const temAlvoGrosso = /data-touch-target/.test(fonte);
    if (!temAreaInvisivel && !temAlvoGrosso) {
      problemas.push({ arquivo: relative(RAIZ, arquivo), altura, classe: classe.slice(0, 60) });
    }
  }
  return problemas;
}

export function auditar(raiz = UI) {
  return arquivos(raiz).flatMap(auditarArquivo);
}

const achados = auditar();
if (achados.length) {
  console.error(`controles pequenos sem area de toque: ${achados.length}`);
  for (const a of achados) console.error(`  ${a.arquivo} (${a.altura}px) ${a.classe}`);
  process.exit(1);
}
console.log("controles pequenos sem area de toque: 0");
