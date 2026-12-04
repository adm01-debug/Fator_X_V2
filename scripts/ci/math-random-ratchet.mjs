#!/usr/bin/env node
// Ratchet: fails CI if the number of `Math.random` call sites in `src/` grows
// above baseline, outside the files that listed their uses and why.
//
// The point is not "Math.random is forbidden": it is the right tool for
// throwaway ids, visual jitter and retry backoff, and the wrong tool for
// numbers the owner reads as measurement. Etapa 140 do `docs/qa/04-PLANO.md`.
//
// A file that wants to keep using Math.random declares it in ALLOWED_FILES,
// with a short reason. Anything outside that list counts against the ratchet.
//
// Usage: node scripts/ci/math-random-ratchet.mjs [--update-baseline]
//        node scripts/ci/math-random-ratchet.mjs [--root <dir>] [--baseline <path>]

import { existsSync, readFileSync, readdirSync, lstatSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_BASELINE = path.join(__dirname, "math-random-baseline.json");
const DEFAULT_ROOT = path.join(__dirname, "..", "..");

// path (relative to repo root) -> reason the use is legitimate.
export const ALLOWED_FILES = {
  "src/components/billing/RealTimeCostStream.tsx": "id descartavel de linha",
  "src/components/auth/AuthBrandingPanel.tsx": "decoracao (posicao de particula)",
  "src/components/workflows/WorkflowCanvas.tsx": "posicao inicial de no novo no canvas",
  "src/components/ui/sidebar.tsx": "largura de skeleton",
  "src/components/shared/DashboardSkeleton.tsx": "altura de barra de skeleton",
  "src/components/agents/wizard/draftStore.ts": "id de rascunho em memoria",
  "src/components/agents/wizard/promptHistoryStore.ts": "id de historico em memoria",
  "src/components/agents/wizard/QuickCreateWizard.tsx": "id de exemplo do wizard",
  "src/lib/slo/useDrilldownAuditLog.ts": "id de evento na UI",
  "src/lib/skillComposer/skillDraft.ts": "id de rascunho em memoria",
  "src/lib/signedUrlCache.ts": "jitter de expiracao de cache",
  "src/lib/skills/llmClassificationQueue.ts": "injecao de dependencia para teste (parametro random)",
  "src/pages/ChatWithAgentPage.tsx": "id de mensagem na UI",
  "src/pages/SwarmOrchestrationPage.tsx": "id de agente no canvas",
  "src/services/retryEngineService.ts": "backoff com jitter",
  "src/services/savedTestRunsStore.ts": "id de execucao salva em localStorage",
  "src/hooks/useFilterPersistence.ts": "id de filtro salvo em localStorage",
  "src/services/agentTestSimulationService.ts":
    "PENDENCIA (proximo passo): simulacao de carga com ruido aleatorio, rotulada como simulacao; precisa de decisao do dono",
};

const MATH_RANDOM = /\bMath\s*\.\s*random\b/gu;

function normalizeEol(value) {
  return String(value ?? "").replace(/\r\n?/gu, "\n");
}

export function listSourceFiles(root) {
  const results = [];
  const stack = [path.join(root, "src")];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      const stat = lstatSync(full);
      if (stat.isDirectory()) {
        stack.push(full);
      } else if (stat.isFile() && /\.(tsx?|jsx?)$/u.test(entry)) {
        results.push(full);
      }
    }
  }
  return results;
}

// Testes usam Math.random de proposito (fuzz, dados de fixture).
const TEST_FILE = /\.(test|spec)\.(tsx?|jsx?)$/u;

// Removes `//` line comments and `/* */` block comments, leaving string
// literals untouched. A comment that explains a defect that was removed must
// not count as a new defect.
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

export function countInContent(content, relPath) {
  if (TEST_FILE.test(relPath)) return 0;
  const matches = stripComments(normalizeEol(content)).match(MATH_RANDOM);
  return matches ? matches.length : 0;
}

export function scanAll(root, { allowed = ALLOWED_FILES } = {}) {
  const occurrences = [];
  for (const file of listSourceFiles(root)) {
    const relPath = path.relative(root, file).split(path.sep).join("/");
    if (allowed[relPath]) continue;
    let content;
    try {
      content = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const count = countInContent(content, relPath);
    if (count > 0) occurrences.push({ file: relPath, count });
  }
  return occurrences;
}

export function runRatchet({
  root = DEFAULT_ROOT,
  baselinePath = DEFAULT_BASELINE,
  updateBaseline = false,
  allowed = ALLOWED_FILES,
} = {}) {
  try {
    root = path.resolve(root);
    baselinePath = path.resolve(root, baselinePath);

    const occurrences = scanAll(root, { allowed });
    const count = occurrences.reduce((total, item) => total + item.count, 0);

    if (updateBaseline) {
      const baseline = { baseline: count, generatedAt: new Date().toISOString(), schemaVersion: 1 };
      writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`, "utf8");
      console.log(`Baseline atualizado: ${count} ocorrencia(s) em ${baselinePath}`);
      return 0;
    }

    let baseline = 0;
    if (existsSync(baselinePath)) {
      const data = JSON.parse(readFileSync(baselinePath, "utf8"));
      baseline = data.baseline ?? 0;
    }

    console.log(`Math.random fora da lista de excecoes: ${count} (baseline: ${baseline})`);

    if (count > baseline) {
      console.error(`\nERROR: ${count - baseline} Math.random novo(s) em src/.`);
      for (const item of occurrences) {
        console.error(`  ${item.file}: ${item.count}`);
      }
      console.error(
        "Se for id descartavel ou decoracao, adicione o arquivo a ALLOWED_FILES com o motivo.",
      );
      return 1;
    }

    if (count < baseline) {
      console.log(`\nOtimo: ${baseline - count} ocorrencia(s) eliminada(s).`);
      console.log(`Atualize ${baselinePath} para ${count} para apertar o ratchet.`);
    }

    return 0;
  } catch (error) {
    console.error(`ERRO no Math.random ratchet: ${error.message}`);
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
  node scripts/ci/math-random-ratchet.mjs
  node scripts/ci/math-random-ratchet.mjs --update-baseline
  node scripts/ci/math-random-ratchet.mjs --root <dir> --baseline <path>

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
