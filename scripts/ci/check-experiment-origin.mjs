#!/usr/bin/env node
// Guard da etapa 128/129 de `docs/qa/04-PLANO.md` (DATA-01).
//
// O defeito original: o botão "Simular 50 runs" gravava métricas fabricadas na
// mesma tabela da medição real, e a RPC que libera a promoção de um prompt
// contava qualquer linha. As correções vivem em arquivos que nada obriga a
// manter assim:
//
//   1. migration `*_prompt_experiment_runs_origin.sql` — coluna `origin`;
//   2. migration mais recente que redefina `compute_experiment_stats` — precisa
//      filtrar `origin = 'measured'` e expor `excluded_runs`;
//   3. `recordRun` — `origin` obrigatório no tipo.
//
// Sem este guard, uma migration futura que faça `CREATE OR REPLACE` da RPC a
// partir de uma cópia antiga devolve o número contaminado em silêncio: nada
// quebra, nenhum teste falha, e o dado que decide a promoção volta a mentir.
//
// Usage: node scripts/ci/check-experiment-origin.mjs [--root <dir>]
// Exit: 0 = ok, 1 = regressão, 2 = não verificado (arquivo esperado ausente).

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.join(__dirname, "..", "..");

const SERVICE = "src/services/promptExperimentService.ts";
const ORIGIN_MIGRATION = /^(\d+)_prompt_experiment_runs_origin\.sql$/;

export function listMigrations(root) {
  const dir = path.join(root, "supabase", "migrations");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

/** Migração mais recente (por prefixo numérico) que cria/redefine a RPC. */
export function latestStatsMigration(migrations, readFile) {
  let best = null;
  for (const file of migrations) {
    const sql = readFile(file);
    // So a definicao da RPC conta; quem apenas a consulta (promocao de vencedor)
    // nao pode ser lido como ultima definicao.
    if (!/CREATE\s+(OR\s+REPLACE\s+)?FUNCTION\s+(public\.)?compute_experiment_stats\s*\(/i.test(sql)) continue;
    if (!best || file > best) best = file;
  }
  return best;
}

export function analisarCorpoStats(sql) {
  const problemas = [];
  // Só os SELECT de contagem por variante precisam do filtro; exigir o filtro em
  // toda cláusula "experiment_id = p_experiment_id AND variant" é o critério seguro.
  // A contagem por variante e a unica que nao projeta colunas antes do WHERE; a linha
  // "COUNT(*) FILTER (WHERE success)" que precede o WHERE nao pode contar como variante.
  const selects = sql.match(/(?<!FILTER\s\()\bWHERE\s+experiment_id\s*=\s*p_experiment_id\s+AND\s+variant\s*=\s*'[ab]'/gi) ?? [];
  const filtrados = sql.match(
    /WHERE\s+experiment_id\s*=\s*p_experiment_id\s+AND\s+variant\s*=\s*'[ab]'\s+AND\s+origin\s*=\s*'measured'/gi,
  ) ?? [];
  if (selects.length < 2) {
    problemas.push(`esperava 2 SELECT por variante em compute_experiment_stats, achei ${selects.length}`);
  }
  if (filtrados.length !== selects.length) {
    problemas.push(
      `SELECT por variante sem filtro de origem: ${selects.length - filtrados.length} de ${selects.length}`,
    );
  }
  if (!/SECURITY\s+DEFINER/i.test(sql)) problemas.push("função não é SECURITY DEFINER (ou deixou de ser)");
  if (!/SET\s+search_path/i.test(sql)) problemas.push("SECURITY DEFINER sem SET search_path");
  if (!/excluded_runs/.test(sql)) problemas.push("retorno sem excluded_runs");
  return problemas;
}

export function analisarOriginMigration(sql) {
  const problemas = [];
  if (!/ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+origin/i.test(sql)) problemas.push("sem ADD COLUMN origin");
  if (!/DEFAULT\s+'unknown'/i.test(sql)) problemas.push("default não é 'unknown' (o passado não é medição)");
  if (!/origin\s+IN\s*\(\s*'measured'\s*,\s*'simulated'\s*,\s*'unknown'\s*\)/i.test(sql)) {
    problemas.push("CHECK sem os três valores");
  }
  return problemas;
}

export function analisarServico(ts) {
  const problemas = [];
  // origin obrigatório: a linha de tipo tem de existir sem `?`.
  const linha = ts.split("\n").find((l) => /^\s*origin:\s/.test(l));
  if (!linha) problemas.push("recordRun sem origin obrigatório no tipo");
  else if (!/'measured'\s*\|\s*'simulated'/.test(linha)) {
    problemas.push("origin não é 'measured' | 'simulated'");
  }
  return problemas;
}

export function verificar(root, readFile = (rel) => readFileSync(path.join(root, rel), "utf8")) {
  const erros = [];
  const migrations = listMigrations(root);

  const originFile = migrations.find((f) => ORIGIN_MIGRATION.test(f));
  if (!originFile) {
    return { verificado: false, erros: ["migration da etapa 128 (prompt_experiment_runs_origin) não existe"] };
  }
  for (const p of analisarOriginMigration(readFile(path.join("supabase", "migrations", originFile)))) {
    erros.push(`${originFile}: ${p}`);
  }

  const statsFile = latestStatsMigration(migrations, (f) => readFile(path.join("supabase", "migrations", f)));
  if (!statsFile) {
    erros.push("nenhuma migration define compute_experiment_stats");
  } else {
    for (const p of analisarCorpoStats(readFile(path.join("supabase", "migrations", statsFile)))) {
      erros.push(`${statsFile}: ${p}`);
    }
  }

  for (const p of analisarServico(readFile(SERVICE))) erros.push(`${SERVICE}: ${p}`);

  return { verificado: true, erros, statsFile, originFile };
}

function main() {
  const i = process.argv.indexOf("--root");
  const root = i >= 0 ? path.resolve(process.argv[i + 1]) : DEFAULT_ROOT;
  const r = verificar(root);
  if (!r.verificado || r.erros.length) {
    for (const e of r.erros) console.error(`✗ ${e}`);
    process.exit(r.verificado ? 1 : 2);
  }
  console.log(
    `✓ origem dos experimentos preservada: ${r.originFile} + ${r.statsFile} filtram 'measured' e expõem excluded_runs`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) main();
