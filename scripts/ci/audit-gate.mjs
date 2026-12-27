#!/usr/bin/env node
// Etapa 056 do docs/qa/04-PLANO.md (achado CI-01).
//
// O check `Security Audit` do ci.yml era `npm audit --audit-level=critical --omit=dev`:
// um limiar global, crítico o bastante para acomodar as exceções do react-router.
// O efeito colateral medido em 03/12/2026 é que uma vulnerabilidade ALTA e de
// RUNTIME (zod < 4.6.6, GHSA-mrhx-c7xc-m3w5) passava com exit 0.
//
// Este gate separa as duas coisas:
//   - runtime (--omit=dev): qualquer `high`/`critical` fora do baseline FALHA;
//   - dev: só reporta, porque não vai para o navegador do usuário.
// Cada exceção do baseline tem `revisar_em`; exceção vencida também falha, para
// que "aceito hoje" não vire "aceito para sempre" — o defeito do limiar antigo.
//
// Uso: node scripts/ci/audit-gate.mjs
// Saída 1 = vulnerabilidade nova de runtime OU exceção vencida. Nunca sai 0 sem medir.

import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASELINE_PADRAO = join(RAIZ, 'scripts', 'ci', 'audit-baseline.json');
const SEVERIDADES_BLOQUEANTES = new Set(['high', 'critical']);

/** Data de hoje em AAAA-MM-DD, comparável com string. */
export function hoje(agora = new Date()) {
  return agora.toISOString().slice(0, 10);
}

/**
 * Achata o JSON do `npm audit` em uma entrada por (pacote, advisory).
 * O npm aninha o advisory em `vulnerabilities[nome].via[]`, e quando `via` traz o
 * nome de outro pacote é só encadeamento — ignorado, o pacote de baixo já aparece.
 */
export function achatar(relatorio) {
  const out = [];
  for (const [pacote, v] of Object.entries(relatorio?.vulnerabilities ?? {})) {
    for (const via of v.via ?? []) {
      if (typeof via === 'string' || !via?.url) continue;
      out.push({
        pacote,
        advisory: String(via.url).split('/').pop(),
        severidade: via.severity ?? v.severity,
        faixa: via.range ?? '',
        titulo: via.title ?? '',
      });
    }
  }
  return out;
}

/** Exceções do baseline indexadas por pacote+advisory. */
export function indexarBaseline(baseline) {
  const mapa = new Map();
  for (const e of baseline?.excecoes ?? []) {
    mapa.set(`${e.pacote}|${e.advisory}`, e);
  }
  return mapa;
}

/**
 * Decide quais achados bloqueiam. Pura: recebe os achados já medidos e o baseline.
 * `data` é injetável para o teste não depender do relógio.
 */
export function avaliar({ runtime, todos, baseline, data = hoje() }) {
  const excecoes = indexarBaseline(baseline);
  const bloqueios = [];
  const avisos = [];
  const usados = new Set();

  for (const a of runtime) {
    if (!SEVERIDADES_BLOQUEANTES.has(a.severidade)) continue;
    const chave = `${a.pacote}|${a.advisory}`;
    const excecao = excecoes.get(chave);
    if (!excecao) {
      bloqueios.push({ ...a, motivo: 'vulnerabilidade de runtime fora do baseline' });
      continue;
    }
    usados.add(chave);
    if (!excecao.revisar_em || String(excecao.revisar_em) < data) {
      bloqueios.push({
        ...a,
        motivo: `exceção vencida em ${excecao.revisar_em || '(sem data)'} — revisar e renovar ou corrigir`,
      });
    }
  }

  // Baseline que cita algo já corrigido também exige atenção: a exceção morta
  // esconde uma linha que alguém precisa apagar para o gate voltar a ser verdadeiro.
  for (const [chave, e] of excecoes) {
    if (!usados.has(chave)) avisos.push(`exceção sem efeito (já corrigida?): ${chave} — remover do baseline`);
  }

  const runtimeOk = new Set(runtime.map((a) => a.pacote));
  for (const a of todos) {
    if (runtimeOk.has(a.pacote)) continue;
    if (SEVERIDADES_BLOQUEANTES.has(a.severidade)) {
      avisos.push(`dev: ${a.pacote} ${a.advisory} (${a.severidade}) — não bloqueia, não vai para o navegador`);
    }
  }

  return { bloqueios, avisos };
}

/**
 * Lê a saída do `npm audit --json`. Devolve null quando ela não prova medição.
 *
 * Sem alcançar o registro, o npm imprime JSON VÁLIDO (`{"message":"request to ...
 * failed","error":{...}}`) sem `vulnerabilities`. Aceitar esse objeto virava lista vazia e
 * "nenhuma vulnerabilidade" com exit 0. Os códigos legítimos são 0 (limpo) e 1 (achou).
 */
export function lerMedicao({ status, stdout }) {
  if (status !== 0 && status !== 1) return null;
  const texto = stdout?.trim();
  if (!texto) return null;
  let relatorio;
  try {
    relatorio = JSON.parse(texto);
  } catch {
    return null;
  }
  if (!relatorio || typeof relatorio !== 'object' || relatorio.error) return null;
  if (!relatorio.vulnerabilities || !relatorio.metadata?.vulnerabilities) return null;
  return relatorio;
}

/** Roda `npm audit --json` com os argumentos dados. Devolve null se não conseguiu medir. */
export function medir(args, raiz = RAIZ) {
  const r = spawnSync('npm', ['audit', '--json', ...args], {
    cwd: raiz,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    shell: process.platform === 'win32',
  });
  return lerMedicao(r);
}

const executadoDireto =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1].replace(/\\/g, '/');

if (executadoDireto) {
  const arquivoBaseline = process.env.AUDIT_BASELINE || BASELINE_PADRAO;
  if (!existsSync(arquivoBaseline)) {
    console.error(`ERRO: baseline não encontrado em ${arquivoBaseline}. Sem baseline não há decisão — falhando.`);
    process.exit(1);
  }
  const baseline = JSON.parse(readFileSync(arquivoBaseline, 'utf8'));

  const runtimeBruto = medir(['--omit=dev']);
  const todosBruto = medir([]);
  if (!runtimeBruto || !todosBruto) {
    console.error('ERRO: não foi possível medir (npm audit sem resposta JSON — rede, registro ou npm ausente).');
    console.error('O gate não pode sair 0 sem medir.');
    process.exit(1);
  }

  const { bloqueios, avisos } = avaliar({
    runtime: achatar(runtimeBruto),
    todos: achatar(todosBruto),
    baseline,
  });

  for (const a of avisos) console.log(`aviso: ${a}`);

  if (bloqueios.length > 0) {
    console.error('\nVIOLACAO: vulnerabilidade de runtime bloqueante\n');
    for (const b of bloqueios) {
      console.error(` - ${b.pacote} ${b.advisory} (${b.severidade}) faixa ${b.faixa || '?'} — ${b.motivo}`);
    }
    console.error(
      `\n${bloqueios.length} bloqueio(s). Corrija a dependência ou registre a exceção em scripts/ci/audit-baseline.json com motivo e revisar_em.`,
    );
    process.exit(1);
  }

  const rt = runtimeBruto.metadata?.vulnerabilities ?? {};
  console.log(
    `OK: nenhuma vulnerabilidade high/critical de runtime fora do baseline (runtime: ${rt.total ?? 0} achado(s); ${avisos.length} aviso(s) de dev).`,
  );
}
