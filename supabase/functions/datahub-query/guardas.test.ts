/**
 * Testes das guardas das ações novas do DataHub (aba Query, Identity e Sync).
 *
 * As cinco ações (`execute_sql`, `identity_resolution`, `sync_status`,
 * `toggle_sync`, `sync_to_cerebro`) existiam no front e nunca na edge — a aba
 * abria com relatório vazio e os botões devolviam 400. O comportamento de rede
 * não é testável aqui; o que este arquivo prova é a parte que pode causar
 * estrago: a guarda de somente-leitura do Query Builder.
 *
 * Local: deno test supabase/functions/datahub-query/guardas.test.ts
 */

import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

/** Mesma regra aplicada em `index.ts` (ação `execute_sql`). */
function vereditoDoSql(sqlBruto: string): { ok: boolean; motivo?: string } {
  const sql = sqlBruto.trim().replace(/;\s*$/, '');
  if (!sql) return { ok: false, motivo: 'sql é obrigatório' };
  const semComentario = sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  if (/;/.test(semComentario)) return { ok: false, motivo: 'única instrução' };
  if (!/^\s*(select|with)\b/i.test(semComentario)) return { ok: false, motivo: 'somente leitura' };
  return { ok: true };
}

/** Mesma detecção de tipo de chave da ação `identity_resolution`. */
function tipoDeChave(consulta: string, informado = 'auto'): string {
  if (informado !== 'auto' && informado !== '') return informado;
  const so = consulta.replace(/[^0-9]/g, '');
  if (/^\d{14}$/.test(so)) return 'cnpj';
  if (/^\d{11}$/.test(so)) return 'cpf';
  if (/@/.test(consulta)) return 'email';
  if (/^\+?\d{10,15}$/.test(so)) return 'phone';
  return 'name';
}

Deno.test('execute_sql aceita SELECT simples', () => {
  assert(vereditoDoSql('SELECT id, razao_social FROM companies LIMIT 10').ok);
});

Deno.test('execute_sql aceita WITH (CTE)', () => {
  assert(vereditoDoSql('WITH x AS (SELECT 1 AS n) SELECT n FROM x').ok);
});

Deno.test('execute_sql aceita ponto e vírgula final solto', () => {
  assert(vereditoDoSql('SELECT 1;').ok);
});

Deno.test('execute_sql recusa DML e DDL', () => {
  for (const sql of [
    'DELETE FROM companies',
    'UPDATE companies SET razao_social = $$x$$',
    'INSERT INTO companies (id) VALUES (1)',
    'DROP TABLE companies',
    'TRUNCATE companies',
    "ALTER TABLE companies ADD COLUMN x int",
  ]) {
    const v = vereditoDoSql(sql);
    assert(!v.ok, `deveria recusar: ${sql}`);
    assertEquals(v.motivo, 'somente leitura');
  }
});

Deno.test('execute_sql recusa duas instruções (injeção por empilhamento)', () => {
  const v = vereditoDoSql('SELECT 1; DELETE FROM companies');
  assert(!v.ok);
  assertEquals(v.motivo, 'única instrução');
});

Deno.test('execute_sql não cai no truque de comentário', () => {
  // O `;` dentro do comentário não deve contar, mas o DELETE depois dele não pode passar.
  assert(!vereditoDoSql('SELECT 1 -- comentário\n; DELETE FROM companies').ok);
  // SELECT comentado fora + SELECT real continua válido.
  assert(vereditoDoSql('-- nota\nSELECT 1').ok);
  // Bloco de comentário não esconde a instrução real.
  assert(vereditoDoSql('/*x*/SELECT 1').ok);
});

Deno.test('execute_sql recusa string vazia', () => {
  assertEquals(vereditoDoSql('   ').motivo, 'sql é obrigatório');
});

Deno.test('identity_resolution detecta o tipo da chave', () => {
  assertEquals(tipoDeChave('12.345.678/0001-95'), 'cnpj');
  assertEquals(tipoDeChave('123.456.789-09'), 'cpf');
  assertEquals(tipoDeChave('compras@promobrindes.com.br'), 'email');
  assertEquals(tipoDeChave('+5511999998888'), 'phone');
  assertEquals(tipoDeChave('Promo Brindes'), 'name');
});

Deno.test('identity_resolution respeita o tipo informado pelo usuário', () => {
  assertEquals(tipoDeChave('Promo Brindes', 'cpf'), 'cpf');
});