#!/usr/bin/env node

/**
 * Gate de dependencias: separa vulnerabilidade de runtime de vulnerabilidade de
 * dev e torna cada excecao visivel e datada.
 *
 * Por que existe: o check `Security Audit` era `npm audit --audit-level=critical
 * --omit=dev` (.github/workflows/ci.yml:30). O limiar global foi escolhido para
 * acomodar UMA excecao conhecida (react-router, sem release limpo) e, com isso,
 * passou a liberar tudo que nao fosse critico — inclusive `high` de runtime.
 *
 * Comportamento:
 *  - falha com qualquer `high`/`critical` de RUNTIME que nao esteja no baseline;
 *  - apenas relata as que existem so em dev (nao vao para o navegador);
 *  - falha quando uma entrada do baseline tem `revisar_em` no passado — e isso
 *    que impede a excecao de virar permanente.
 *
 * Nao e ligado em workflow nenhum nesta etapa (ver etapa 058 do plano).
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

import { resolverExecutavel } from '../lib/seguranca-processo.mjs';

const SCHEMA_VERSION = 1;
const BASELINE_PADRAO = 'scripts/ci/audit-baseline.json';
const SEVERIDADES_BLOQUEANTES = new Set(['high', 'critical']);
const CAMPOS_OBRIGATORIOS = ['advisory', 'pacote', 'motivo', 'revisar_em'];

/**
 * Verdadeiro quando o relatorio nao e uma auditoria utilizavel.
 * `npm audit --json` imprime `{"error":{...}}` no stdout quando nao conseguiu
 * auditar (lockfile ausente, registry fora do ar, 429). Sem esta checagem o gate
 * saia 0 dizendo "OK" — exatamente o fail-open que ele existe para impedir.
 */
export function relatorioInvalido(relatorio) {
  if (!relatorio || typeof relatorio !== 'object') return 'relatorio nao e objeto';
  if (relatorio.error) {
    const e = relatorio.error;
    return `npm audit falhou: ${e.code ?? ''} ${e.summary ?? e.detail ?? ''}`.trim();
  }
  if (!relatorio.vulnerabilities || typeof relatorio.vulnerabilities !== 'object') {
    return 'relatorio sem a chave `vulnerabilities`';
  }
  if (!relatorio.metadata?.vulnerabilities) return 'relatorio sem `metadata.vulnerabilities`';
  return null;
}

/**
 * Extrai {pacote, severidade, faixa, advisories} do JSON do `npm audit`.
 * `via` traz objetos (advisory direto) OU strings com nome de pacote, quando a
 * vulnerabilidade e transitiva. Nos dois casos e preciso ter uma chave estavel
 * para o baseline, senao a transitiva bloqueia sem ter como ser registrada.
 */
export function extrairVulnerabilidades(relatorio) {
  const vulnerabilidades = relatorio?.vulnerabilities ?? {};
  return Object.entries(vulnerabilidades)
    .map(([pacote, dados]) => {
      const via = Array.isArray(dados?.via) ? dados.via : [];
      return {
        pacote,
        severidade: String(dados?.severity ?? 'info'),
        faixa: String(dados?.range ?? ''),
        advisories: via
          .filter((v) => v && typeof v === 'object' && v.url)
          .map((v) => String(v.url))
          .sort((a, b) => a.localeCompare(b)),
        // Nome dos pacotes por onde a vulnerabilidade chega (via transitiva).
        viaPacotes: via
          .filter((v) => typeof v === 'string')
          .map((v) => String(v))
          .sort((a, b) => a.localeCompare(b)),
      };
    })
    .filter((v) => SEVERIDADES_BLOQUEANTES.has(v.severidade))
    .sort((a, b) => a.pacote.localeCompare(b.pacote));
}

/** O identificador do advisory (GHSA-...) dentro da URL. */
export function idDoAdvisory(url) {
  const match = /GHSA-[0-9a-z-]+/iu.exec(String(url ?? ''));
  return match ? match[0] : String(url ?? '');
}

/** Erros estruturais e excecoes vencidas do baseline. */
export function validarBaseline(baseline, hoje) {
  const erros = [];
  const entradas = Array.isArray(baseline?.excecoes) ? baseline.excecoes : [];
  if (!Array.isArray(baseline?.excecoes)) {
    erros.push('baseline sem a lista `excecoes`');
    return { erros, entradas: [] };
  }
  for (const [indice, entrada] of entradas.entries()) {
    for (const campo of CAMPOS_OBRIGATORIOS) {
      if (!entrada?.[campo]) erros.push(`excecoes[${indice}]: campo \`${campo}\` ausente`);
    }
    const revisarEm = String(entrada?.revisar_em ?? '');
    if (revisarEm && !/^\d{4}-\d{2}-\d{2}$/u.test(revisarEm)) {
      erros.push(`excecoes[${indice}]: \`revisar_em\` precisa ser AAAA-MM-DD`);
    } else if (revisarEm && revisarEm < hoje) {
      erros.push(
        `excecoes[${indice}]: excecao de \`${entrada.pacote}\` venceu em ${revisarEm} — revise ou remova`,
      );
    }
  }
  return { erros, entradas };
}

