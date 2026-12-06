/**
 * Etapa 122 -- as 7 permissoes novas existem no seed E na matriz role_permissions.
 *
 * A assercao (b) da etapa 119 (`src/test/rbac-route-permissions.test.tsx`) ja pega
 * "permissao usada na rota e ausente no seed". Este guard cobre o outro lado, que
 * aquela nao ve: permissao criada e nao atribuida a ninguem -- tela inacessivel
 * para todo papel menos `workspace_admin`, que `useRBAC.ts` libera por desenho.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(AQUI, "..", "..");
const MIGRATIONS = path.join(RAIZ, "supabase", "migrations");

const NOVAS = [
  "security.read",
  "security.write",
  "compliance.read",
  "compliance.manage",
  "governance.write",
  "code.execute",
  "payouts.manage",
];

function sqlDeTodasAsMigrations() {
  return fs
    .readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => ({ arquivo: f, sql: fs.readFileSync(path.join(MIGRATIONS, f), "utf8") }));
}

function migrationDaEtapa() {
  const achada = sqlDeTodasAsMigrations().find((m) =>
    /rbac_permissoes_seguranca_compliance_governanca/.test(m.arquivo),
  );
  assert.ok(achada, "migration da etapa 122 nao encontrada em supabase/migrations");
  return achada.sql;
}

test("as 7 chaves novas estao no INSERT de public.permissions", () => {
  const sql = migrationDaEtapa();
  const inicio = sql.indexOf("INSERT INTO public.permissions");
  assert.ok(inicio >= 0, "migration sem INSERT INTO public.permissions");
  const bloco = sql.slice(inicio, sql.indexOf(";", inicio));
  for (const chave of NOVAS) {
    assert.ok(bloco.includes(`'${chave}'`), `${chave} nao esta no seed da etapa 122`);
  }
});

test("o seed usa ON CONFLICT compativel com o indice unico parcial", () => {
  // `idx_permissions_key_unique` e UNIQUE (key) WHERE key IS NOT NULL. O
  // `ON CONFLICT (key)` sem o predicado aborta com 42P10 no Postgres real.
  const sql = migrationDaEtapa();
  assert.match(
    sql,
    /ON CONFLICT \(key\) WHERE key IS NOT NULL DO NOTHING/,
    "ON CONFLICT (key) sem `WHERE key IS NOT NULL` nao casa com o indice parcial",
  );
});

test("a matriz role_permissions cobre as 7 chaves e e idempotente", () => {
  const sql = migrationDaEtapa();
  const matriz = sql.slice(sql.indexOf("INSERT INTO public.role_permissions"));
  assert.ok(matriz.length > 0, "migration sem matriz role_permissions");
  for (const chave of NOVAS) {
    assert.ok(matriz.includes(`'${chave}'`), `${chave} nao foi atribuida a papel nenhum`);
  }
  // `role_permissions` nao tem indice unico no par: `ON CONFLICT DO NOTHING` sem
  // alvo nao protege nada e a mesma migration duplicava a matriz na 2a execucao.
  assert.match(matriz, /NOT EXISTS/, "matriz precisa de NOT EXISTS para ser idempotente");
  assert.match(
    matriz,
    /CREATE UNIQUE INDEX IF NOT EXISTS idx_role_permissions_role_permission_unique/,
    "falta o indice unico que impede a proxima migration de duplicar o par",
  );
});

test("permissoes que sairam das rotas nao ficam orfas no seed", () => {
  // As rotas trocadas para security.*/compliance.* sao as do mapa da etapa 119;
  // `monitoring.audit` continua usado (audit log) e `settings.write` tambem --
  // so nao podem mais ser as unicas guardas de uma rota de seguranca.
  const app = fs.readFileSync(path.join(RAIZ, "src", "App.tsx"), "utf8");
  // Rotas sem guarda conscientes (etapa 154) estao na lista do teste 119: nao sao escopo desta etapa.
  const semGuardaConsciente = new Set([
    "/security/chaos-experiments",
    "/observability",
    "/observability/slo",
    "/observability/synthetic",
    "/observability/cost-anomalies",
    "/observability/game-days",
    "/observability/playbooks",
    "/observability/oncall",
    "/observability/postmortems",
  ]);
  const rotasSeguranca = [...app.matchAll(/path="(\/(?:security|compliance)[^"]*)"/g)]
    .map((m) => m[1])
    .filter((r) => !semGuardaConsciente.has(r));
  assert.ok(rotasSeguranca.length >= 15, `esperava 15+ rotas de seguranca, achei ${rotasSeguranca.length}`);
  for (const rota of rotasSeguranca) {
    const idx = app.indexOf(`path="${rota}"`);
    const bloco = app.slice(idx, idx + 400);
    const perm = /permission="([^"]+)"/.exec(bloco);
    assert.ok(perm, `${rota} ficou sem guarda`);
    // `settings.api_keys` fica: rotacao de segredo E gestao de chave de API, mesma pessoa.
    assert.ok(
      /^(?:security|compliance)\./.test(perm[1]) || perm[1] === "settings.api_keys",
      `${rota} ainda usa a permissao aproximada ${perm[1]}`,
    );
  }
});