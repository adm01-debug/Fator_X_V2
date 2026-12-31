import { test } from 'node:test';
import assert from 'node:assert/strict';
import { violacoes, pushSoDaMain, gatilhoPush } from './check-workflow-db-trigger.mjs';

const banco = 'env:\n  SUPABASE_DB_URL: ${{ secrets.SUPABASE_DB_URL }}\n';
const jobs = '\njobs:\n  x:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n';

test('workflow so manual com acesso ao banco passa', () => {
  const fonte = "name: Deploy\non:\n  workflow_dispatch:\n    inputs:\n      dry_run:\n        description: 'x'\n" + banco + jobs;
  assert.deepEqual(violacoes(fonte), []);
});

test('aceitar push de qualquer branch reprova', () => {
  const fonte = 'name: Deploy\non:\n  push:\n  workflow_dispatch:\n' + banco + jobs;
  assert.equal(violacoes(fonte).length, 1);
  assert.match(violacoes(fonte)[0], /qualquer branch/);
});

test('push so da main passa', () => {
  const fonte = 'name: Deploy\non:\n  push:\n    branches: [main]\n  workflow_dispatch:\n' + banco + jobs;
  assert.deepEqual(violacoes(fonte), []);
});

test('push da main e de outra branch reprova', () => {
  const fonte = 'name: Deploy\non:\n  push:\n    branches: [main, develop]\n  workflow_dispatch:\n' + banco + jobs;
  assert.match(violacoes(fonte)[0], /fora da main/);
});

test('push sem filtro de branch reprova', () => {
  const fonte = 'name: Deploy\non:\n  push:\n    paths:\n      - "supabase/**"\n  workflow_dispatch:\n' + banco + jobs;
  assert.match(violacoes(fonte)[0], /fora da main/);
});

test('sem workflow_dispatch reprova mesmo com push so da main', () => {
  const fonte = 'name: Deploy\non:\n  push:\n    branches: [main]\n' + banco + jobs;
  assert.match(violacoes(fonte)[0], /workflow_dispatch/);
});

test('workflow sem segredo de banco aceita push livre', () => {
  const fonte = 'name: Lint\non:\n  push:\n    branches: [qualquer]\njobs:\n  x:\n    runs-on: ubuntu-latest\n';
  assert.deepEqual(violacoes(fonte), []);
});

test('citacao em comentario nao conta como uso', () => {
  const fonte = 'name: Doc\non:\n  workflow_dispatch:\n# usar secrets.SUPABASE_DB_URL quando precisar\n' + jobs;
  assert.deepEqual(violacoes(fonte), []);
});

test('input do workflow_dispatch nao vira gatilho push', () => {
  const fonte = 'name: Deploy\non:\n  workflow_dispatch:\n    inputs:\n      push:\n        description: x\n' + banco + jobs;
  assert.equal(gatilhoPush(fonte), null);
});

test('lista em bloco com so main conta como so a main', () => {
  assert.equal(pushSoDaMain('branches:\n  - main\n'), true);
  assert.equal(pushSoDaMain('branches:\n  - main\n  - develop\n'), false);
});