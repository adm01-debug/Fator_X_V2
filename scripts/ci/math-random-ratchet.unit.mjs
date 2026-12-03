#!/usr/bin/env node
// Unit tests for math-random-ratchet.mjs. Fixtures live in a temp directory.

import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(AQUI, "math-random-ratchet.mjs");
const MAX_BUFFER = 8 * 1024 * 1024;

function fixture() {
  return mkdtempSync(path.join(tmpdir(), "math-random-ratchet-"));
}

function preparar({ files = {}, baseline = 0, excecoes = {} } = {}) {
  const root = fixture();
  mkdirSync(path.join(root, "src"), { recursive: true });
  mkdirSync(path.join(root, "scripts", "ci"), { recursive: true });
  for (const [relPath, content] of Object.entries(files)) {
    const full = path.join(root, "src", relPath);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content, "utf8");
  }
  writeFileSync(
    path.join(root, "scripts", "ci", "math-random-baseline.json"),
    JSON.stringify({ baseline, generatedAt: "2026-12-03", schemaVersion: 1 }, null, 2) + "\n",
    "utf8",
  );
  cpSync(SCRIPT, path.join(root, "scripts", "ci", "math-random-ratchet.mjs"));
  const excecoesPath = path.join(root, "excecoes.json");
  writeFileSync(excecoesPath, JSON.stringify(excecoes), "utf8");
  return { root, excecoesPath };
}

function rodar(root) {
  return spawnSync(
    process.execPath,
    [path.join(root, "scripts", "ci", "math-random-ratchet.mjs")],
    { encoding: "utf8", maxBuffer: MAX_BUFFER },
  );
}

test("sem ocorrencias e baseline 0: passa", () => {
  const { root } = preparar({ files: { "a.ts": "export const a = 1;\n" } });
  try {
    assert.equal(rodar(root).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("ocorrencia nova com baseline 0: falha e nomeia o arquivo", () => {
  const { root } = preparar({
    files: { "components/x.tsx": "const id = Math.random();\n" },
  });
  try {
    const r = rodar(root);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /components\/x\.tsx/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("comentario nao conta", () => {
  const { root } = preparar({
    files: {
      "a.ts": [
        "// antes era Math.random()",
        "/** `Math.random()` saiu daqui */",
        "const a = 1;",
        "",
      ].join("\n"),
    },
  });
  try {
    assert.equal(rodar(root).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("arquivo de teste nao conta", () => {
  const { root } = preparar({
    files: { "test/x.test.ts": "const a = Math.random();\n" },
  });
  try {
    assert.equal(rodar(root).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("string com o texto Math.random conta: preferimos falso positivo a buraco", () => {
  const { root } = preparar({ files: { "a.ts": 'const s = "Math.random";\n' } });
  try {
    assert.equal(rodar(root).status, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("--update-baseline reescreve o baseline", () => {
  const { root } = preparar({ files: { "a.ts": "const a = Math.random();\n" } });
  try {
    const r = spawnSync(
      process.execPath,
      [path.join(root, "scripts", "ci", "math-random-ratchet.mjs"), "--update-baseline"],
      { encoding: "utf8", maxBuffer: MAX_BUFFER },
    );
    assert.equal(r.status, 0);
    assert.equal(rodar(root).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
