#!/usr/bin/env node
// Ratchet: fails CI if the number of direct `supabase.from(` / `supabase.rpc(` calls
// through the AUTH client grows above baseline. Etapa 148 do `docs/qa/04-PLANO.md`.
//
// Regra (ADR-006, aceito em 2026-12-03): o client de `src/integrations/supabase/client.ts`
// serve para `auth.*` e `functions.invoke`. Todo `from()`/`rpc()` passa pelo
// `supabaseExternal` (`src/integrations/supabase/externalClient.ts`).
//
// Hoje as duas URLs apontam para o mesmo projeto, então cada violação é latente:
// não falha em runtime e não aparece em nenhum teste. Este ratchet é o que
// transforma a regra em número que só desce.
//
// Usage: node scripts/ci/adr006-ratchet.mjs [--update-baseline]
//        node scripts/ci/adr006-ratchet.mjs [--root <dir>] [--baseline <path>]

import { existsSync, readFileSync, readdirSync, lstatSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_BASELINE = path.join(__dirname, "adr006-baseline.json");
const DEFAULT_ROOT = path.join(__dirname, "..", "..");

// Escopo medido pelo inventário (docs/qa/01-INVENTARIO.md §6).
export const LEGACY_SCOPES = ["src/services", "src/integrations"];

// Escopo ampliado da etapa 162: a regra do ADR-006 nao e sobre services, e
// sobre qual client faz from()/rpc(), em qualquer arquivo do front.
export const EXTENDED_SCOPES = [
  "src/components",
  "src/hooks",
  "src/lib",
  "src/pages",
  "src/stores",
];

export const DEFAULT_SCOPES = LEGACY_SCOPES;

// Exceções nominais: os dois clients e o helper de auth que usa o client local.
export const EXEMPT_FILES = [
  "src/integrations/supabase/client.ts",
  "src/integrations/supabase/externalClient.ts",
  "src/lib/supabaseExtended.ts",
];

const AUTH_CLIENT_MODULE = "@/integrations/supabase/client";

const TEST_FILE = /\.(test|spec)\.(tsx?|jsx?)$/u;

function normalizeEol(value) {
  return String(value ?? "").replace(/\r\n?/gu, "\n");
}

// Removes `//` and `/* */` comments, leaving string literals intact, so a comment
// that mentions `supabase.from(` never counts as a call.
export function stripComments(content) {
  let out = "";
  let i = 0;
  let quote = null;
  while (i < content.length) {
    const ch = content[i];
    if (quote !== null) {
      out += ch;
      if (ch === "\\") {
        out += content[i + 1] ?? "";
        i += 2;
        continue;
      }
      if (ch === quote || (ch === "\n" && quote !== "`")) quote = null;
      i += 1;
      continue;
    }
    if (ch === "\"" || ch === "'" || ch === "`") {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === "/" && content[i + 1] === "/") {
      while (i < content.length && content[i] !== "\n") i += 1;
      continue;
    }
    if (ch === "/" && content[i + 1] === "*") {
      i += 2;
      while (i < content.length && !(content[i] === "*" && content[i + 1] === "/")) i += 1;
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function isAuthClientModule(moduleName) {
  return (
    moduleName.includes("integrations/supabase/client") &&
    !moduleName.includes("externalClient") &&
    !moduleName.includes("auth/client")
  );
}

// Nomes vinculados por uma desestruturacao `{ supabase, x: y }`.
function destructuredNames(clause, bindings) {
  for (const part of clause.split(",")) {
    const cleaned = part.trim().replace(/^type\s+/u, "");
    if (!cleaned) continue;
    const [imported, local] = cleaned.split(/\s*:\s*|\s+as\s+/u);
    const bound = (local ?? imported).trim();
    if (bound) bindings.add(bound);
  }
}

// `(await import("@/integrations/supabase/client")).supabase` nao tem
// identificador para vincular — o acesso ao client e a propria expressao. Troca
// a expressao por um nome sintetico antes da contagem, para cair no mesmo
// caminho das demais bindings.
export const DYNAMIC_CLIENT_BINDING = "__adr006ClientDinamico";

export function normalizeDynamicImports(content) {
  return content.replace(
    /\(\s*await\s+import\(\s*["']([^"']*integrations\/supabase\/client)["']\s*\)\s*\)\s*\.supabase/gu,
    (full, moduleName) => (isAuthClientModule(moduleName) ? DYNAMIC_CLIENT_BINDING : full),
  );
}

// Identificadores que o `import` traz de client.ts, respeitando `as`.
// `import type { ... }` não vincula valor nenhum.
export function authClientBindings(content) {
  const bindings = new Set();
  const importRe = /\bimport\s+(type\s+)?([\s\S]*?)\s+from\s+["']([^"']+)["']/gu;
  let match;
  while ((match = importRe.exec(content)) !== null) {
    const isTypeOnly = Boolean(match[1]);
    if (!isAuthClientModule(match[3]) || isTypeOnly) continue;
    const clause = match[2].trim();
    const named = clause.match(/\{([\s\S]*?)\}/u);
    if (!named) continue;
    destructuredNames(named[1], bindings);
  }

  // Import dinamico escapava da contagem inteira. `.then((m) => ...)`
  // vincula `m.supabase`; `const { supabase } = await import(...)` vincula o nome
  // desestruturado; `const m = await import(...)` vincula `m.supabase`.
  const thenRe =
    /import\(\s*["']([^"']+)["']\s*\)\s*\.then\(\s*(?:async\s+)?(?:\(\s*\{([\s\S]*?)\}\s*\)|\(?\s*([A-Za-z_$][\w$]*)\s*\)?)\s*=>/gu;
  while ((match = thenRe.exec(content)) !== null) {
    if (!isAuthClientModule(match[1])) continue;
    if (match[2] !== undefined) destructuredNames(match[2], bindings);
    else if (match[3]) bindings.add(`${match[3]}.supabase`);
  }

  const assignRe =
    /\b(?:const|let|var)\s+(?:\{([\s\S]*?)\}|([A-Za-z_$][\w$]*))\s*=\s*await\s+import\(\s*["']([^"']+)["']\s*\)/gu;
  while ((match = assignRe.exec(content)) !== null) {
    if (!isAuthClientModule(match[3])) continue;
    if (match[1] !== undefined) destructuredNames(match[1], bindings);
    else if (match[2]) bindings.add(`${match[2]}.supabase`);
  }

  if (content.includes(DYNAMIC_CLIENT_BINDING)) bindings.add(DYNAMIC_CLIENT_BINDING);

  return bindings;
}

// `supabase as unknown as { from: ... }` / `(supabase satisfies X).from(`: o cast
// entre o identificador e o `.from(` escapa do regex direto, entao o cast e
// removido antes da contagem. Nao esconde chamada: so apaga o ruido de tipos.
function escapeRe(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

// `(supabase as X).from(` tem o cast antes do ponto; remover o cast inteiro
// (`{ from: ... }`) deixaria `.from(` orfao. Reconstroi o acesso: `supabase).from(`
// "supabase as unknown as { from: ..." + "}).from(\"" : o cast entre o identificador
// e o ponto faria o regex de chamada perder a ocorrencia. Troca o cast pela
// propria binding — "(supabase).from(" continua sendo uma chamada contada.
// "supabase as unknown as { from: ... }" + "}).from(" : o cast entre a binding e o
// ponto esconde a chamada do regex. Troca o cast por um "(" antes da binding —
// o cast vira "(supabase) as unknown as {...}.from()"? nao: troca a cadeia
// "supabase as T" por "(supabase)" e o cast some sem mexer no .from().
// Reescreve por indice: o replace com backreference volta a casar o proprio
// texto ja substituido e reescreve o identificador.
export function normalizeCasts(source, bindings) {
  let out = source;
  const head = String.raw`\s+(?:as|satisfies)\s+(?:unknown|any|[A-Za-z_$][\w$.]*)`;
  for (const binding of bindings) {
    const cast = new RegExp(escapeRe(binding) + head, "gu");
    let result = "";
    let last = 0;
    let match;
    while ((match = cast.exec(out)) !== null) {
      result += out.slice(last, match.index) + match[0].slice(0, binding.length);
      last = match.index + match[0].length;
    }
    out = result + out.slice(last);
  }
  return out;
}

const CALL_MARKER = "\u0000adr006-call\u0000";

// Do fim da binding ate o ponto que precede from()/rpc(). Pula `as Tipo`/
// `satisfies Tipo` (inclusive objeto literal entre chaves) e o `)` de um
// cast entre parenteses.
function skipTypeTail(source, start) {
  let i = start;
  for (;;) {
    while (i < source.length && " \t\n\r".includes(source[i])) i += 1;
    if (source[i] === ")") {
      i += 1;
      continue;
    }
    if (!source.startsWith("as ", i) && !source.startsWith("satisfies ", i)) return i;
    const brace = source.indexOf("{", i);
    const stop = firstOf(source, i, [";", "=", "."]);
    if (brace === -1 || (stop !== -1 && stop < brace)) {
      i = stop === -1 ? source.length : stop;
      continue;
    }
    let depth = 0;
    let j = brace;
    for (; j < source.length; j += 1) {
      if (source[j] === "{") depth += 1;
      else if (source[j] === "}") {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    if (j >= source.length) return i;
    i = j + 1;
  }
}

function firstOf(source, from, chars) {
  let best = -1;
  for (const ch of chars) {
    const found = source.indexOf(ch, from);
    if (found !== -1 && (best === -1 || found < best)) best = found;
  }
  return best;
}

// Marca cada `binding.from(`/`binding.rpc(` do texto. Comparacao por slice em
// vez de regex de chamada: o motor deste Node erra match de quantificador
// seguido de classe (`\s*[.]`) e de `$`/fim de string, o que mascarava as
// chamadas com cast.
function markCalls(source, binding) {
  let out = "";
  let cursor = 0;
  let last = 0;
  let hit = 0;
  while ((hit = source.indexOf(binding, cursor)) !== -1) {
    const at = skipTypeTail(source, hit + binding.length);
    const rest = source.slice(at);
    // Etapa 204: `functions.invoke` tambem resolve a URL a partir do cliente —
    // pelo cliente de auth, a invocacao vai para o projeto errado. Era o ponto
    // que o ADR-006 nao cobria na primeira versao.
    const isInvoke = rest.startsWith(".functions.invoke(", 0);
    if (!rest.startsWith(".from(", 0) && !rest.startsWith(".rpc(", 0) && !isInvoke) {
      cursor = hit + binding.length;
      continue;
    }
    out += source.slice(last, hit) + CALL_MARKER;
    last = hit + binding.length;
    cursor = at;
  }
  return out + source.slice(last);
}
// Uma binding de import dinamico (`mod.supabase`) contem a binding estatica
// (`supabase`) como sufixo. Como `markCalls` casa por texto, a mesma chamada
// `mod.supabase.from(` seria contada pelas duas. A mais curta ja cobre todas as
// ocorrencias da mais longa, entao a longa sai da lista.
export function dropRedundantBindings(bindings) {
  const all = [...bindings];
  return new Set(
    all.filter((binding) => !all.some((other) => other !== binding && binding.endsWith(`.${other}`))),
  );
}

export function countInContent(content, relPath, bindingsOverride) {
  return countByKind(content, relPath, bindingsOverride).total;
}

function countMatches(source, regex) {
  const hits = source.match(regex);
  return hits ? hits.length : 0;
}

/**
 * Separa `from()`/`rpc()` de `functions.invoke()`. A segunda conta existia
 * dentro da primeira ate a etapa 204: 45 arquivos invocavam edge pelo cliente
 * de auth e o numero simplesmente nao aparecia em lugar nenhum.
 */
export function countByKind(content, relPath, bindingsOverride) {
  const zero = { data: 0, invoke: 0, total: 0 };
  if (TEST_FILE.test(relPath)) return zero;
  if (EXEMPT_FILES.includes(relPath)) return zero;
  const normalized = normalizeDynamicImports(stripComments(normalizeEol(content)));
  const bindings = dropRedundantBindings(bindingsOverride ?? authClientBindings(normalized));
  const source = normalizeCasts(normalized, bindings);

  let data = 0;
  let invoke = 0;
  for (const binding of bindings) {
    const marked = markCalls(source, binding);
    const hits = marked.split(CALL_MARKER).length - 1;
    if (hits === 0) continue;
    // Recontagem por tipo: no texto marcado, cada ocorrencia de `.functions.invoke(`
    // sobrevivente (o marcador substitui a binding, nao a chamada) diz o tipo.
    // Sem `/g` no split, o separador casa por igualdade literal: era isso que
    // fazia o nome do arquivo (relPath) entrar na conta. Por isso o regex.
    const invokes = countMatches(marked, /\.functions\.invoke\(/g);
    invoke += invokes;
    data += hits - invokes;
  }
  return { data, invoke, total: data + invoke };
}

export function listFilesIn(dir) {
  const results = [];
  if (!existsSync(dir)) return results;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of readdirSync(current)) {
      const full = path.join(current, entry);
      if (lstatSync(full).isDirectory()) {
        stack.push(full);
      } else if (lstatSync(full).isFile() && /\.(tsx?|jsx?)$/u.test(entry)) {
        results.push(full);
      }
    }
  }
  return results;
}

export function scanAll(root, { scopes = DEFAULT_SCOPES } = {}) {
  const occurrences = [];
  for (const scope of scopes) {
    for (const file of listFilesIn(path.join(root, scope))) {
      const relPath = path.relative(root, file).split(path.sep).join("/");
      let content;
      try {
        content = readFileSync(file, "utf8");
      } catch {
        continue;
      }
      const { data, invoke, total } = countByKind(content, relPath);
      if (total > 0) occurrences.push({ file: relPath, count: total, data, invoke });
    }
  }
  return occurrences.sort((a, b) => a.file.localeCompare(b.file));
}

export function runRatchet({
  root = DEFAULT_ROOT,
  baselinePath = DEFAULT_BASELINE,
  updateBaseline = false,
  legacyScopes = LEGACY_SCOPES,
  extendedScopes = EXTENDED_SCOPES,
} = {}) {
  try {
    root = path.resolve(root);
    baselinePath = path.resolve(root, baselinePath);

    const legacyOccurrences = scanAll(root, { scopes: legacyScopes });
    const extendedOccurrences = scanAll(root, { scopes: extendedScopes });
    // Etapa 204: `from()`/`rpc()` e `functions.invoke()` tem baselines proprios.
    // Somados, a migracao de um esconderia a entrada de outro.
    const sum = (items, kind) => items.reduce((total, item) => total + (item[kind] ?? 0), 0);
    const legacyCount = sum(legacyOccurrences, 'data');
    const extendedCount = sum(extendedOccurrences, 'data');
    const invokeCount = sum(legacyOccurrences, 'invoke') + sum(extendedOccurrences, 'invoke');

    if (updateBaseline) {
      const baseline = {
        baseline: legacyCount,
        baselineExtended: extendedCount,
        baselineInvoke: invokeCount,
        generatedAt: new Date().toISOString(),
        schemaVersion: 2,
      };
      writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`, "utf8");
      console.log(
        `Baseline atualizado: escopo antigo = ${legacyCount}, escopo ampliado = ${extendedCount}, functions.invoke = ${invokeCount} em ${baselinePath}`,
      );
      return 0;
    }

    let legacyBaseline = 0;
    let extendedBaseline = null;
    let invokeBaseline = null;
    if (existsSync(baselinePath)) {
      const data = JSON.parse(readFileSync(baselinePath, "utf8"));
      legacyBaseline = data.baseline ?? 0;
      extendedBaseline = typeof data.baselineExtended === "number" ? data.baselineExtended : null;
      invokeBaseline = typeof data.baselineInvoke === "number" ? data.baselineInvoke : null;
    }

    console.log(
      `ADR-006 (services/integrations): from()/rpc() no client de auth = ${legacyCount} (baseline: ${legacyBaseline})`,
    );
    if (legacyCount > legacyBaseline) {
      console.error(`\\nERROR: ${legacyCount - legacyBaseline} chamada(s) nova(s) no client errado.`);
      for (const item of legacyOccurrences) console.error(`  ${item.file}: ${item.count}`);
      console.error(
        "Use `supabaseExternal` (src/integrations/supabase/externalClient.ts) para from()/rpc().",
      );
      return 1;
    }
    if (legacyCount < legacyBaseline) {
      console.log(`  Otimo: ${legacyBaseline - legacyCount} chamada(s) migrada(s). Aperte o baseline.`);
    }

    if (extendedBaseline === null) {
      console.error(`\\nERROR: ${baselinePath} sem o campo "baselineExtended" (etapa 162).`);
      return 1;
    }
    console.log(
      `ADR-006 (components/hooks/lib/pages/stores): from()/rpc() = ${extendedCount} (baseline: ${extendedBaseline})`,
    );
    if (extendedCount > extendedBaseline) {
      console.error(`\\nERROR: ${extendedCount - extendedBaseline} chamada(s) nova(s) no client errado.`);
      for (const item of extendedOccurrences) console.error(`  ${item.file}: ${item.count}`);
      console.error(
        "Use `supabaseExternal` (src/integrations/supabase/externalClient.ts) para from()/rpc().",
      );
      return 1;
    }
    if (extendedCount < extendedBaseline) {
      console.log(`  Otimo: ${extendedBaseline - extendedCount} chamada(s) migrada(s). Aperte o baseline.`);
    }

    if (invokeBaseline === null) {
      console.error(`\nERROR: ${baselinePath} sem o campo "baselineInvoke" (etapa 204).`);
      return 1;
    }
    console.log(
      `ADR-006 (todo o front): functions.invoke() no client de auth = ${invokeCount} (baseline: ${invokeBaseline})`,
    );
    if (invokeCount > invokeBaseline) {
      console.error(
        `\nERROR: ${invokeCount - invokeBaseline} invocacao(oes) de edge nova(s) no client errado.`,
      );
      for (const item of [...legacyOccurrences, ...extendedOccurrences]) {
        if (item.invoke > 0) console.error(`  ${item.file}: ${item.invoke}`);
      }
      console.error(
        "Use `supabaseExternal.functions.invoke` — o cliente de auth aponta para o projeto errado quando as URLs divergem.",
      );
      return 1;
    }
    if (invokeCount < invokeBaseline) {
      console.log(
        `  Otimo: ${invokeBaseline - invokeCount} invocacao(oes) migrada(s). Aperte o baseline.`,
      );
    }

    return 0;
  } catch (error) {
    console.error(`ERRO no ratchet ADR-006: ${error.message}`);
    return 2;
  }
}

export function main() {
  const argv = process.argv.slice(2);
  let root = DEFAULT_ROOT;
  let baselinePath = DEFAULT_BASELINE;
  let updateBaseline = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--update-baseline") {
      updateBaseline = true;
    } else if (arg === "--root" || arg === "--baseline") {
      const value = argv[i + 1];
      if (!value) throw new Error(`Valor ausente para ${arg}.`);
      if (arg === "--root") root = value;
      else baselinePath = value;
      i += 1;
    } else if (arg === "--help") {
      console.log(`Uso:
  node scripts/ci/adr006-ratchet.mjs
  node scripts/ci/adr006-ratchet.mjs --update-baseline
  node scripts/ci/adr006-ratchet.mjs --root <dir> --baseline <path>

Opcoes:
  --update-baseline  Reescreve os dois baselines com a contagem atual
  --root <dir>       Raiz do projeto (padrao: repo root)
  --baseline <path>  Caminho do arquivo baseline`);
      return 0;
    } else {
      throw new Error(`Argumento desconhecido: ${arg}`);
    }
  }

  return runRatchet({ root, baselinePath, updateBaseline });
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = main();
}