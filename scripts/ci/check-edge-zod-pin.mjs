#!/usr/bin/env node
// Etapa 062 do docs/qa/04-PLANO.md (achado CI-01).
//
// As edges não usam o `node_modules`: importam por URL do esm.sh. O `npm audit`
// lê o lockfile e por isso não enxerga nada disso. Medido em 03/12/2026: 53
// arquivos pinavam `esm.sh/zod@3.23.8`, dentro da faixa vulnerável do
// GHSA-mrhx-c7xc-m3w5 (`< 4.6.6`), sem versão corrigida na linha 3.x.
//
// As outras formas de trazer o zod no Deno contam igual (`npm:zod@`, `deno.land/x/zod@`,
// `jsr:@zod/zod@`, `esm.sh/v135/zod@`): procurar so `esm.sh/zod@` deixava todas passarem com
// "OK: zod pinado uma vez". Import sem versao tambem e achado: nao esta pinado em nada.
//
// Este guard falha se:
//   1. uma edge importar o zod por URL direta em vez de `{ z } from '../_shared/mod.ts'`
//      (é o ponto único do pin — sem isso, o próximo bump volta a ser 47 edições);
//   2. houver mais de uma versão de zod pinada em `supabase/functions/`;
//   3. alguma versão pinada for menor que a mínima corrigida;
//   4. `_shared/validation.ts` deixar de pinar o zod (sem pin, nada foi verificado).
//
// Uso: node scripts/ci/check-edge-zod-pin.mjs

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = dirname(fileURLToPath(import.meta.url));
export const FUNCTIONS_DIR = join(RAIZ, '..', '..', 'supabase', 'functions');
export const MIN_VERSION = [4, 6, 6];

/**
 * Especificador do zod entre aspas, em qualquer registro que o Deno aceita. Grupo 1 = versão
 * (vazia quando não há pin). Subcaminho (`zod@4.6.6/v4`) também casa; `zod-to-json-schema` não.
 */
const ESPECIFICADOR_ZOD =
  /["'`](?:https?:\/\/(?:esm\.sh|cdn\.skypack\.dev|cdn\.jsdelivr\.net\/npm|unpkg\.com|deno\.land\/x)\/(?:v\d+\/|stable\/)?|npm:|jsr:@?(?:zod\/)?)zod(?:@[v^~]?([0-9][0-9.]*)?[^"'`/]*)?(?:\/[^"'`]*)?["'`]/g;

/** Toda importação do zod nos arquivos .ts sob dir. */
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
      for (const m of texto.matchAll(ESPECIFICADOR_ZOD)) {
        achados.push({ arquivo: relativo, versao: (m[1] ?? '').replace(/\.$/, '') });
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

  if (!achados.some((a) => a.arquivo === '_shared/validation.ts')) {
    violacoes.push('_shared/validation.ts não pina o zod: o ponto único do pin sumiu ou mudou de forma');
  }

  for (const { arquivo, versao } of achados) {
    // `_shared/validation.ts` é o ponto único do pin; as edges importam do barril.
    if (arquivo !== '_shared/validation.ts') {
      violacoes.push(
        `${arquivo}: importa o zod por URL direta (zod@${versao}); importe { z } de '../_shared/mod.ts'`,
      );
    }
    if (!versao) {
      violacoes.push(`${arquivo}: importa o zod sem versão pinada`);
    } else if (compareVersions(versao, MIN_VERSION.join('.')) < 0) {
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
