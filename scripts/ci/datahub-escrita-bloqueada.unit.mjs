import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

// Etapa E100 (alarme 10542): o `datahub-query` tem trava de escrita no proprio handler,
// e antes desta guarda a unica prova era leitura de codigo. `handler.test.ts` chama o
// handler de verdade (sem rede, fetch com duble) e exige 403 nas 4 acoes de escrita x 6
// entidades de outro dono, 400 para SQL de escrita e 400 para acao de exportacao.
//
// Este arquivo fica em `scripts/ci/*.unit.mjs` porque e este o caminho que a verificacao
// do repo roda ("Testes dos proprios guards"). Sem deno instalado, o teste e PULADO com
// aviso em vez de falhar: o job nao ganha uma dependencia nova, e a prova local continua
// sendo `deno test supabase/functions/datahub-query/`.

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(AQUI, "..", "..");
const PASTA = path.join(RAIZ, "supabase", "functions", "datahub-query");
const TESTE = path.join(PASTA, "handler.test.ts");
const HANDLER = path.join(PASTA, "handler.ts");

const deno = spawnSync("deno", ["--version"], { encoding: "utf8" });
const temDeno = deno.status === 0;

test("o handler do datahub-query tem prova de comportamento versionada", () => {
  assert.ok(existsSync(HANDLER), "handler.ts precisa existir: a prova roda contra ele");
  assert.ok(existsSync(TESTE), "handler.test.ts precisa existir");
});

test("as recusas do datahub-query passam (4 acoes x 6 entidades = 403, SQL de escrita = 400)", (t) => {
  if (!temDeno) {
    t.skip("deno nao instalado neste runner: rode `deno test supabase/functions/datahub-query/`");
    return;
  }
  const r = spawnSync(
    "deno",
    ["test", "--allow-net", "--allow-env", "--allow-read", "--no-check", TESTE],
    { cwd: RAIZ, encoding: "utf8", timeout: 120_000 },
  );
  // O deno colore a saida mesmo sem TTY: as cores saem antes de casar o resumo.
  const semCor = (texto) => String(texto ?? "").replace(/\x1B\[[0-9;]*m/g, "");
  const saida = semCor(`${r.stdout ?? ""}${r.stderr ?? ""}`);
  assert.equal(r.status, 0, `deno test falhou:\n${saida.slice(-2000)}`);
  assert.match(saida, /ok \| \d+ passed \| 0 failed/);
});