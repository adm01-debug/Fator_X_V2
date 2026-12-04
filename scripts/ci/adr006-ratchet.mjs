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

// Escopo medido pelo inventário (docs/qa/01-INVENTARIO.md §6). A extensão a
// `src/hooks/`, `src/stores/`, `src/lib/` e `src/pages/` é a etapa 162.
export const DEFAULT_SCOPES = ["src/services", "src/integrations"];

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

// Identificadores que o `import` traz de client.ts, respeitando `as`.
// `import type { ... }` não vincula valor nenhum.
export function authClientBindings(content) {
  const bindings = new Set();
  const importRe = /\bimport\s+(type\s+)?([\s\S]*?)\s+from\s+["']([^"']+)["']/gu;
  let match;
  while ((match = importRe.exec(content)) !== null) {
    const isTypeOnly = Boolean(match[1]);
    const moduleName = match[3];
    const isAuthClient =
      moduleName.includes("integrations/supabase/client") &&
      !moduleName.includes("externalClient") &&
      !moduleName.includes("auth/client");
    if (!isAuthClient || isTypeOnly) continue;
    const clause = match[2].trim();
    const named = clause.match(/\{([\s\S]*?)\}/u);
    if (!named) continue;
    for (const part of named[1].split(",")) {
      const cleaned = part.trim().replace(/^type\s+/u, "");
      if (!cleaned) continue;
      const [imported, local] = cleaned.split(/\s+as\s+/u);
      const bound = (local ?? imported).trim();
      if (bound) bindings.add(bound);
    }
  }
  return bindings;
}

// Conta `from(` e `rpc(` chamados no identificador do client de auth.
export function countInContent(content, relPath, bindingsOverride) {
  if (TEST_FILE.test(relPath)) return 0;
  if (EXEMPT_FILES.includes(relPath)) return 0;
  const source = stripComments(normalizeEol(content));
  const bindings = bindingsOverride ?? authClientBindings(source);
  let count = 0;
  for (const binding of bindings) {
    const escaped = binding.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    const callRe = new RegExp(`\\b${escaped}\\s*\\.\\s*(?:from|rpc)\\s*\\(`, "gu");
    const matches = source.match(callRe);
    if (matches) count += matches.length;
  }
  return count;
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
      const count = countInContent(content, relPath);
      if (count > 0) occurrences.push({ file: relPath, count });
    }
  }
  return occurrences.sort((a, b) => a.file.localeCompare(b.file));
}

export function runRatchet({
  root = DEFAULT_ROOT,
  baselinePath = DEFAULT_BASELINE,
  updateBaseline = false,
  scopes = DEFAULT_SCOPES,
} = {}) {
  try {
    root = path.resolve(root);
    baselinePath = path.resolve(root, baselinePath);

    const occurrences = scanAll(root, { scopes });
    const count = occurrences.reduce((total, item) => total + item.count, 0);

    if (updateBaseline) {
      const baseline = { baseline: count, generatedAt: new Date().toISOString(), schemaVersion: 1 };
      writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`, "utf8");
      console.log(`Baseline atualizado: ${count} chamada(s) em ${baselinePath}`);
      return 0;
    }

    let baseline = 0;
    if (existsSync(baselinePath)) {
      const data = JSON.parse(readFileSync(baselinePath, "utf8"));
      baseline = data.baseline ?? 0;
    }

    console.log(`ADR-006: from()/rpc() no client de auth = ${count} (baseline: ${baseline})`);

    if (count > baseline) {
      console.error(`\nERROR: ${count - baseline} chamada(s) nova(s) no client errado.`);
      for (const item of occurrences) {
        console.error(`  ${item.file}: ${item.count}`);
      }
      console.error(
        "Use `supabaseExternal` (src/integrations/supabase/externalClient.ts) para from()/rpc().",
      );
      return 1;
    }

    if (count < baseline) {
      console.log(`\nOtimo: ${baseline - count} chamada(s) migrada(s) para o client externo.`);
      console.log(`Atualize ${baselinePath} para ${count} para apertar o ratchet.`);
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
  --update-baseline  Reescreve o baseline com a contagem atual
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