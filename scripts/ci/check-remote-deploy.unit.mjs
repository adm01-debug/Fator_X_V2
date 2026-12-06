import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buscarFuncoesRemotas, compararComRemoto } from './check-remote-deploy.mjs';

function manifesto(nomes) {
  return {
    project_ref: 'ref',
    functions: nomes.map((nome, i) => ({ name: nome, verify_jwt: i === 0 ? false : true })),
    legacy_unmanaged_functions: [],
  };
}

test('manifesto e remoto iguais não têm problema', () => {
  const m = manifesto(['a', 'b']);
  const remoto = [
    { slug: 'a', verify_jwt: false, status: 'ACTIVE' },
    { slug: 'b', verify_jwt: true, status: 'ACTIVE' },
  ];
  assert.deepEqual(compararComRemoto(m, remoto), []);
});

test('verify_jwt divergente é nomeado com os dois lados', () => {
  const m = manifesto(['slack-dlq-retry']);
  const problemas = compararComRemoto(m, [
    { slug: 'slack-dlq-retry', verify_jwt: true, status: 'ACTIVE' },
  ]);
  assert.equal(problemas.length, 1);
  assert.match(problemas[0], /publicado é true e o manifesto pede false/);
});

test('função do manifesto ausente no projeto reprova', () => {
  const problemas = compararComRemoto(manifesto(['a', 'b']), [
    { slug: 'a', verify_jwt: false, status: 'ACTIVE' },
  ]);
  assert.ok(problemas.some((p) => /b: está no manifesto e não existe/.test(p)));
});

test('função no projeto fora do manifesto reprova', () => {
  const m = manifesto(['a']);
  const problemas = compararComRemoto(m, [
    { slug: 'a', verify_jwt: false, status: 'ACTIVE' },
    { slug: 'fantasma', verify_jwt: false, status: 'ACTIVE' },
  ]);
  assert.ok(problemas.some((p) => /fantasma: existe no projeto/.test(p)));
});

test('allowlists liberam funções legadas e órfãs', () => {
  const m = manifesto(['a']);
  m.legacy_unmanaged_functions = ['velha'];
  m.orphan_allowlist = ['orfa'];
  const problemas = compararComRemoto(m, [
    { slug: 'a', verify_jwt: false, status: 'ACTIVE' },
    { slug: 'velha', verify_jwt: false, status: 'ACTIVE' },
    { slug: 'orfa', verify_jwt: false, status: 'ACTIVE' },
  ]);
  assert.deepEqual(problemas, []);
});

test('função não ACTIVE reprova', () => {
  const problemas = compararComRemoto(manifesto(['a']), [
    { slug: 'a', verify_jwt: false, status: 'PAUSED' },
  ]);
  assert.ok(problemas.some((p) => /status remoto é PAUSED/.test(p)));
});

test('Management API com erro não vira "ok"', async () => {
  const fetchFalso = async () => ({ ok: false, status: 403 });
  await assert.rejects(() => buscarFuncoesRemotas(fetchFalso, 'x', 'ref'), /403/);
});

test('Management API: token vai no header Authorization', async () => {
  let visto;
  const fetchFalso = async (url, init) => {
    visto = { url, init };
    return { ok: true, json: async () => [{ slug: 'a' }] };
  };
  const linhas = await buscarFuncoesRemotas(fetchFalso, 'sbp_teste', 'proj');
  assert.equal(visto.url, 'https://api.supabase.com/v1/projects/proj/functions');
  assert.equal(visto.init.headers.Authorization, 'Bearer sbp_teste');
  assert.equal(linhas[0].slug, 'a');
});
