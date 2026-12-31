// O alerta de CI vermelha na main so enxerga os jobs que estao no `needs`: job fora da lista
// falha sem abrir issue e ainda deixa o `resolve-ci-failure` fechar a que estava aberta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ci = fs.readFileSync(path.join(raiz, '.github/workflows/ci.yml'), 'utf8').replace(/\r\n/g, '\n');

const blocos = ci.slice(ci.indexOf('\njobs:\n')).split(/\n(?= {2}[\w-]+:\n)/).slice(1);
const jobs = Object.fromEntries(blocos.map((bloco) => [bloco.match(/^ {2}([\w-]+):/)[1], bloco]));
const needs = (nome) => jobs[nome].match(/\n {4}needs:\s*\[([^\]]*)\]/)[1].split(',').map((s) => s.trim()).filter(Boolean);

const verificados = Object.keys(jobs).filter((j) => !['notify-failure', 'resolve-ci-failure'].includes(j));

test('notify-failure espera todos os jobs da CI', () => {
  assert.ok(verificados.includes('rls-tests'), 'a leitura do ci.yml achou os jobs');
  assert.deepEqual(needs('notify-failure').sort(), [...verificados].sort());
});

test('resolve-ci-failure so fecha a issue depois de todos os jobs e do alerta', () => {
  assert.deepEqual(needs('resolve-ci-failure').sort(), [...verificados, 'notify-failure'].sort());
});

// Com `continue-on-error` o passo sai verde mesmo quando um `assert` de nivel `error` estoura.
test('lighthouse reprova o job quando um limite de nivel error estoura', () => {
  assert.match(jobs.lighthouse, /name: Lighthouse CI\n/);
  assert.doesNotMatch(jobs.lighthouse, /continue-on-error:\s*true/);
});
