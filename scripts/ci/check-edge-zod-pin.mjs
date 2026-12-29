#!/usr/bin/env node
// Etapa 062 do docs/qa/04-PLANO.md (achado CI-01).
//
// As edges não usam o `node_modules`: importam por URL do esm.sh. O `npm audit`
// lê o lockfile e por isso não enxerga nada disso. Medido em 03/12/2026: 53
// arquivos pinavam `esm.sh/zod@3.23.8`, dentro da faixa vulnerável do
// GHSA-mrhx-c7xc-m3w5 (`< 4.6.6`), sem versão corrigida na linha 3.x.
//
// Este guard falha se:
//   1. uma edge importar o zod por URL direta em vez de `{ z } from '../_shared/mod.ts'`
//      (é o ponto único do pin — sem isso, o próximo bump volta a ser 47 edições);
//   2. houver mais de uma versão de zod pinada em `supabase/functions/`;
//   3. alguma versão pinada for menor que a mínima corrigida.
//
// Uso: node scripts/ci/check-edge-zod-pin.mjs

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = dirname(fileURLToPath(import.meta.url));
export const FUNCTIONS_DIR = join(RAIZ, '..', '..', 'supabase', 'functions');
export const MIN_VERSION = [4, 6, 6];

/**
 * Especificador de import do zod em qualquer origem: `npm:`, `jsr:`, URL (esm.sh,
 * deno.land, jsdelivr...) ou o nome puro. Procurar só `esm.sh/zod@` deixava as
 * outras origens passarem. Versão vazia = import sem pin.
 */
const IMPORT_ZOD =
  /(?:\bfrom\s*|\bimport\s*\(?\s*)['"](?:npm:\/?|jsr:@zod\/|https?:\/\/[^'"\s]*\/)?zod(?:@[\^~]?v?([0-9][0-9.]*))?(?:[/?][^'"\s]*)?['"]/g;

/** Todo import do zod nos arquivos .ts sob dir. */
export function scan(dir = FUNCTIONS_DIR) {
  const achados = [];
  const visitar = (atual) => {
    for (const nome of readdirSync(atual)) {
      const caminho = join(atual, nome);
      const st = statSync(caminho);
      if (st.isDirectory()) {
        visitar(caminho);
        continue;
      }
      if (!nome.endsWith('.ts')) continue;
      const texto = readFileSync(caminho, 'utf8');
      const relativo = caminho.slice(dir.length + 1).replace(/\\/g, '/');
      for (const [, versao = ''] of texto.matchAll(IMPORT_ZOD)) {
        achados.push({ arquivo: relativo, versao });
      }
    }
  };
  visitar(dir);
  return achados;
}

/** Compara `a.b.c` numérico. Retorna <0, 0 ou >0. */
export function compareVersions(a, b) {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Regra completa: lista de violações (vazia = ok). */
export function check(achados = scan()) {
  const violacoes = [];
  const versoes = [...new Set(achados.map((a) => a.versao))].sort();

  for (const { arquivo, versao } of achados) {
    // `_shared/validation.ts` é o ponto único do pin; as edges importam do barril.
    if (arquivo !== '_shared/validation.ts') {
      violacoes.push(
        `${arquivo}: importa o zod por URL direta (zod@${versao}); importe { z } de '../_shared/mod.ts'`,
      );
    }
    if (compareVersions(versao, MIN_VERSION.join('.')) < 0) {
      violacoes.push(
        `${arquivo}: zod@${versao} está abaixo de ${MIN_VERSION.join('.')} (GHSA-mrhx-c7xc-m3w5)`,
      );
    }
  }

  if (versoes.length > 1) {
    violacoes.push(`mais de uma versão de zod pinada: ${versoes.join(', ')}`);
  }
  return violacoes;
}

const executadoDireto =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1].replace(/\\/g, '/');

if (executadoDireto) {
  const achados = scan();
  const violacoes = check(achados);
  if (violacoes.length > 0) {
    console.error('VIOLACAO: dependência zod das edge functions fora do padrão\n');
    for (const v of violacoes) console.error(` - ${v}`);
    console.error(
      `\n${violacoes.length} violacao(oes). O pin do zod vive em supabase/functions/_shared/validation.ts e é reexportado por _shared/mod.ts.`,
    );
    process.exit(1);
  }
  console.log(
    `OK: zod pinado uma vez só (${achados[0]?.versao ?? 'nenhum'}) e todas as edges importam pelo barril.`,
  );
}
