#!/usr/bin/env node
/**
 * Lista os workflows registrados no GitHub que NAO existem na arvore atual.
 *
 * MOTIVO (medido em 30/12/2026): 13 workflows continuavam registrados, ativos e
 * executaveis por `gh workflow run` mesmo com o arquivo fora da main -- alguns com a
 * branch de origem ja apagada. Dois deles (`aplicar-migracoes.yml` e
 * `aplicar-e-medir.yml`) executam SQL e gravam o ledger de migrations em producao.
 * Apagar o arquivo nao desliga o workflow: so a API sabe se ele ainda esta ativo.
 *
 * Uso: GH_TOKEN=... node scripts/ci/listar-workflows-orfaos.mjs [--falhar]
 *   sem --falhar: so lista (informativo)
 *   com --falhar: sai 1 quando houver workflow ativo orfao
 * Precisamos de `actions: read` no token; sem token, sai 2 (nao deu para medir).
 */
import { readdirSync } from 'node:fs';

const DIR = '.github/workflows';
const REPO = process.env.GITHUB_REPOSITORY;

/** Workflows que o proprio GitHub mantem (Copilot, Dependabot): nao tem arquivo para apagar. */
const DO_GITHUB = /^dynamic\//;

export function orfaos(registrados, locais) {
  const naArvore = new Set(locais.map((p) => p.replace(/^\.github\/workflows\//, '')));
  return registrados.filter(
    (w) => !DO_GITHUB.test(w.path) && !naArvore.has(w.path.replace(/^\.github\/workflows\//, '')),
  );
}

async function main() {
  const falhar = process.argv.includes('--falhar');
  const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN;
  if (!token || !REPO) {
    console.error('sem GITHUB_TOKEN ou GITHUB_REPOSITORY: nao deu para medir os workflows registrados');
    process.exit(2);
  }

  const locais = readdirSync(DIR).filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'));
  const resp = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows?per_page=100`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
  });
  if (!resp.ok) {
    console.error(`API do GitHub respondeu ${resp.status}; nao deu para medir`);
    process.exit(2);
  }
  const { workflows } = await resp.json();
  const registro = workflows.map((w) => ({ path: w.path, state: w.state, id: w.id }));
  const fora = orfaos(registro, locais.map((f) => `.github/workflows/${f}`));
  const ativos = fora.filter((w) => w.state === 'active');

  for (const w of fora) console.log(`${w.state === 'active' ? 'ATIVO ' : 'inativo'} ${w.id} ${w.path}`);
  console.log(`\n${ativos.length} workflow(s) ativo(s) sem arquivo na arvore (${fora.length} no total), ${locais.length} na arvore`);

  if (falhar && ativos.length) {
    console.error('\nDesative os ativos: gh api -X PUT repos/OWNER/REPO/actions/workflows/<id>/disable');
    process.exitCode = 1;
  }
}

await main();