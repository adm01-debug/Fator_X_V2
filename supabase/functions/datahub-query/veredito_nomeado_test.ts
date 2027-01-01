import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { vereditoDoSql } from "./guardas.ts";

Deno.test("E100: recusa UPDATE/DELETE/WITH+escrita mesmo com papel admin (execute_sql)", () => {
  // [sql, trecho do motivo devolvido]
  const casos: Array<[string, string]> = [
    ["UPDATE companies SET razao_social = 'x' WHERE id = 1", "somente leitura"],
    ["DELETE FROM companies WHERE id = 1", "somente leitura"],
    ["WITH x AS (UPDATE companies SET razao_social='x' RETURNING id) SELECT * FROM x", "UPDATE"],
    ["WITH x AS (DELETE FROM companies RETURNING id) SELECT * FROM x", "DELETE"],
    ["INSERT INTO companies (razao_social) VALUES ('x')", "somente leitura"],
  ];
  for (const [sql, esperado] of casos) {
    const v = vereditoDoSql(sql);
    assert(!v.ok, `deveria recusar: ${sql}`);
    assert(v.motivo?.includes(esperado), `motivo=${v.motivo}`);
    console.log(`recusado [${v.motivo}] para: ${sql}`);
  }
  assertEquals(vereditoDoSql("SELECT id, razao_social FROM companies LIMIT 10").ok, true);
  console.log("aceito: SELECT id, razao_social FROM companies LIMIT 10");
});
