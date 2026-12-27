#!/usr/bin/env node
// Unit tests for adr006-ratchet.mjs. Fixtures live in a temp directory.

import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(AQUI, "adr006-ratchet.mjs");
const MAX_BUFFER = 8 * 1024 * 1024;
const IMPORTA_CLIENT = "import { supabase } from \"@/integrations/supabase/client\";\n";

function fixture() {
  return mkdtempSync(path.join(tmpdir(), "adr006-ratchet-"));
}

function preparar({ files = {}, baseline = 0, baselineExtended = 0, baselineInvoke = 0 } = {}) {
  const root = fixture();
  mkdirSync(path.join(root, "src", "services"), { recursive: true });
  mkdirSync(path.join(root, "scripts", "ci"), { recursive: true });
  for (const [relPath, content] of Object.entries(files)) {
    const full = path.join(root, "src", relPath);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content, "utf8");
  }
  writeFileSync(
    path.join(root, "scripts", "ci", "adr006-baseline.json"),
    JSON.stringify(
      { baseline, baselineExtended, baselineInvoke, generatedAt: "2026-12-03", schemaVersion: 2 },
      null,
      2,
    ) + "\n",
    "utf8",
  );
  cpSync(SCRIPT, path.join(root, "scripts", "ci", "adr006-ratchet.mjs"));
  return { root };
}

function rodar(root, extra = []) {
  return spawnSync(process.execPath, [path.join(root, "scripts", "ci", "adr006-ratchet.mjs"), ...extra], {
    encoding: "utf8",
    maxBuffer: MAX_BUFFER,
  });
}

