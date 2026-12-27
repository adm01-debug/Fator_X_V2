import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

// Etapa 267 (PERF-02): o gate de bundle passava em silencio para todo chunk
// sem entrada, e e exatamente assim que o chunk de 670 KB do PERF-01 virou
// objeto de auditoria sem nunca ter sido barrado. Estes testes exercitam o
// criterio puro e o script REAL como subprocesso contra uma raiz sintetica.

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(AQUI, "..", "check-bundle-size.mjs");
const { avaliarTamanhos, nomeDoChunk, SEM_ORCAMENTO_MIN_KB } = await import(
  pathToFileURL(SCRIPT).href
);

function rodar(raiz) {
  // O script resolve dist/ e budget a partir do proprio __dirname. Copia-lo
  // para a raiz sintetica e o que faz ele olhar para os arquivos falsos.
  mkdirSync(path.join(raiz, "scripts"), { recursive: true });
  copyFileSync(SCRIPT, path.join(raiz, "scripts", "check-bundle-size.mjs"));
  return spawnSync(process.execPath, [path.join(raiz, "scripts", "check-bundle-size.mjs")], {
    cwd: raiz,
    encoding: "utf8",
    env: { ...process.env, FORCE_COLOR: "0" },
  });
}

function raizSintetica({ budget, chunks, total }) {
  const raiz = mkdtempSync(path.join(tmpdir(), "bundle-budget-"));
  mkdirSync(path.join(raiz, "scripts"), { recursive: true });
  mkdirSync(path.join(raiz, "dist", "assets"), { recursive: true });
  writeFileSync(
    path.join(raiz, "bundle-budget.json"),
    JSON.stringify({ total_gzip_kb: total ?? 10_000, chunks: budget?.chunks ?? {} }, null, 2),
  );
  for (const [nome, kb] of Object.entries(chunks)) {
    // Bytes aleatórios de proposito: 'x' repetido comprime a 0,1 KB e o teste
    // passaria sem exercitar o limite nenhum.
    writeFileSync(
      path.join(raiz, "dist", "assets", `${nome}-AbCdEfGh.js`),
      randomBytes(Math.round(kb * 1024)),
    );
  }
  return raiz;
}

test("nomeDoChunk tira o hash e preserva nome com hifen", () => {
  assert.equal(nomeDoChunk("vendor-react-Bf3Hk2_q.js"), "vendor-react");
  assert.equal(nomeDoChunk("index-Q9xPw1aL.js"), "index");
  assert.equal(nomeDoChunk("sem-hash.js"), "sem-hash");
});

test("chunk acima do piso sem orcamento vira violacao", () => {
  const { violations } = avaliarTamanhos(new Map([["vendor", 670]]), { chunks: {} });
  assert.equal(violations.length, 1);
  assert.match(violations[0], /"vendor".*no budget/);
});

test("chunk abaixo do piso sem orcamento passa", () => {
  const { violations, noBudget } = avaliarTamanhos(
    new Map([["toast", SEM_ORCAMENTO_MIN_KB - 1]]),
    { chunks: {} },
  );
  assert.deepEqual(violations, []);
  assert.deepEqual(noBudget, []);
});

test("chunk no piso exato sem orcamento vira violacao (limite e inclusivo)", () => {
  const { violations } = avaliarTamanhos(
    new Map([["exato", SEM_ORCAMENTO_MIN_KB]]),
    { chunks: {} },
  );
  assert.equal(violations.length, 1);
});

test("chunk com orcamento declarado e acima dele vira violacao", () => {
  const { violations } = avaliarTamanhos(
    new Map([["vendor", 100]]),
    { chunks: { vendor: 50 } },
  );
  assert.equal(violations.length, 1);
  assert.match(violations[0], /budget: 50 KB/);
});

test("chunk com orcamento declarado e dentro dele nao vira violacao", () => {
  const { violations } = avaliarTamanhos(
    new Map([["vendor", 40]]),
    { chunks: { vendor: 50 } },
  );
  assert.deepEqual(violations, []);
});

test("script REAL: exit 0 com todo chunk acima do piso orcado", () => {
  const raiz = raizSintetica({
    budget: { chunks: { vendor: 100 } },
    chunks: { vendor: 30, telinha: 5 },
  });
  try {
    const r = rodar(raiz);
    assert.equal(r.status, 0, r.stderr);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test("script REAL: exit 1 quando removem a entrada de um chunk grande", () => {
  const raiz = raizSintetica({ budget: { chunks: {} }, chunks: { vendor: 30 } });
  try {
    const r = rodar(raiz);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Bundle budget exceeded/);
    assert.match(r.stderr, /"vendor"/);
    assert.match(r.stderr, /no budget/);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test("script REAL: exit 1 quando baixam o teto de um chunk para 1", () => {
  const raiz = raizSintetica({ budget: { chunks: { vendor: 1 } }, chunks: { vendor: 30 } });
  try {
    const r = rodar(raiz);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /budget: 1 KB/);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test("script REAL: exit 1 quando o total estoura, sem chunk individual estourar", () => {
  const raiz = raizSintetica({
    budget: { chunks: { vendor: 100 } },
    chunks: { vendor: 50 },
    total: 10,
  });
  try {
    const r = rodar(raiz);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Total bundle is/);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test("script REAL: o bundle real do repo nao tem chunk acima do piso sem orcamento", () => {
  const raiz = path.join(AQUI, "..", "..");
  const r = rodar(raiz);
  if (r.status === 1 && /dist\/assets not found/.test(r.stderr)) {
    return; // sem build local — o job de Build cobre esse caso
  }
  assert.doesNotMatch(r.stderr, /no budget/, r.stderr);
  assert.equal(r.status, 0, r.stderr);
});

test("script REAL: exit 1 quando total_gzip_kb some, muda de nome ou nao e numero", () => {
  for (const orcamento of [{ chunks: {} }, { total_gzip: 100, chunks: {} }, { total_gzip_kb: "2700", chunks: {} }]) {
    const raiz = raizSintetica({ chunks: { toast: 1 } });
    try {
      writeFileSync(path.join(raiz, "bundle-budget.json"), JSON.stringify(orcamento));
      const r = rodar(raiz);
      assert.equal(r.status, 1, r.stdout);
      assert.match(r.stderr, /total_gzip_kb/);
    } finally {
      rmSync(raiz, { recursive: true, force: true });
    }
  }
});
