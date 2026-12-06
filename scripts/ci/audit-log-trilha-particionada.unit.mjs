import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

// Etapa 061: a trilha de auditoria gravavel e `audit_log_v2` (particionada).
// `public.audit_log` tem o trigger `trg_audit_log_partition`, que roda DDL
// (`CREATE TABLE ... PARTITION OF`) e aborta com 55006 quando o INSERT vem de
// dentro de uma funcao/RPC. Alem disso, `audit_log_v2.resource_type` e NOT NULL
// (em `audit_log` nao e), entao INSERT sem a coluna falha com 23502.
//
// Medido em producao em 04/12/2026: depois que a 20261203000000 trocou apenas
// `log_audit_entry`, o job `RLS Tests` passou a falhar com
// "null value in column resource_type of relation audit_log_v2_2026_12"
// (tests/rls/personas.test.ts:144).
//
// Este teste reproduz o estado FINAL de cada funcao (migrations em ordem
// lexicografica, a ultima definicao vence) e exige: funcao que grave em
// `audit_log` nao pode existir, e INSERT em `audit_log_v2` preenche resource_type.

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = path.join(AQUI, "..", "..", "supabase", "migrations");

const INSERT_LOG_LEGADO = /INSERT\s+INTO\s+(?:public\.)?audit_log\s*\(/i;
const INSERT_V2 = /INSERT\s+INTO\s+(?:public\.)?audit_log_v2\s*\(([^)]*)\)/gi;
const DEF_FUNCAO = /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+public\.(\w+)\s*\([\s\S]*?AS\s+\$(\w*)\$([\s\S]*?)\$\2\$/gi;

function definicoes() {
  const nomes = readdirSync(MIGRATIONS)
    .filter((nome) => nome.endsWith(".sql"))
    .sort();
  const final = new Map();
  for (const nome of nomes) {
    const sql = readFileSync(path.join(MIGRATIONS, nome), "utf8");
    for (const m of sql.matchAll(DEF_FUNCAO)) {
      final.set(m[1], { migration: nome, funcao: m[1], corpo: m[3] });
    }
  }
  return [...final.values()];
}

test("nenhuma funcao do estado final grava na trilha legada audit_log", () => {
  const infratoras = definicoes()
    .filter((f) => INSERT_LOG_LEGADO.test(f.corpo))
    .map((f) => `${f.migration}:${f.funcao}`);
  assert.deepEqual(infratoras, [], `use audit_log_v2 + resource_type: ${infratoras.join(", ")}`);
});

test("INSERT em audit_log_v2 dentro de funcao preenche resource_type", () => {
  const infratoras = definicoes()
    .filter((f) => [...f.corpo.matchAll(INSERT_V2)].some((m) => !/resource_type/i.test(m[1])))
    .map((f) => `${f.migration}:${f.funcao}`);
  assert.deepEqual(infratoras, [], `resource_type e NOT NULL: ${infratoras.join(", ")}`);
});

test("guarda-corpo: as funcoes auditadas estao cobertas pelo teste", () => {
  const nomes = definicoes().map((f) => f.funcao);
  for (const esperada of [
    "log_audit_entry",
    "register_vendor",
    "close_risk",
    "publish_postmortem",
    "update_pentest_finding_status",
    "record_secret_rotation",
  ]) {
    assert.ok(nomes.includes(esperada), `${esperada} nao foi encontrada nas migrations`);
  }
});

test("prova negativa: INSERT na trilha legada e detectado", () => {
  const corpo =
    "\nBEGIN\n  INSERT INTO public.audit_log(user_id, action, entity_type, entity_id, metadata)\n" +
    "  VALUES (auth.uid(), 'x', 'y', 'z', '{}');\nEND;\n";
  assert.equal(INSERT_LOG_LEGADO.test(corpo), true);
});

test("prova negativa: audit_log_v2 sem resource_type e detectado", () => {
  const corpo =
    "\nBEGIN\n  INSERT INTO public.audit_log_v2 (user_id, action, entity_type, entity_id, metadata)\n" +
    "  VALUES (auth.uid(), 'x', 'y', 'z', '{}');\nEND;\n";
  const alvos = [...corpo.matchAll(INSERT_V2)];
  assert.equal(alvos.length, 1);
  assert.doesNotMatch(alvos[0][1], /resource_type/i);
});

test("prova negativa: a ultima definicao da funcao e a que vale", () => {
  const antiga = "CREATE OR REPLACE FUNCTION public.f() RETURNS void LANGUAGE plpgsql AS $fn$ BEGIN END; $fn$;";
  const nova =
    "CREATE OR REPLACE FUNCTION public.f() RETURNS void LANGUAGE plpgsql AS $fn$ " +
    "BEGIN INSERT INTO public.audit_log_v2 (user_id, resource_type) VALUES (auth.uid(), 'x'); END; $fn$;";
  const final = new Map();
  for (const sql of [antiga, nova]) {
    for (const m of sql.matchAll(DEF_FUNCAO)) final.set(m[1], { funcao: m[1], corpo: m[3] });
  }
  assert.equal(INSERT_LOG_LEGADO.test(final.get("f").corpo), false);
});