test("sem ocorrencias e baseline 0: passa", () => {
  const { root } = preparar({ files: { "services/a.ts": "export const a = 1;\n" } });
  try {
    assert.equal(rodar(root).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("from() pelo client de auth com baseline 0: falha e nomeia o arquivo", () => {
  const { root } = preparar({
    files: { "services/x.ts": IMPORTA_CLIENT + "await supabase.from(\"t\").select();\n" },
  });
  try {
    const r = rodar(root);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /src\/services\/x\.ts: 1/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("externalClient nao conta", () => {
  const { root } = preparar({
    files: {
      "services/x.ts":
        "import { supabaseExternal as supabase } from \"@/integrations/supabase/externalClient\";\n" +
        "await supabase.from(\"t\").select();\nawait supabase.rpc(\"r\");\n",
    },
  });
  try {
    assert.equal(rodar(root).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("alias e import type sao respeitados", () => {
  const { root } = preparar({
    files: {
      "services/alias.ts":
        "import { supabase as sb } from \"@/integrations/supabase/client\";\n" +
        "await sb.from(\"t\").select();\n",
      "services/tipo.ts":
        "import type { supabase } from \"@/integrations/supabase/client\";\n" +
        "declare const supabase: any;\nawait supabase.from(\"t\").select();\n",
    },
  });
  try {
    const r = rodar(root);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /src\/services\/alias\.ts: 1/u);
    assert.doesNotMatch(r.stderr, /tipo\.ts/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("comentario e arquivo de teste nao contam", () => {
  const { root } = preparar({
    files: {
      "services/comentario.ts":
        IMPORTA_CLIENT + "// antes: supabase.from(\"t\")\n/* supabase.rpc(\"r\") */\nexport const a = 1;\n",
      "services/x.test.ts": IMPORTA_CLIENT + "await supabase.from(\"t\").select();\n",
    },
  });
  try {
    assert.equal(rodar(root).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("acima do baseline falha; abaixo passa e pede ajuste", () => {
  const files = {
    "services/a.ts": IMPORTA_CLIENT + "await supabase.from(\"t\").select();\n",
    "services/b.ts": IMPORTA_CLIENT + "await supabase.rpc(\"r\");\n",
  };
  const { root } = preparar({ files, baseline: 1 });
  try {
    assert.equal(rodar(root).status, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  const segundo = preparar({ files, baseline: 3 });
  try {
    const r = rodar(segundo.root);
    assert.equal(r.status, 0);
    assert.match(r.stdout, /1 chamada\(s\) migrada\(s\)\. Aperte o baseline/u);
  } finally {
    rmSync(segundo.root, { recursive: true, force: true });
  }
});

test("--update-baseline reescreve o baseline", () => {
  const { root } = preparar({
    files: { "services/a.ts": IMPORTA_CLIENT + "await supabase.from(\"t\").select();\n" },
    baseline: 0,
  });
  try {
    assert.equal(rodar(root).status, 1);
    assert.equal(rodar(root, ["--update-baseline"]).status, 0);
    assert.equal(rodar(root).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// ---- escopo ampliado (etapa 162) ----

test("hook com from() pelo client de auth falha pelo escopo ampliado", () => {
  const { root } = preparar({
    files: { "services/a.ts": "export const a = 1;\n", "hooks/useAlgo.ts": IMPORTA_CLIENT + "const q = supabase.from(\"t\");\n" },
    baselineExtended: 0,
  });
  try {
    const r = rodar(root);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /src\/hooks\/useAlgo\.ts: 1/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("cast (supabase as unknown as {...}).from() e contado", () => {
  const { root } = preparar({
    files: {
      "hooks/useCast.ts":
        IMPORTA_CLIENT +
        "const q = (supabase as unknown as { from: (t: string) => unknown }).from(\"t\");\n",
    },
    baselineExtended: 0,
  });
  try {
    const r = rodar(root);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /src\/hooks\/useCast\.ts: 1/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("alias tipado de supabase sem from() direto nao conta", () => {
  const { root } = preparar({
    files: {
      "hooks/useCastLinha.ts":
        IMPORTA_CLIENT +
        "const sb = supabase as unknown as { from: (t: string) => unknown };\nconst q = sb.from(\"t\");\n",
    },
    baselineExtended: 0,
  });
  try {
    const r = rodar(root);
    assert.equal(r.status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("stores, lib e pages no escopo ampliado; components tambem", () => {
  const { root } = preparar({
    files: {
      "stores/store.ts": IMPORTA_CLIENT + "await supabase.rpc(\"r\");\n",
      "lib/helper.ts": IMPORTA_CLIENT + "const q = supabase.from(\"t\");\n",
      "pages/Pagina.tsx": IMPORTA_CLIENT + "const q = supabase.from(\"t\");\n",
      "components/Card.tsx": IMPORTA_CLIENT + "const q = supabase.from(\"t\");\n",
    },
    baselineExtended: 3,
  });
  try {
    const r = rodar(root);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /1 chamada\(s\) nova\(s\)/u);
    assert.match(r.stderr, /src\/components\/Card\.tsx: 1/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("baseline sem baselineExtended falha, em vez de passar em silencio", () => {
  const { root } = preparar({ files: { "services/a.ts": "export const a = 1;\n" } });
  try {
    const arquivo = path.join(root, "scripts", "ci", "adr006-baseline.json");
    writeFileSync(arquivo, JSON.stringify({ baseline: 0, schemaVersion: 1 }) + "\n", "utf8");
    const r = rodar(root);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /baselineExtended/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});


test("baseline sem baselineInvoke falha, em vez de passar em silencio", () => {
  // Etapa 204: a segunda contagem (functions.invoke) tem baseline proprio. Um
  // baseline antigo nao pode deixar 93 invocacoes passarem sem numero.
  const { root } = preparar({ files: { "services/a.ts": "export const a = 1;\n" } });
  try {
    const arquivo = path.join(root, "scripts", "ci", "adr006-baseline.json");
    writeFileSync(
      arquivo,
      JSON.stringify({ baseline: 0, baselineExtended: 0, schemaVersion: 2 }) + "\n",
      "utf8",
    );
    const r = rodar(root);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /baselineInvoke/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("functions.invoke pelo client de auth conta na contagem de invoke", async () => {
  const { countByKind } = await import("./adr006-ratchet.mjs");
  const src = [
    "import { supabase } from '@/integrations/supabase/client';",
    "await supabase.functions.invoke('llm-gateway', { body: {} });",
    "await supabase.functions.invoke('edge-b', { body: {} });",
    "const { data } = await supabase.from('agents').select('*');",
  ].join("\n");
  assert.deepEqual(countByKind(src, "src/services/x.ts"), { data: 1, invoke: 2, total: 3 });
});

test("invoke CORRETO pelo supabaseExternal nao entra na conta nem deixa o data negativo", async () => {
  const { countByKind } = await import("./adr006-ratchet.mjs");
  const src = [
    "import { supabase } from '@/integrations/supabase/client';",
    "import { supabaseExternal } from '@/integrations/supabase/externalClient';",
    "const { data } = await supabase.from('agents').select('*');",
    "await supabaseExternal.functions.invoke('edge-a', { body: {} });",
    "await supabaseExternal.functions.invoke('edge-b', { body: {} });",
  ].join("\n");
  assert.deepEqual(countByKind(src, "src/pages/Mista.tsx"), { data: 1, invoke: 0, total: 1 });
});

test("arquivo com invokes corretos nao abate a violacao de outro arquivo", () => {
  // baselineInvoke 2: era o cenario em que o ratchet passava verde com duas violacoes.
  const { root } = preparar({
    baselineInvoke: 2,
    files: {
      "pages/Masker.tsx": [
        "import { supabase } from '@/integrations/supabase/client';",
        "import { supabaseExternal } from '@/integrations/supabase/externalClient';",
        "supabase.from('a');",
        "supabaseExternal.functions.invoke('x');",
        "supabaseExternal.functions.invoke('y');",
      ].join("\n"),
      "pages/Nova.tsx": "import { supabase } from '@/integrations/supabase/client';\nsupabase.from('b');\n",
    },
  });
  try {
    const r = rodar(root);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /src\/pages\/Masker\.tsx: 1/u);
    assert.match(r.stderr, /src\/pages\/Nova\.tsx: 1/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
