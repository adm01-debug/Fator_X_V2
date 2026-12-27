#!/usr/bin/env node
/**
 * Bundle size budget guard.
 *
 * Runs after `vite build` and compares gzipped sizes of `dist/assets/*.js`
 * against `bundle-budget.json`. Exits 1 if any chunk or the total exceeds
 * its budget — fails CI to prevent silent bloat regressions.
 *
 * Usage:
 *   npm run build && node scripts/check-bundle-size.mjs
 */
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RED = "\x1b[31m";
const GREEN = "\x1b[32m";
const YELLOW = "\x1b[33m";
const DIM = "\x1b[2m";
const RESET = "\x1b[0m";

/** Chunks below this gzipped size are not required to declare a budget. */
export const SEM_ORCAMENTO_MIN_KB = 20;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** `vendor-react-Bf3Hk2.js` → `vendor-react`. Hash is 8 base64-ish chars. */
export function nomeDoChunk(file) {
  return file.replace(/-[A-Za-z0-9_-]{8}\.js$/, "").replace(/\.js$/, "");
}

/**
 * Compares gzipped sizes against the budget.
 *
 * `semOrcamento` é a mudança que importa: antes, um chunk sem entrada em
 * `chunks` imprimia `(no budget)` e seguia — o `vendor` de 670 KB gzip, objeto
 * do PERF-01, nunca foi barrado por orçamento nenhum. Agora todo chunk acima
 * do piso precisa de teto declarado.
 */
export function avaliarTamanhos(sizes, budget, pisoKb = SEM_ORCAMENTO_MIN_KB) {
  const violations = [];
  const noBudget = [];
  const sorted = [...sizes.entries()].sort((a, b) => b[1] - a[1]);

  for (const [name, sizeKb] of sorted) {
    const limit = budget.chunks?.[name];
    if (limit == null) {
      if (sizeKb >= pisoKb) noBudget.push({ name, sizeKb });
      continue;
    }
    if (sizeKb > limit) {
      violations.push(`Chunk "${name}" is ${sizeKb.toFixed(1)} KB (budget: ${limit} KB)`);
    }
  }

  for (const { name, sizeKb } of noBudget) {
    violations.push(
      `Chunk "${name}" is ${sizeKb.toFixed(1)} KB and has no budget (threshold: ${pisoKb} KB)`,
    );
  }

  return { violations, noBudget, sorted };
}

function main() {
  const BUDGET_PATH = join(ROOT, "bundle-budget.json");
  const DIST_ASSETS = join(ROOT, "dist", "assets");

  if (!existsSync(BUDGET_PATH)) {
    fail(`bundle-budget.json not found at ${BUDGET_PATH}`);
  }
  if (!existsSync(DIST_ASSETS)) {
    fail(`dist/assets not found — run \`npm run build\` first.`);
  }

  const budget = JSON.parse(readFileSync(BUDGET_PATH, "utf8"));
  if (typeof budget.total_gzip_kb !== "number" || !(budget.total_gzip_kb > 0)) {
    // Sem o teto, `total > undefined` é falso e o orçamento total sumia em silêncio.
    fail("bundle-budget.json sem total_gzip_kb numérico: o teto total não pode ser conferido.");
  }
  const files = readdirSync(DIST_ASSETS).filter((f) => f.endsWith(".js"));

  if (files.length === 0) {
    fail("No .js files found in dist/assets — build output is empty.");
  }

  const chunkSizes = new Map();
  let totalGzipKb = 0;

  for (const file of files) {
    const gzipKb = gzipSync(readFileSync(join(DIST_ASSETS, file))).length / 1024;
    totalGzipKb += gzipKb;
    const name = nomeDoChunk(file);
    chunkSizes.set(name, (chunkSizes.get(name) ?? 0) + gzipKb);
  }

  const { violations, noBudget, sorted } = avaliarTamanhos(chunkSizes, budget);

  console.log(`\n${DIM}Bundle size report (gzipped):${RESET}\n`);
  for (const [name, sizeKb] of sorted) {
    const limit = budget.chunks?.[name];
    const sizeStr = `${sizeKb.toFixed(1)} KB`;
    if (limit == null) {
      const marcador = sizeKb >= SEM_ORCAMENTO_MIN_KB ? "✗" : " ";
      const cor = sizeKb >= SEM_ORCAMENTO_MIN_KB ? RED : DIM;
      console.log(
        `  ${cor}${marcador} ${name.padEnd(28)} ${sizeStr.padStart(10)}  (no budget)${RESET}`,
      );
      continue;
    }
    const pct = (sizeKb / limit) * 100;
    const overBudget = sizeKb > limit;
    const color = overBudget ? RED : pct > 85 ? YELLOW : GREEN;
    const marker = overBudget ? "✗" : pct > 85 ? "!" : "✓";
    console.log(
      `  ${color}${marker} ${name.padEnd(28)} ${sizeStr.padStart(10)}  / ${limit} KB  (${pct.toFixed(0)}%)${RESET}`,
    );
  }

  const totalLimit = budget.total_gzip_kb;
  const totalPct = (totalGzipKb / totalLimit) * 100;
  const totalOver = totalGzipKb > totalLimit;
  const totalColor = totalOver ? RED : totalPct > 85 ? YELLOW : GREEN;

  console.log(
    `\n${totalColor}TOTAL: ${totalGzipKb.toFixed(1)} KB / ${totalLimit} KB (${totalPct.toFixed(0)}%)${RESET}\n`,
  );

  if (totalOver) {
    violations.push(`Total bundle is ${totalGzipKb.toFixed(1)} KB (budget: ${totalLimit} KB)`);
  }

  if (violations.length > 0) {
    console.error(`${RED}Bundle budget exceeded:${RESET}`);
    for (const v of violations) console.error(`  ${RED}• ${v}${RESET}`);
    const hint =
      noBudget.length > 0
        ? `${noBudget.length} chunk(s) above ${SEM_ORCAMENTO_MIN_KB} KB have no entry in bundle-budget.json — declare their ceiling.`
        : `To fix: reduce dependencies, code-split, or — if justified — bump limits in bundle-budget.json (dedicated PR).`;
    console.error(`\n${DIM}${hint} See docs/RUNBOOK.md → Bundle Size Budget.${RESET}\n`);
    process.exit(1);
  }

  console.log(`${GREEN}✓ All chunks within budget.${RESET}\n`);
}

function fail(msg) {
  console.error(`${RED}✗ ${msg}${RESET}`);
  process.exit(1);
}

if (
  process.argv[1] &&
  realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])
) {
  main();
}
