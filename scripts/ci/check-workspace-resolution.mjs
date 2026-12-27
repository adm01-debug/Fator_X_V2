#!/usr/bin/env node
// Etapa 102 do `docs/qa/04-PLANO.md` (RBAC-04): guarda contra a 11a copia do
// bloco que resolve "qual e o workspace ativo deste usuario".
//
// O bloco tinha 6 linhas e era o primeiro resultado de qualquer busca por "como
// pego o workspace"; cada copia fazia `.limit(1)` sem `order()`, e o Postgres nao
// garante ordem nesse caso. A resolucao canonica e `resolveWorkspaceId`, em
// src/hooks/useCurrentWorkspace.ts (etapa 100).
//
// Nao cobre supabase/functions/: o servidor tem resolucao propria em
// _shared/auth.ts (etapa 096) e outras excecoes legitimas. Um guard por camada.
//
// Excecoes:
//   - src/hooks/useCurrentWorkspace.ts  (o dono da decisao)
//   - src/services/teamsService.ts      (le a lista de membros, nao resolve workspace)
//   - qualquer consulta precedida, nas 3 linhas acima, do marcador
//     `workspace-members: uso legitimo` (lista de workspaces, leitura de role do
//     workspace ja resolvido)
//   - arquivos de teste (*.test.*, *.spec.*, __tests__/)
//
// Uso: node scripts/ci/check-workspace-resolution.mjs

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = dirname(fileURLToPath(import.meta.url));
const SRC = join(RAIZ, '..', '..', 'src');

// Qualquer aspa, espaco e quebra de linha: a chamada quebrada pelo Prettier, ou com aspas
// duplas, era invisivel para o `includes` de "from('workspace_members')".
const ALVO = /\bfrom\s*\(\s*(['"`])workspace_members\1\s*,?\s*\)/gu;

export const PERMITIDOS = new Set([
  'src/hooks/useCurrentWorkspace.ts',
  'src/services/teamsService.ts',
]);

export function ehArquivoDeTeste(caminho) {
  const rel = caminho.split('\\').join('/');
  return (
    /\.(test|spec)\.[jt]sx?$/u.test(rel) || rel.includes('__tests__/') || rel.startsWith('src/test/')
  );
}

export function ehPermitido(relativo) {
  return PERMITIDOS.has(relativo.split('\\').join('/'));
}

export const MARCADOR = 'workspace-members: uso legitimo';

/**
 * Linhas (1-based) que consultam workspace_members sem o marcador de uso
 * legitimo. O marcador tem de estar nas 3 linhas acima da consulta: e ali que
 * quem le o codigo olha antes de copiar o bloco.
 */
export function linhasProibidas(conteudo) {
  const achados = [];
  const linhas = conteudo.split(/\r?\n/u);
  for (const m of conteudo.matchAll(ALVO)) {
    const i = conteudo.slice(0, m.index).split('\n').length - 1;
    const contexto = linhas.slice(Math.max(0, i - 3), i).join('\n');
    if (!contexto.includes(MARCADOR)) achados.push(i + 1);
  }
  return achados;
}

function arquivos(dir) {
  const saida = [];
  for (const entrada of readdirSync(dir)) {
    const caminho = join(dir, entrada);
    if (statSync(caminho).isDirectory()) {
      saida.push(...arquivos(caminho));
    } else if (/\.[jt]sx?$/u.test(entrada)) {
      saida.push(caminho);
    }
  }
  return saida;
}

function main() {
  const violacoes = [];
  for (const caminho of arquivos(SRC)) {
    const relativo = relative(join(RAIZ, '..', '..'), caminho).split('\\').join('/');
    if (ehArquivoDeTeste(relativo) || ehPermitido(relativo)) continue;
    for (const linha of linhasProibidas(readFileSync(caminho, 'utf8'))) {
      violacoes.push(`${relativo}:${linha}`);
    }
  }

  if (violacoes.length > 0) {
    console.error(
      `ERRO: ${violacoes.length} consulta(s) direta(s) a workspace_members fora do resolvedor canonico.`,
    );
    console.error(
      'Use `resolveWorkspaceId` / `useCurrentWorkspace` de src/hooks/useCurrentWorkspace.ts ' +
        '(etapa 100): `.limit(1)` sem `order()` nao e determinisitco entre multiplos workspaces.',
    );
    for (const v of violacoes) console.error(`  - ${v}`);
    process.exitCode = 1;
    return;
  }
  console.log('OK: workspace ativo resolvido so em src/hooks/useCurrentWorkspace.ts');
}

if (process.argv[1] && process.argv[1].endsWith('check-workspace-resolution.mjs')) main();
