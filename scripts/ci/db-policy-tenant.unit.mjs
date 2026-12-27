#!/usr/bin/env node
// Testes do guard de policies (etapa 071). As linhas usam o mesmo formato da
// consulta COLETA_SQL; nenhum teste fala com o banco.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { avaliar, excecoesOrfas } from './db-policy-tenant.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(AQUI, 'db-policy-tenant.mjs');

const policy = (tbl, polname, polcmd, expr, soService = false) => ({
  tbl,
  polname,
  polcmd,
  expr,
  so_service_role: soService,
});
const VAZIO = { legado: [], public: {}, deny: [] };

test('lê a partir de workspace_id, user_id ou auth.uid() conta como separada', () => {
  const r = avaliar(
    [
      policy('agents', 'ws', 'r', '(workspace_id = ANY (get_user_workspace_ids()))'),
      policy('profiles', 'own', 'r', '(user_id = auth.uid())'),
      policy('companies', 'own2', 'r', '(auth.uid() = owner_id)'),
    ],
    VAZIO,
  );
  assert.equal(r.classes.separada.length, 3);
  assert.deepEqual(r.falhas, []);
});

test('PROVA NEGATIVA: policy nova de leitura com (true) reprova', () => {
  const r = avaliar([policy('invoices', 'invoices_public_read', 'r', 'true')], VAZIO);
  assert.deepEqual(r.classes.violacao, ['invoices.invoices_public_read']);
  assert.match(r.falhas[0], /sem separa\u00e7\u00e3o de inquilino/);
});

test('PROVA NEGATIVA: policy de SELECT para todos com auth.uid() IS NOT NULL reprova', () => {
  // é exatamente a forma do achado INT-01: "estou logado" em vez de "esta linha é minha".
  const r = avaliar([policy('clients', 'clients_select', 'r', '(auth.uid() IS NOT NULL)')], VAZIO);
  assert.equal(r.classes.violacao.length, 1);
});

test('PROVA NEGATIVA: "estou logado" junto de outro predicado continua sem separar inquilino', () => {
  // pg_get_expr devolve tudo numa linha: o `=` do outro predicado aprovava estas formas.
  const semDono = [
    '((is_published = true) AND (auth.uid() IS NOT NULL))',
    "((status = 'ativo'::text) AND (auth.uid() IS NOT NULL))",
    '(public_domain AND (auth.uid() IS NOT NULL))',
    '(created_by IS NOT NULL)',
    '((workspace_id IS NOT NULL) AND (is_published = true))',
    'is_workspace_admin(auth.uid())',
    'is_workspace_admin(( SELECT auth.uid() AS uid))',
  ];
  const r = avaliar(semDono.map((expr, i) => policy('t', `p${i}`, 'r', expr)), VAZIO);
  assert.deepEqual(r.classes.separada, []);
  assert.equal(r.classes.violacao.length, semDono.length);
});

test('formas reais do pg_get_expr que separam inquilino continuam separadas', () => {
  const comDono = [
    'is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id)',
    'is_workspace_admin(auth.uid(), workspace_id)',
    '((workspace_id IS NOT NULL) AND is_workspace_admin(( SELECT auth.uid() AS uid), workspace_id))',
    '(( SELECT auth.uid() AS uid) = user_id)',
    '(id = auth.uid())',
    '((user_id)::text = (auth.uid())::text)',
    '(workspace_id IN ( SELECT get_user_workspace_ids(( SELECT auth.uid() AS uid)) AS get_user_workspace_ids))',
    '(EXISTS ( SELECT 1 FROM agents a WHERE ((a.id = t.agent_id) AND (a.user_id = auth.uid()))))',
  ];
  const r = avaliar(comDono.map((expr, i) => policy('t', `p${i}`, 'r', expr)), VAZIO);
  assert.deepEqual(r.classes.violacao, []);
  assert.equal(r.classes.separada.length, comDono.length);
});

test('WITH CHECK (true) de INSERT nao reprova: a leitura e contida pelo SELECT', () => {
  const r = avaliar([policy('kb_articles', 'kb_articles_member_insert', 'a', '(true)')], VAZIO);
  assert.deepEqual(r.classes.violacao, []);
});

test('policy que nega tudo, ou que so alcanca service_role, nao expoe nada', () => {
  const r = avaliar(
    [
      policy('rate_limit_entries', 'no_direct_access', '*', 'false'),
      policy('security_events', 'service write', '*', 'true', true),
    ],
    VAZIO,
  );
  assert.deepEqual(r.classes.violacao, []);
  assert.equal(r.classes.nega.length, 2);
});

test('excecao publica precisa de motivo escrito', () => {
  const rows = [policy('forum_threads', 'public_read', 'r', '(is_published = true)')];
  const semMotivo = avaliar(rows, { ...VAZIO, public: { 'forum_threads.public_read': '' } });
  assert.ok(semMotivo.falhas.some((f) => /sem motivo/.test(f)));
  const comMotivo = avaliar(rows, {
    ...VAZIO,
    public: { 'forum_threads.public_read': 'help center publicado' },
  });
  assert.deepEqual(comMotivo.falhas, []);
  assert.deepEqual(comMotivo.classes.publica, ['forum_threads.public_read']);
});

test('policy herdada no baseline entra como inventario, nao como violacao', () => {
  const rows = [policy('legacy', 'old_read', 'r', 'true')];
  const r = avaliar(rows, { ...VAZIO, legado: ['legacy.old_read'] });
  assert.deepEqual(r.classes.legado, ['legacy.old_read']);
  assert.deepEqual(r.falhas, []);
  assert.match(r.resumo, /1 permissivas de leitura herdadas/);
});

test('excecao de deny no baseline nao reprova como violacao', () => {
  const r = avaliar([policy('sessoes', 'nega_anon', 'r', 'true')], {
    ...VAZIO,
    deny: ['sessoes.nega_anon'],
  });
  assert.deepEqual(r.classes.nega, ['sessoes.nega_anon']);
  assert.deepEqual(r.classes.violacao, []);
  assert.deepEqual(r.falhas, []);
});

test('excecao que sumiu do banco reprova, para o baseline nao virar deposito', () => {  const orfas = excecoesOrfas([], { ...VAZIO, deny: ['tabela.sumiu'] });
  assert.deepEqual(orfas, ['tabela.sumiu']);
  const r = avaliar([], { ...VAZIO, deny: ['tabela.sumiu'] });
  assert.match(r.falhas[0], /n\u00e3o existem mais no banco/);
});

test('CLI: sai 1 na violacao e 0 quando conforme', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'policy-tenant-'));
  try {
    const baseline = path.join(dir, 'baseline.json');
    writeFileSync(baseline, JSON.stringify(VAZIO), 'utf8');
    const rowsOk = path.join(dir, 'ok.json');
    writeFileSync(rowsOk, JSON.stringify([policy('a', 'p', 'r', '(user_id = auth.uid())')]), 'utf8');
    const rowsRuim = path.join(dir, 'ruim.json');
    writeFileSync(rowsRuim, JSON.stringify([policy('a', 'p2', 'r', 'true')]), 'utf8');

    const ok = spawnSync(process.execPath, [SCRIPT, '--rows', rowsOk, '--baseline', baseline], {
      encoding: 'utf8',
    });
    assert.equal(ok.status, 0, ok.stderr);

    const ruim = spawnSync(process.execPath, [SCRIPT, '--rows', rowsRuim, '--baseline', baseline], {
      encoding: 'utf8',
    });
    assert.equal(ruim.status, 1);
    assert.match(ruim.stderr, /a\.p2/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
