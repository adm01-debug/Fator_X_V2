// Testes do guard da etapa 128/129 (`check-experiment-origin.mjs`).
import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  analisarCorpoStats,
  analisarOriginMigration,
  analisarServico,
  latestStatsMigration,
  verificar,
} from "./check-experiment-origin.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

const STATS_OK = `
CREATE OR REPLACE FUNCTION public.compute_experiment_stats(p_experiment_id uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  SELECT COUNT(*) INTO v_a_n FROM public.prompt_experiment_runs
   WHERE experiment_id = p_experiment_id AND variant = 'a' AND origin = 'measured';
  SELECT COUNT(*) INTO v_b_n FROM public.prompt_experiment_runs
   WHERE experiment_id = p_experiment_id AND variant = 'b' AND origin = 'measured';
  RETURN jsonb_build_object('excluded_runs', 0);
END $function$;
`;

test("corpo com filtro de origem e search_path passa", () => {
  assert.deepEqual(analisarCorpoStats(STATS_OK), []);
});

test("SELECT por variante sem filtro de origem reprova", () => {
  const semFiltro = STATS_OK.replace(" AND origin = 'measured'", "").replace(" AND origin = 'measured'", "");
  const p = analisarCorpoStats(semFiltro);
  assert.equal(p.length, 1);
  assert.match(p[0], /2 de 2/);
});

test("uma variante filtrada e a outra não reprova", () => {
  const soA = STATS_OK.replace(" AND origin = 'measured'", "");
  const p = analisarCorpoStats(soA);
  assert.equal(p.length, 1, JSON.stringify(p));
  assert.match(p[0], /1 de 2/);
});

test("SECURITY DEFINER sem search_path reprova", () => {
  const p = analisarCorpoStats(STATS_OK.replace(" SET search_path TO 'public'", ""));
  assert.ok(p.some((x) => /search_path/.test(x)), JSON.stringify(p));
});

test("sem excluded_runs reprova", () => {
  const p = analisarCorpoStats(STATS_OK.replace("'excluded_runs', 0", "'x', 0"));
  assert.ok(p.some((x) => /excluded_runs/.test(x)));
});

test("migration de origem precisa de default 'unknown'", () => {
  const ok = `ALTER TABLE public.prompt_experiment_runs ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'unknown'
    CHECK (origin IN ('measured','simulated','unknown'));`;
  assert.deepEqual(analisarOriginMigration(ok), []);
  const errado = ok.replace("DEFAULT 'unknown'", "DEFAULT 'measured'");
  assert.ok(analisarOriginMigration(errado).some((x) => /unknown/.test(x)));
});

test("recordRun sem origin obrigatório reprova", () => {
  assert.deepEqual(analisarServico("    success?: boolean;\n    origin: 'measured' | 'simulated';\n"), []);
  assert.ok(analisarServico("    origin?: 'measured' | 'simulated';\n").length > 0);
  assert.ok(analisarServico("    success?: boolean;\n").length > 0);
});

test("repositório real passa a verificação", () => {
  const r = verificar(ROOT);
  assert.deepEqual(r.erros, []);
  assert.equal(r.verificado, true);
});

test("migration futura que redefina a RPC sem filtro é a que vale", () => {
  // Simula o futuro: uma migration nova com o corpo antigo sobrescreve a boa.
  const arquivos = {
    "supabase/migrations/20260101000000_stats_ok.sql": STATS_OK,
    "supabase/migrations/20991231000000_stats_velho.sql": STATS_OK.replace(
      / AND origin = 'measured'/g,
      "",
    ),
  };
  const readFile = (rel) => {
    if (rel in arquivos) return arquivos[rel];
    return `ALTER TABLE x ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'unknown'
      CHECK (origin IN ('measured','simulated','unknown'));`;
  };
  // listMigrations lê o diretório real; exercitamos a escolha do arquivo diretamente.
  const latest = latestStatsMigration(Object.keys(arquivos).map((f) => path.basename(f)), (f) =>
    readFile(`supabase/migrations/${f}`),
  );
  assert.equal(latest, "20991231000000_stats_velho.sql");
  assert.ok(analisarCorpoStats(readFile(`supabase/migrations/${latest}`)).length > 0);
});
