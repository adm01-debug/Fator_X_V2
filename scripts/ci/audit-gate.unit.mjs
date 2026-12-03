import assert from 'node:assert/strict';
import test from 'node:test';

import {
  avaliar,
  extrairVulnerabilidades,
  idDoAdvisory,
  relatorioInvalido,
  validarBaseline,
} from './audit-gate.mjs';

const GHSA_ZOD = 'https://github.com/advisories/GHSA-mrhx-c7xc-m3w5';

function relatorio(pacotes) {
  const vulnerabilities = Object.fromEntries(
    Object.entries(pacotes).map(([nome, [severity, range, url]]) => [
      nome,
      // `url` string -> advisory direto; array -> `via` cru (string = transitiva).
      { severity, range, via: Array.isArray(url) ? url : url ? [{ url }] : [] },
    ]),
  );
  return { vulnerabilities, metadata: { vulnerabilities: { high: 0, critical: 0 } } };
}

test('extrairVulnerabilidades mantem so high e critical', () => {
  const achados = extrairVulnerabilidades(
    relatorio({
      zod: ['high', '<4.6.6', GHSA_ZOD],
      esbuild: ['moderate', '<=0.24.2'],
      tinypool: ['critical', '<1.0.2'],
    }),
  );
  assert.deepEqual(
    achados.map((v) => v.pacote),
    ['tinypool', 'zod'],
  );
});

test('idDoAdvisory extrai o GHSA da URL', () => {
  assert.equal(idDoAdvisory(GHSA_ZOD), 'GHSA-mrhx-c7xc-m3w5');
  assert.equal(idDoAdvisory('sem-ghsa'), 'sem-ghsa');
});

test('high de runtime fora do baseline bloqueia', () => {
  const r = avaliar({
    runtime: relatorio({ zod: ['high', '<4.6.6', GHSA_ZOD] }),
    completo: relatorio({ zod: ['high', '<4.6.6', GHSA_ZOD] }),
    baseline: { excecoes: [] },
    hoje: '2026-12-02',
  });
  assert.equal(r.bloqueios.length, 1);
  assert.equal(r.bloqueios[0].pacote, 'zod');
  assert.deepEqual(r.somenteDev, []);
});

test('excecao viva no baseline nao bloqueia', () => {
  const r = avaliar({
    runtime: relatorio({ zod: ['high', '<4.6.6', GHSA_ZOD] }),
    completo: relatorio({ zod: ['high', '<4.6.6', GHSA_ZOD] }),
    baseline: {
      excecoes: [
        { advisory: GHSA_ZOD, pacote: 'zod', motivo: 'sem release limpo', revisar_em: '2027-01-01' },
      ],
    },
    hoje: '2026-12-02',
  });
  assert.deepEqual(r.bloqueios, []);
  assert.equal(r.aceitas.length, 1);
  assert.deepEqual(r.errosBaseline, []);
});

test('excecao vencida faz o gate falhar — e o ponto da etapa', () => {
  const { erros } = validarBaseline(
    {
      excecoes: [
        { advisory: GHSA_ZOD, pacote: 'zod', motivo: 'sem release limpo', revisar_em: '2026-11-01' },
      ],
    },
    '2026-12-02',
  );
  assert.equal(erros.length, 1);
  assert.match(erros[0], /venceu em 2026-11-01/u);
});

test('campo obrigatorio ausente e erro de baseline', () => {
  const { erros } = validarBaseline(
    { excecoes: [{ advisory: GHSA_ZOD, pacote: 'zod' }] },
    '2026-12-02',
  );
  assert.deepEqual(erros.sort(), [
    'excecoes[0]: campo `motivo` ausente',
    'excecoes[0]: campo `revisar_em` ausente',
  ]);
});

test('revisar_em com formato invalido e erro', () => {
  const { erros } = validarBaseline(
    {
      excecoes: [
        { advisory: GHSA_ZOD, pacote: 'zod', motivo: 'x', revisar_em: '01/12/2026' },
      ],
    },
    '2026-12-02',
  );
  assert.equal(erros.length, 1);
  assert.match(erros[0], /AAAA-MM-DD/u);
});

test('vulnerabilidade que existe so no audit completo e tratada como dev', () => {
  const r = avaliar({
    runtime: relatorio({}),
    completo: relatorio({ vite: ['high', '<=6.4.3'] }),
    baseline: { excecoes: [] },
    hoje: '2026-12-02',
  });
  assert.deepEqual(r.bloqueios, []);
  assert.equal(r.somenteDev.length, 1);
  assert.equal(r.somenteDev[0].pacote, 'vite');
});

test('baseline sem a lista excecoes e erro estrutural', () => {
  const { erros, entradas } = validarBaseline({}, '2026-12-02');
  assert.deepEqual(entradas, []);
  assert.deepEqual(erros, ['baseline sem a lista `excecoes`']);
});

test('relatorio com {error} e invalido — o gate nao pode passar sem medir', () => {
  assert.match(
    relatorioInvalido({ error: { code: 'ENETUNREACH', summary: 'registry fora' } }),
    /ENETUNREACH/u,
  );
});

test('relatorio sem `vulnerabilities` e invalido', () => {
  assert.match(relatorioInvalido({ metadata: {} }), /vulnerabilities/u);
});

test('relatorio bom e valido', () => {
  assert.equal(relatorioInvalido(relatorio({})), null);
});

test('vulnerabilidade transitiva (via com string) nao traz advisory', () => {
  const [v] = extrairVulnerabilidades(relatorio({ sucrase: ['high', '<3.35.0', ['postcss']] }));
  assert.deepEqual(v.advisories, []);
  assert.deepEqual(v.viaPacotes, ['postcss']);
});

test('transitiva pode ser aceita pelo nome do pacote no baseline', () => {
  const r = avaliar({
    runtime: relatorio({ sucrase: ['high', '<3.35.0', ['postcss']] }),
    completo: relatorio({ sucrase: ['high', '<3.35.0', ['postcss']] }),
    baseline: {
      excecoes: [
        {
          advisory: 'sem-url-transitiva',
          pacote: 'sucrase',
          motivo: 'sem release limpo na cadeia',
          revisar_em: '2027-01-01',
        },
      ],
    },
    hoje: '2026-12-02',
  });
  assert.deepEqual(r.bloqueios, []);
  assert.equal(r.aceitas.length, 1);
});

test('transitiva sem excecao continua bloqueando', () => {
  const r = avaliar({
    runtime: relatorio({ sucrase: ['high', '<3.35.0', ['postcss']] }),
    completo: relatorio({ sucrase: ['high', '<3.35.0', ['postcss']] }),
    baseline: { excecoes: [] },
    hoje: '2026-12-02',
  });
  assert.equal(r.bloqueios.length, 1);
});
