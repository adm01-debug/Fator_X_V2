#!/usr/bin/env node
// Testes do db-drift-check.mjs contra um `psql` de mentira no PATH: nenhum caso fala com banco.
// Fica em scripts/ci/ porque é este glob que o guards.yml roda (`node --test scripts/ci/*.unit.mjs`).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'db-drift-check.mjs');
const SENHA = 'S3nh@ com espaço/e#hash';
const BANCO_OK = {
  schema_migrations: [{ version: '20260101000000' }],
  relrowsecurity: [{ total: 10, com_rls: 10 }],
  role_table_grants: [{ n: 0 }],
  pg_policy: [],
  pg_publication_tables: [{ k: 'crons', n: 'rotina-declarada' }],
};

/** Roda o script numa raiz sintética. `respostas`: pedaço da consulta → linhas (ou texto cru). */
function rodar({ respostas = BANCO_OK, falha = null, secret = SENHA, ref = 'refdeteste' } = {}) {
  const raiz = mkdtempSync(join(tmpdir(), 'db-drift-'));
  mkdirSync(join(raiz, 'supabase', 'migrations'), { recursive: true });
  mkdirSync(join(raiz, 'scripts', 'ci'), { recursive: true });
  mkdirSync(join(raiz, 'bin'));
  writeFileSync(join(raiz, 'supabase', 'migrations', '20260101000000_a.sql'), "SELECT cron.schedule('rotina-declarada', '0 3 * * *', 'SELECT 1');");
  writeFileSync(join(raiz, 'scripts', 'ci', 'policy-tenant-baseline.json'), '{"legado":[],"public":{},"deny":[]}');
  writeFileSync(join(raiz, 'scripts', 'ci', 'db-objetos-baseline.json'), '{"faltando":{},"cronsSemMigration":[]}');
  writeFileSync(join(raiz, 'respostas.json'), JSON.stringify({ respostas, falha }));
  writeFileSync(
    join(raiz, 'bin', 'psql'),
    `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === '--version') process.exit(0);
fs.appendFileSync(${JSON.stringify(join(raiz, 'chamadas.jsonl'))}, JSON.stringify({ args, senha: process.env.PGPASSWORD }) + '\\n');
const { respostas, falha } = JSON.parse(fs.readFileSync(${JSON.stringify(join(raiz, 'respostas.json'))}, 'utf8'));
if (falha) { process.stderr.write(falha); process.exit(2); }
const chave = Object.keys(respostas).find((k) => args.at(-1).includes(k));
const r = respostas[chave];
process.stdout.write(typeof r === 'string' ? r : JSON.stringify(r));
`,
  );
  chmodSync(join(raiz, 'bin', 'psql'), 0o755);
  const env = { ...process.env, PATH: `${join(raiz, 'bin')}${delimiter}${process.env.PATH}` };
  for (const k of ['DB_MCP_URL', 'GITHUB_BASE_REF', 'PGPASSWORD', 'SUPABASE_DB_REGION']) delete env[k];
  Object.assign(env, { SUPABASE_DB_URL: secret, SUPABASE_PROJECT_REF: ref });
  const r = spawnSync(process.execPath, [SCRIPT], { cwd: raiz, env, encoding: 'utf8' });
  const registro = join(raiz, 'chamadas.jsonl');
  const chamadas = existsSync(registro)
    ? readFileSync(registro, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    : [];
  return { status: r.status, saida: `${r.stdout}${r.stderr}`, chamadas };
}

/** Nenhuma forma da senha pode aparecer num texto que vai para o log público da CI. */
function semVazamento(texto) {
  for (const forma of [SENHA, encodeURIComponent(SENHA)]) assert.ok(!texto.includes(forma), 'a senha vazou');
}

test('banco conforme: 0, com a senha por PGPASSWORD e nunca no argv', () => {
  const url = `postgresql://postgres.refdeteste:${encodeURIComponent(SENHA)}@host.invalid:5432/postgres`;
  for (const secret of [SENHA, `  ${SENHA}\n`, url]) {
    const r = rodar({ secret });
    assert.equal(r.status, 0, r.saida);
    assert.ok(r.chamadas.length >= 4);
    for (const c of r.chamadas) {
      assert.equal(c.senha, SENHA);
      semVazamento(c.args.join(' '));
      assert.match(c.args[0], /^postgresql:\/\/postgres\.refdeteste@/);
    }
    semVazamento(r.saida);
  }
});

test('invariante violada: 1', () => {
  const r = rodar({ respostas: { ...BANCO_OK, relrowsecurity: [{ total: 10, com_rls: 8 }] } });
  assert.equal(r.status, 1, r.saida);
  assert.match(r.saida, /RLS incompleto: 2/);
});

test('cron declarado em migration e ausente do banco: 1, com o nome dele', () => {
  const r = rodar({ respostas: { ...BANCO_OK, pg_publication_tables: [] } });
  assert.equal(r.status, 1, r.saida);
  assert.match(r.saida, /crons declarado\(s\) em migration e INEXISTENTE\(S\) no banco: rotina-declarada/);
});

test('falha de conexão: 3, sem a senha no log, mesmo que o psql a repita', () => {
  const r = rodar({ falha: `psql: error: connection to postgresql://u:${encodeURIComponent(SENHA)}@h failed (${SENHA})` });
  assert.equal(r.status, 3, r.saida);
  assert.match(r.saida, /NÃO verificou o banco: psql falhou \(saída 2\)/);
  assert.match(r.saida, /connection to/);
  semVazamento(r.saida);
});

test('resposta vazia, ilegível ou sem linha de contagem: 3, nunca 1 nem 0', () => {
  for (const respostas of [
    { ...BANCO_OK, schema_migrations: '' },
    { ...BANCO_OK, schema_migrations: 'BEGIN' },
    { ...BANCO_OK, relrowsecurity: [] },
    { ...BANCO_OK, role_table_grants: [] },
  ]) {
    const r = rodar({ respostas });
    assert.equal(r.status, 3, r.saida);
  }
});

test('secret só com a senha e sem o ref do projeto: 3', () => {
  const r = rodar({ ref: '' });
  assert.equal(r.status, 3, r.saida);
  semVazamento(r.saida);
});
