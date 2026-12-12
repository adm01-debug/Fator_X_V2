import test from 'node:test';
import assert from 'node:assert/strict';

import {
  calcularResolvidos,
  emLotes,
  filtrarNovos,
  mapearAlerta,
  validarAmbiente,
} from './sync-dependabot-findings.mjs';

const alerta = {
  number: 42,
  html_url: 'https://github.com/o/r/security/dependabot/42',
  dependency: { package: { name: 'glob', ecosystem: 'npm' } },
  security_advisory: {
    cve_id: 'CVE-2026-0001',
    ghsa_id: 'GHSA-aaaa-bbbb-cccc',
    severity: 'medium',
    summary: 'Falha de exemplo',
    cwes: [{ cwe_id: 'CWE-20', name: 'Improper Input Validation' }],
    cvss_severities: { cvss_v3: { score: 0 } },
  },
  security_vulnerability: {
    vulnerable_version_range: '<= 14.0.5',
    first_patched_version: { identifier: '14.0.6' },
  },
};

test('mapearAlerta traduz o alerta do Dependabot nas colunas da tabela', () => {
  const linha = mapearAlerta(alerta);
  assert.equal(linha.cve_id, 'CVE-2026-0001');
  assert.equal(linha.package_name, 'glob');
  assert.equal(linha.severity, 'medium');
  assert.equal(linha.fixed_version, '14.0.6');
  assert.equal(linha.cvss_score, 0);
  assert.equal(linha.metadata.alert_number, 42);
  assert.equal(linha.metadata.source, 'dependabot');
});

test('sem CVE cai para o GHSA e depois para o numero do alerta', () => {
  const semCve = structuredClone(alerta);
  delete semCve.security_advisory.cve_id;
  assert.equal(mapearAlerta(semCve).cve_id, 'GHSA-aaaa-bbbb-cccc');
  delete semCve.security_advisory.ghsa_id;
  assert.equal(mapearAlerta(semCve).cve_id, 'dependabot-42');
});

test('alerta sem severidade conhecida nao vira linha invalida silenciosa', () => {
  const semSeveridade = structuredClone(alerta);
  delete semSeveridade.security_advisory.severity;
  assert.equal(mapearAlerta(semSeveridade).severity, null);
});

test('severidade do GitHub e traduzida para o vocabulario da tabela', () => {
  const moderada = structuredClone(alerta);
  moderada.security_advisory.severity = 'moderate';
  assert.equal(mapearAlerta(moderada).severity, 'medium');
  const alta = structuredClone(alerta);
  alta.security_advisory.severity = 'high';
  assert.equal(mapearAlerta(alta).severity, 'high');
  const critica = structuredClone(alerta);
  critica.security_advisory.severity = 'critical';
  assert.equal(mapearAlerta(critica).severity, 'critical');
  const desconhecida = structuredClone(alerta);
  desconhecida.security_advisory.severity = 'unknown';
  assert.equal(mapearAlerta(desconhecida).severity, null);
});

test('filtrarNovos remove CVE ja registrada e duplicata do proprio payload', () => {
  const linhas = [mapearAlerta(alerta), mapearAlerta({ ...alerta, number: 43 })];
  assert.equal(filtrarNovos(linhas, new Set()).length, 1);
  assert.equal(filtrarNovos(linhas, new Set(['CVE-2026-0001'])).length, 0);
});

test('validarAmbiente aponta exatamente o que falta', () => {
  assert.deepEqual(validarAmbiente({}), [
    'GITHUB_REPOSITORY',
    'SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
  ]);
  assert.deepEqual(validarAmbiente({ GITHUB_REPOSITORY: 'o/r', DRY_RUN: '1' }), []);
  assert.deepEqual(validarAmbiente({ GITHUB_REPOSITORY: 'o/r', SUPABASE_URL: 'https://x' }), [
    'SUPABASE_SERVICE_ROLE_KEY',
  ]);
});

test('calcularResolvidos fecha o que o GitHub nao lista mais como aberto', () => {
  const existentes = [
    { id: 'a', metadata: { source: 'dependabot', alert_number: 1 } },
    { id: 'b', metadata: { source: 'dependabot', alert_number: 2 } },
    { id: 'c', metadata: { source: 'dependabot', alert_number: 3 } },
  ];
  // 1 e 3 continuam abertos no GitHub; 2 foi fechado.
  assert.deepEqual(calcularResolvidos(existentes, [1, 3]), ['b']);
  assert.deepEqual(calcularResolvidos(existentes, [1, 2, 3]), []);
});

test('calcularResolvidos nao mexe em achado de outra fonte nem sem numero de alerta', () => {
  const existentes = [
    { id: 'a', metadata: { source: 'snyk', alert_number: 9 } },
    { id: 'b', metadata: { source: 'dependabot' } },
    { id: 'c', metadata: null },
    { id: 'd', metadata: { alert_number: 9 } },
  ];
  assert.deepEqual(calcularResolvidos(existentes, []), ['d']);
});

test('emLotes divide em blocos do tamanho pedido', () => {
  const ids = Array.from({ length: 5 }, (_, i) => `id-${i}`);
  assert.deepEqual(emLotes(ids, 2), [['id-0', 'id-1'], ['id-2', 'id-3'], ['id-4']]);
  assert.deepEqual(emLotes([], 10), []);
});
