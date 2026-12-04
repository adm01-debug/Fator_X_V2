#!/usr/bin/env node
/**
 * Testes do guard da etapa 059. Roda com `node --test` ou por este arquivo:
 *   node scripts/ci/check-env-vars.unit.mjs
 */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readVarDeclaradas, usoVarEnv, encontrarNaoDeclaradas } from './check-env-vars.mjs';

let falhas = 0;
function ok(nome, cond) {
  if (!cond) {
    console.error(`  x ${nome}`);
    falhas += 1;
  } else {
    console.log(`  ok ${nome}`);
  }
}

const raiz = mkdtempSync(join(tmpdir(), 'check-env-vars-'));
try {
  const env = join(raiz, '.env.example');
  writeFileSync(
    env,
    ['# comentario', 'VITE_SUPABASE_URL=https://x', '', 'VITE_SENTRY_DSN=abc', 'NAO_VITE=1'].join('\n'),
  );
  const declaradas = readVarDeclaradas(env);
  ok('le so nomes antes do =', declaradas.has('VITE_SUPABASE_URL') && declaradas.has('VITE_SENTRY_DSN'));
  ok('ignora comentario e linha vazia', declaradas.size === 3);

  const src = join(raiz, 'src');
  mkdirSync(join(src, 'sub'), { recursive: true });
  writeFileSync(
    join(src, 'sub', 'a.tsx'),
    [
      "const a = import.meta.env.VITE_SUPABASE_URL;",
      "const b = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/x`;",
      "const c = import.meta.env.VITE_INEXISTENTE;",
      "const d = import.meta.env.DEV;",
      "const e = import.meta.env.MODE;",
    ].join('\n'),
  );
  writeFileSync(join(src, 'ignorar.test.ts'), 'const x = import.meta.env.VITE_TAMBEM_INEXISTENTE;');

  const ocorrencias = usoVarEnv(src);
  const nao = encontrarNaoDeclaradas(ocorrencias, declaradas);

  ok('nao acusa variavel declarada (nem em template literal)', !nao.some((n) => n.nome === 'VITE_SUPABASE_URL'));
  ok('acusa a variavel ausente', nao.some((n) => n.nome === 'VITE_INEXISTENTE'));
  ok('ignora DEV/MODE do Vite', !nao.some((n) => n.nome === 'DEV' || n.nome === 'MODE'));
  ok('ignora arquivo de teste', !nao.some((n) => n.nome === 'VITE_TAMBEM_INEXISTENTE'));
  ok('nome nao engole o resto da linha', nao.every((n) => !n.nome.includes('/')));
} finally {
  rmSync(raiz, { recursive: true, force: true });
}

if (falhas > 0) {
  console.error(`\n${falhas} falha(s)`);
  process.exit(1);
}
console.log('\ntodos os testes do guard passaram');
