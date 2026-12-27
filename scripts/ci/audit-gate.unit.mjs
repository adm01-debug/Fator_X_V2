// Testes do gate de dependências (etapa 056). Roda com: node --test scripts/ci
import test from 'node:test';
import assert from 'node:assert/strict';
import { avaliar, achatar, indexarBaseline, hoje, lerMedicao } from './audit-gate.mjs';

const baseline = {
  schemaVersion: 1,
  excecoes: [{ pacote: 'react-router', advisory: 'GHSA-aaaa-bbbb-cccc', motivo: 'sem versão limpa', revisar_em: '2099-01-01' }],
};

const altaRuntime = { pacote: 'zod', advisory: 'GHSA-mrhx-c7xc-m3w5', severidade: 'high', faixa: '<4.6.6' };
const moderadaRuntime = { pacote: 'glob', advisory: 'GHSA-3g3m-2fjr-6pw4', severidade: 'moderate', faixa: '' };

test('alta de runtime fora do baseline bloqueia', () => {
  const { bloqueios } = avaliar({ runtime: [altaRuntime], todos: [altaRuntime], baseline, data: '2026-12-03' });
  assert.equal(bloqueios.length, 1);
  assert.equal(bloqueios[0].pacote, 'zod');
});

test('moderada de runtime não bloqueia', () => {
  const { bloqueios } = avaliar({ runtime: [moderadaRuntime], todos: [moderadaRuntime], baseline, data: '2026-12-03' });
  assert.deepEqual(bloqueios, []);
});

test('exceção válida não bloqueia, mas some dos avisos', () => {
  const alta = { pacote: 'react-router', advisory: 'GHSA-aaaa-bbbb-cccc', severidade: 'high', faixa: '' };
  const { bloqueios, avisos } = avaliar({ runtime: [alta], todos: [alta], baseline, data: '2026-12-03' });
  assert.deepEqual(bloqueios, []);
  assert.equal(avisos.filter((a) => a.includes('sem efeito')).length, 0);
});

test('exceção vencida bloqueia', () => {
  const alta = { pacote: 'react-router', advisory: 'GHSA-aaaa-bbbb-cccc', severidade: 'high', faixa: '' };
  const { bloqueios } = avaliar({ runtime: [alta], todos: [alta], baseline, data: '2100-01-01' });
  assert.equal(bloqueios.length, 1);
  assert.match(bloqueios[0].motivo, /vencida/);
});

test('alta só de dev vira aviso, nunca bloqueio', () => {
  const devAlta = { pacote: 'vite', advisory: 'GHSA-587h-7wmj-h5pm', severidade: 'high', faixa: '' };
  const { bloqueios, avisos } = avaliar({ runtime: [], todos: [devAlta], baseline, data: '2026-12-03' });
  assert.deepEqual(bloqueios, []);
  assert.ok(avisos.some((a) => a.includes('dev: vite')));
});

test('baseline com exceção já corrigida avisa para remover', () => {
  const { avisos } = avaliar({ runtime: [], todos: [], baseline, data: '2026-12-03' });
  assert.ok(avisos.some((a) => a.includes('sem efeito')));
});

test('achatar lê via aninhada e ignora encadeamento por nome', () => {
  const relatorio = {
    vulnerabilities: {
      sucrase: { severity: 'moderate', via: ['glob'] },
      glob: { severity: 'moderate', via: [{ url: 'https://github.com/advisories/GHSA-3g3m-2fjr-6pw4', severity: 'moderate', range: '<9' }] },
    },
  };
  const achatado = achatar(relatorio);
  assert.equal(achatado.length, 1);
  assert.equal(achatado[0].advisory, 'GHSA-3g3m-2fjr-6pw4');
  assert.equal(indexarBaseline(baseline).size, 1);
  assert.match(hoje(new Date('2026-12-03T10:00:00Z')), /^2026-12-03$/);
});

test('registro fora do ar: o JSON de erro do npm não conta como medição', () => {
  const semRegistro = JSON.stringify({
    message: 'request to http://127.0.0.1:9/-/npm/v1/security/audits/quick failed, reason: connect ECONNREFUSED',
    error: { summary: '', detail: '' },
  });
  assert.equal(lerMedicao({ status: 1, stdout: semRegistro }), null);
  // Sem `metadata.vulnerabilities` também não há prova de medição, mesmo sem `error`.
  assert.equal(lerMedicao({ status: 0, stdout: '{}' }), null);
  assert.equal(lerMedicao({ status: 0, stdout: '{"vulnerabilities":{}}' }), null);
  assert.equal(lerMedicao({ status: 0, stdout: '' }), null);
  assert.equal(lerMedicao({ status: null, stdout: undefined }), null);
});

test('relatório real é aceito com saída 0 (limpo) e 1 (achou), e só com elas', () => {
  const stdout = JSON.stringify({ vulnerabilities: {}, metadata: { vulnerabilities: { total: 0 } } });
  assert.deepEqual(lerMedicao({ status: 0, stdout })?.vulnerabilities, {});
  assert.deepEqual(lerMedicao({ status: 1, stdout })?.vulnerabilities, {});
  assert.equal(lerMedicao({ status: 254, stdout }), null);
});
