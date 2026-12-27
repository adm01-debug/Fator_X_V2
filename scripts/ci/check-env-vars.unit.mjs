#!/usr/bin/env node
/**
 * Testes do guard da etapa 059. Roda com `node --test` ou por este arquivo:
 *   node scripts/ci/check-env-vars.unit.mjs
 */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  readVarDeclaradas,
  usoVarEnv,
  encontrarNaoDeclaradas,
  encontrarNaoVerificadas,
} from './check-env-vars.mjs';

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

  // Formas que o acesso por ponto nao cobria: colchete, `?.`, destructuring e chave dinamica.
  const outras = join(raiz, 'outras');
  mkdirSync(outras, { recursive: true });
  const formas = {
    'colchete.ts': ["import.meta.env['VITE_COLCHETE']", 'VITE_COLCHETE'],
    'aspas.ts': ['import.meta.env["VITE_ASPAS"]', 'VITE_ASPAS'],
    'opcional.ts': ['import.meta.env?.VITE_OPCIONAL', 'VITE_OPCIONAL'],
    'quebrada.ts': ['import.meta.env\n  .VITE_QUEBRADA', 'VITE_QUEBRADA'],
    'destructuring.ts': ['const {\n  VITE_DESESTRUTURADA: x,\n} = import.meta.env;', 'VITE_DESESTRUTURADA'],
    'lista.ts': ["const NOMES = ['VITE_DA_LISTA'];\nNOMES.map((k) => import.meta.env[k]);", 'VITE_DA_LISTA'],
  };
  for (const [arquivo, [fonte]] of Object.entries(formas)) writeFileSync(join(outras, arquivo), fonte);
  writeFileSync(join(outras, 'dinamica.ts'), 'export const ler = (chave) => import.meta.env[chave];');
  const usos = usoVarEnv(outras);
  const ausentes = encontrarNaoDeclaradas(usos, declaradas).map((n) => n.nome);
  for (const [arquivo, [, nome]] of Object.entries(formas)) ok(`acusa ${arquivo}`, ausentes.includes(nome));
  ok('nada alem das formas acima e acusado', ausentes.length === Object.keys(formas).length);
  const naoVerificadas = encontrarNaoVerificadas(usos);
  ok('chave dinamica sem nome no arquivo sai como nao verificada', naoVerificadas.length === 1);
  ok('e aponta o arquivo', naoVerificadas[0]?.includes('dinamica.ts:1 (chave: chave)') === true);
} finally {
  rmSync(raiz, { recursive: true, force: true });
}

if (falhas > 0) {
  console.error(`\n${falhas} falha(s)`);
  process.exit(1);
}
console.log('\ntodos os testes do guard passaram');
