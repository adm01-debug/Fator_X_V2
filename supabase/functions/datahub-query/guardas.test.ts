/**
 * Testes das guardas das ações novas do DataHub (aba Query, Identity e Sync).
 *
 * As cinco ações (`execute_sql`, `identity_resolution`, `sync_status`,
 * `toggle_sync`, `sync_to_cerebro`) existiam no front e nunca na edge — a aba
 * abria com relatório vazio e os botões devolviam 400. O comportamento de rede
 * não é testável aqui; o que este arquivo prova é a parte que pode causar
 * estrago: a guarda de somente-leitura do Query Builder.
 *
 * Carrega `guardas.ts` — o MESMO módulo que o `index.ts` usa. Se a regra mudar
 * lá, este teste acusa.
 *
 * Local: deno test supabase/functions/datahub-query/guardas.test.ts
 */

import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { tipoDeChave, vereditoDoSql } from './guardas.ts';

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
    'ALTER TABLE companies ADD COLUMN x int',
  ]) {
    const v = vereditoDoSql(sql);
    assert(!v.ok, `deveria recusar: ${sql}`);
    assertEquals(v.motivo?.startsWith('O Query Builder é somente leitura'), true);
  }
});

Deno.test('execute_sql recusa duas instruções (injeção por empilhamento)', () => {
  const v = vereditoDoSql('SELECT 1; DELETE FROM companies');
  assert(!v.ok);
  assertEquals(v.motivo, 'Envie uma única instrução SQL');
});

Deno.test('execute_sql não cai no truque de comentário', () => {
  assert(!vereditoDoSql('SELECT 1 -- comentário\n; DELETE FROM companies').ok);
  assert(vereditoDoSql('-- nota\nSELECT 1').ok);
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

Deno.test('execute_sql recusa CTE que grava (WITH ... DELETE RETURNING)', () => {
  for (const sql of [
    'WITH x AS (DELETE FROM companies RETURNING *) SELECT * FROM x',
    'with x as (update companies set nome = 1 returning id) select id from x',
    'SELECT * INTO copia FROM companies',
  ]) {
    assert(!vereditoDoSql(sql).ok, `deveria recusar: ${sql}`);
  }
});

Deno.test('execute_sql aceita palavra de escrita dentro de texto e em nome de coluna', () => {
  assert(vereditoDoSql("SELECT id FROM logs WHERE acao = 'delete' AND obs = 'it''s drop'").ok);
  assert(vereditoDoSql('SELECT created_at, updated_at, "update" FROM companies').ok);
});
