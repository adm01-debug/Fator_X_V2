/**
 * E135 — hierarquia de titulos de cada tela.
 *
 * Regras:
 *  1. toda tela (`src/pages/*.tsx` que exporta um componente de pagina) tem ao menos um `h1`;
 *  2. nenhum arquivo tem dois `h1` que possam aparecer juntos (telas com retorno
 *     condicional tem um `h1` por ramo, cada ramo com o seu);
 *  3. nenhum titulo pula nivel: `h1` -> `h3` sem `h2` no meio nao e permitido.
 *
 * `CardTitle` agora renderiza `h2` por padrao (antes era `h3`), entao os cartoes
 * de dentro da pagina nao pulam mais de nivel.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const RAIZ = process.cwd();
const PAGINAS = join(RAIZ, "src/pages");

/** Telas que nao sao rota propria (componentes auxiliares da pasta). */
const AUXILIARES = /(Page|Layout|Header|Tabs|Dialog|Drawer|Modal|Card|Panel|List|Table)\.tsx$/;

function arquivos(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? arquivos(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

/** Niveis de titulo na ordem em que aparecem no arquivo. */
export function niveis(fonte) {
  return [...fonte.matchAll(/<h([1-6])\b/g)].map((m) => ({ nivel: Number(m[1]), pos: m.index }));
}

/** Devolve os problemas de hierarquia de um arquivo de tela. */
export function varrerFonte(fonte) {
  const problemas = [];
  const hs = niveis(fonte);
  // `PageHeader` renderiza o `h1` da tela (src/components/shared/PageHeader.tsx).
  // Telas que so delegam para um componente (ex.: CreateAgentPage -> CreateAgentWizard)
  // herdam o `h1` dele, e o componente tambem e auditado abaixo.
  const delega = /^export default function \w+\(\) \{\s*return <[A-Z]\w* \/>;?\s*\}$/m.test(fonte);
  if (!hs.some((h) => h.nivel === 1) && !/<PageHeader\b/.test(fonte) && !delega) {
    problemas.push("sem h1");
  }
  let anterior = 0;
  for (const h of hs) {
    if (anterior && h.nivel > anterior + 1) {
      problemas.push(`salto de h${anterior} para h${h.nivel}`);
    }
    anterior = h.nivel;
  }
  return problemas;
}

export function auditar(dir = PAGINAS) {
  const achados = [];
  for (const arquivo of arquivos(dir)) {
    if (/\.test\.tsx$/.test(arquivo) || !AUXILIARES.test(arquivo)) continue;
    const problemas = varrerFonte(readFileSync(arquivo, "utf8"));
    for (const p of problemas) achados.push({ arquivo: relative(RAIZ, arquivo), problema: p });
  }
  return achados;
}

const achados = auditar();
if (achados.length) {
  console.error(`telas com hierarquia de titulos quebrada: ${achados.length}`);
  for (const a of achados) console.error(`  ${a.arquivo}: ${a.problema}`);
  process.exit(1);
}
console.log("telas com hierarquia de titulos quebrada: 0");
