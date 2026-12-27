import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

// Etapa 262 (PERF-03): o guard de consulta sem limite so vale se pegar a
// regressao. Estes testes exercitam o criterio (cadeia multi-linha, teto depois
// de filtro condicional, contagem, escrita) e o script REAL como subprocesso
// contra uma raiz sintetica, conferindo exit 0 / 1 / 2.

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(AQUI, "unbounded-select-ratchet.mjs");
const REPO = path.join(AQUI, "..", "..");
const TS_ENTRY = path.join(REPO, "node_modules", "typescript", "lib", "typescript.js");

const ts = (await import(pathToFileURL(TS_ENTRY).href)).default;
const { countUnbounded } = await import(pathToFileURL(SCRIPT).href);

function contar(fonte) {
  return countUnbounded(ts, fonte, "exemplo.ts");
}

test("conta a cadeia quebrada em varias linhas e sem teto", () => {
  const achados = contar(`
    export async function f(db) {
      const { data } = await db.from("x").select("*").eq("workspace_id", 1).order("criado_em");
      return data;
    }`);
  assert.equal(achados.length, 1);
  assert.equal(achados[0].line, 3);
});

test("nao conta quando o teto vem depois de um filtro condicional", () => {
  const achados = contar(`
    export async function f(db) {
      const q = db.from("x").select("*").eq("workspace_id", 1).order("criado_em").limit(50);
      return q;
    }`);
  assert.equal(achados.length, 0);
});

test("nao conta single(), maybeSingle() nem range()", () => {
  for (const sufixo of [".limit(1).single()", ".maybeSingle()", ".range(0, 49)"]) {
    assert.equal(contar(`export const q = (db) => db.from("x").select("*")${sufixo};`).length, 0, sufixo);
  }
});

test("nao conta select com count (consulta de contagem)", () => {
  const fonte = `export const q = (db) => db.from("x").select("*", { count: "exact", head: true });`;
  assert.equal(contar(fonte).length, 0);
});

test("nao conta escrita", () => {
  for (const sufixo of [".insert({ a: 1 })", ".update({ a: 1 })", ".upsert({ a: 1 })", ".delete()"]) {
    assert.equal(contar(`export const q = (db) => db.from("x")${sufixo}.eq("id", 1);`).length, 0, sufixo);
  }
});

test("cadeia aninhada em callback tambem e medida", () => {
  const achados = contar(`
    export async function f(db, ids) {
      return Promise.all(ids.map((id) => db.from("x").select("*").eq("id", id)));
    }`);
  assert.equal(achados.length, 1);
});

function raiz() {
  return mkdtempSync(path.join(tmpdir(), "unbounded-select-"));
}

// Raiz sintetica com o pacote typescript copiado do repositorio: o script
// resolve o compilador por node_modules/typescript/lib/typescript.js.
function preparar({ arquivos, baseline }) {
  const root = raiz();
  mkdirSync(path.join(root, "scripts", "ci"), { recursive: true });
  mkdirSync(path.join(root, "src", "services"), { recursive: true });
  mkdirSync(path.join(root, "node_modules", "typescript", "lib"), { recursive: true });
  cpSync(SCRIPT, path.join(root, "scripts", "ci", "unbounded-select-ratchet.mjs"));
  cpSync(TS_ENTRY, path.join(root, "node_modules", "typescript", "lib", "typescript.js"));
  writeFileSync(
    path.join(root, "scripts", "ci", "unbounded-select-baseline.json"),
    `${JSON.stringify({ arquivos: baseline }, null, 2)}\n`,
    "utf8",
  );
  for (const [nome, fonte] of Object.entries(arquivos)) {
    // Nome com pasta vai para `src/<pasta>`; sem pasta, para `src/services`.
    const destino = nome.includes("/") ? path.join(root, "src", nome) : path.join(root, "src", "services", nome);
    mkdirSync(path.dirname(destino), { recursive: true });
    writeFileSync(destino, fonte, "utf8");
  }
  return root;
}

function rodar(root) {
  return spawnSync(process.execPath, [path.join(root, "scripts", "ci", "unbounded-select-ratchet.mjs")], {
    cwd: root,
    encoding: "utf8",
  });
}

const SEM_TETO = `export const q = (db) => db.from("x").select("*").eq("a", 1);\n`;

test("exit 0 quando a contagem esta no baseline", () => {
  const root = preparar({ arquivos: { "aService.ts": SEM_TETO }, baseline: { "src/services/aService.ts": 1 } });
  try {
    const r = rodar(root);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /consultas sem limite: 1 \(baseline: 1\)/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("exit 1 quando uma consulta nova sem teto entra", () => {
  const novo = `${SEM_TETO}export const q2 = (db) => db.from("y").select("*").eq("b", 2);\n`;
  const root = preparar({ arquivos: { "aService.ts": novo }, baseline: { "src/services/aService.ts": 1 } });
  try {
    const r = rodar(root);
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, /aService\.ts: 2 \(baseline 1\)/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("exit 1 quando o arquivo nem existia no baseline", () => {
  const root = preparar({ arquivos: { "novoService.ts": SEM_TETO }, baseline: {} });
  try {
    const r = rodar(root);
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, /novoService\.ts: 1 \(baseline 0\)/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("exit 2 (falha operacional) quando o compilador nao esta instalado", () => {
  const root = preparar({ arquivos: {}, baseline: {} });
  rmSync(path.join(root, "node_modules"), { recursive: true, force: true });
  try {
    const r = rodar(root);
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /TypeScript local nao encontrado/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("exit 1 quando a consulta nova nasce em pagina, componente, store ou contexto", () => {
  for (const arquivo of ["pages/Nova.tsx", "components/x/Painel.tsx", "stores/s.ts", "contexts/C.tsx"]) {
    const root = preparar({ arquivos: { [arquivo]: SEM_TETO }, baseline: {} });
    try {
      const r = rodar(root);
      assert.equal(r.status, 1, `${arquivo}: ${r.stdout}`);
      assert.ok(r.stderr.includes(`src/${arquivo}: 1 (baseline 0)`), r.stderr);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

test("arquivo de teste nao entra na conta", () => {
  const root = preparar({ arquivos: { "test/algo.ts": SEM_TETO, "pages/a.test.tsx": SEM_TETO }, baseline: {} });
  try {
    assert.equal(rodar(root).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("mover o arquivo do baseline reprova, em vez de comemorar consulta corrigida", () => {
  const root = preparar({ arquivos: { "features/x.ts": "export const a = 1;\n" }, baseline: { "src/services/x.ts": 3 } });
  try {
    const r = rodar(root);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /nao existem mais/u);
    assert.match(r.stderr, /src\/services\/x\.ts/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("exit 2 quando a pasta varrida nao existe", () => {
  const root = preparar({ arquivos: {}, baseline: {} });
  rmSync(path.join(root, "src"), { recursive: true, force: true });
  try {
    const r = rodar(root);
    assert.equal(r.status, 2, r.stdout);
    assert.match(r.stderr, /Nada foi medido/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