/**
 * Compara a medicao com o baseline.
 * `runtime` e `completo` sao os JSONs de `npm audit --omit=dev` e `npm audit`.
 */
export function avaliar({ runtime, completo, baseline, hoje }) {
  const { erros: errosBaseline, entradas } = validarBaseline(baseline, hoje);
  const aceitos = new Set(entradas.map((e) => idDoAdvisory(e.advisory)));

  // Excecao tambem pode ser registrada pelo nome do pacote, para a transitiva
  // que nao traz URL de advisory nenhuma.
  const pacotesAceitos = new Set(entradas.map((e) => String(e.pacote)));

  const deRuntime = extrairVulnerabilidades(runtime);
  const bloqueios = [];
  const aceitas = [];
  for (const vuln of deRuntime) {
    const porAdvisory =
      vuln.advisories.length > 0 && vuln.advisories.every((url) => aceitos.has(idDoAdvisory(url)));
    // Sem advisory identificavel (via transitiva), vale a excecao pelo pacote.
    const porPacote = vuln.advisories.length === 0 && pacotesAceitos.has(vuln.pacote);
    (porAdvisory || porPacote ? aceitas : bloqueios).push(vuln);
  }

  const pacotesRuntime = new Set(deRuntime.map((v) => v.pacote));
  const somenteDev = extrairVulnerabilidades(completo).filter((v) => !pacotesRuntime.has(v.pacote));

  return { bloqueios, aceitas, somenteDev, errosBaseline };
}

function rodarAudit(raiz, argumentos) {
  const resultado = spawnSync(resolverExecutavel('npm'), ['audit', '--json', ...argumentos], {
    cwd: raiz,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  // `npm audit` sai !=0 quando encontra algo; o relatorio vem no stdout de todo jeito.
  const saida = resultado.stdout ?? '';
  if (!saida.trim()) {
    throw new Error(`npm audit nao produziu relatorio: ${resultado.stderr ?? 'sem stderr'}`);
  }
  return JSON.parse(saida);
}

function hojeIso() {
  return new Date().toISOString().slice(0, 10);
}

export function main(raiz = process.cwd(), argv = process.argv.slice(2)) {
  const caminhoBaseline = path.join(raiz, BASELINE_PADRAO);
  const baseline = existsSync(caminhoBaseline)
    ? JSON.parse(readFileSync(caminhoBaseline, 'utf8'))
    : { schema_version: SCHEMA_VERSION, excecoes: [] };

  const runtime = rodarAudit(raiz, ['--omit=dev']);
  const completo = rodarAudit(raiz, []);
  for (const [rotulo, relatorio] of [
    ['runtime', runtime],
    ['completo', completo],
  ]) {
    const motivo = relatorioInvalido(relatorio);
    if (motivo) {
      console.error(`FALHA: auditoria de ${rotulo} inutilizavel — ${motivo}`);
      console.error('O gate NAO passa quando nao consegue medir. Corrija o ambiente e rode de novo.');
      return 1;
    }
  }
  const { bloqueios, aceitas, somenteDev, errosBaseline } = avaliar({
    runtime,
    completo,
    baseline,
    hoje: hojeIso(),
  });

  for (const vuln of somenteDev) {
    console.log(`DEV (nao bloqueia): ${vuln.severidade} ${vuln.pacote} ${vuln.faixa}`);
  }
  for (const vuln of aceitas) {
    console.log(`ACEITA no baseline: ${vuln.severidade} ${vuln.pacote} ${vuln.faixa}`);
  }

  if (argv.includes('--relatorio')) {
    console.log(JSON.stringify({ bloqueios, aceitas, somenteDev, errosBaseline }, null, 2));
  }

  let codigo = 0;
  if (errosBaseline.length > 0) {
    console.error(`FALHA: ${BASELINE_PADRAO} invalido ou com excecao vencida:`);
    for (const erro of errosBaseline) console.error(`  ${erro}`);
    codigo = 1;
  }
  if (bloqueios.length > 0) {
    console.error(`FALHA: ${bloqueios.length} vulnerabilidade(s) high/critical de RUNTIME sem excecao:`);
    for (const vuln of bloqueios) {
      console.error(`  ${vuln.severidade} ${vuln.pacote} ${vuln.faixa} ${vuln.advisories.join(' ')}`);
    }
    console.error(`Corrija a dependencia, ou registre a excecao em ${BASELINE_PADRAO} com motivo e revisar_em.`);
    console.error('Para vulnerabilidade transitiva (sem URL de advisory), registre pelo nome do pacote.');
    codigo = 1;
  }
  if (codigo === 0) {
    console.log('OK: nenhuma vulnerabilidade high/critical de runtime fora do baseline.');
  }
  return codigo;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  process.exit(main());
}
