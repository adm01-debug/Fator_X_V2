#!/usr/bin/env node
/**
 * Etapa 059 (ENV-01): o build nao pode ler variavel de ambiente que ninguem define.
 *
 * `import.meta.env.X` de variavel inexistente e `undefined`, nao erro — o build
 * fica verde e a tela manda requisicao sem credencial em producao. Foi assim que
 * `VITE_SUPABASE_ANON_KEY` (que nao existe) chegou a 4 telas e ao bundle com
 * `apikey:void 0`.
 *
 * Regra: todo `VITE_*` lido de `import.meta.env` em `src/` precisa estar declarado no
 * `.env.example` — por ponto, `?.`, colchete com o nome escrito ou destructuring. Leitura por
 * chave dinâmica (`import.meta.env[chave]`) nenhum casamento de texto resolve: valem como lidos
 * os nomes `VITE_*` escritos no arquivo, e arquivo sem nenhum sai como NÃO VERIFICADO (exit 2).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const RAIZ = resolve(process.cwd());
const SRC = join(RAIZ, 'src');
const ENV_EXAMPLE = join(RAIZ, '.env.example');
const EXT = ['.ts', '.tsx', '.js', '.jsx'];
const IGNORAR = ['node_modules', 'dist', 'build', 'coverage', '.git'];

export function readVarDeclaradas(envExamplePath) {
  const texto = readFileSync(envExamplePath, 'utf8');
  const nomes = new Set();
  for (const linha of texto.split(/\r?\n/)) {
    const limpa = linha.trim();
    if (!limpa || limpa.startsWith('#')) continue;
    const igual = limpa.indexOf('=');
    if (igual <= 0) continue;
    nomes.add(limpa.slice(0, igual).trim());
  }
  return nomes;
}

export function varrerArquivos(dir, acc = []) {
  for (const nome of readdirSync(dir)) {
    if (IGNORAR.includes(nome)) continue;
    const completo = join(dir, nome);
    if (statSync(completo).isDirectory()) {
      varrerArquivos(completo, acc);
    } else if (EXT.some((e) => nome.endsWith(e)) && !nome.includes('.test.') && !nome.includes('.spec.')) {
      acc.push(completo);
    }
  }
  return acc;
}

const IGNORADAS_DO_VITE = new Set(['DEV', 'PROD', 'MODE', 'BASE_URL', 'SSR', 'VITEST']);

const ACESSO =
  /import\.meta\.env\s*(?:\??\.\s*([A-Za-z_]\w*)|(?:\?\.)?\s*\[\s*(?:(['"`])([A-Za-z_]\w*)\2|([^\]]+))\s*\])/g;
const DESTRUCTURING = /\{([^{}]*)\}\s*(?::[^=]+)?=\s*import\.meta\.env\b(?!\s*[.[?])/g;

export function usoVarEnv(dirSrc) {
  const ocorrencias = [];
  for (const arquivo of varrerArquivos(dirSrc)) {
    if (arquivo.endsWith('.d.ts')) continue;
    const texto = readFileSync(arquivo, 'utf8');
    let literaisLidos = false;
    const registrar = (nome, indice, dinamica = false) => {
      if (!dinamica && IGNORADAS_DO_VITE.has(nome)) return;
      const linha = texto.slice(0, indice).split('\n').length;
      const ocorrencia = { arquivo: relative(RAIZ, arquivo), linha, nome };
      ocorrencias.push(dinamica ? { ...ocorrencia, dinamica } : ocorrencia);
    };
    for (const m of texto.matchAll(ACESSO)) {
      const nome = m[1] ?? m[3];
      if (nome) {
        registrar(nome, m.index);
        continue;
      }
      if (literaisLidos) continue;
      literaisLidos = true;
      const literais = [...texto.matchAll(/(['"`])(VITE_\w+)\1/g)];
      for (const l of literais) registrar(l[2], l.index);
      if (literais.length === 0) registrar(m[4].trim(), m.index, true);
    }
    for (const m of texto.matchAll(DESTRUCTURING)) {
      for (const parte of m[1].split(',')) {
        const nome = parte.trim().match(/^[A-Za-z_]\w*/)?.[0];
        if (nome) registrar(nome, m.index);
      }
    }
  }
  return ocorrencias;
}

/** Leituras por chave dinâmica que não dá para resolver pelo texto do arquivo. */
export function encontrarNaoVerificadas(ocorrencias) {
  return ocorrencias.filter((o) => o.dinamica).map((o) => `${o.arquivo}:${o.linha} (chave: ${o.nome})`);
}

export function encontrarNaoDeclaradas(ocorrencias, declaradas) {
  const mapa = new Map();
  for (const o of ocorrencias) {
    if (!o.nome.startsWith('VITE_')) continue;
    if (declaradas.has(o.nome)) continue;
    if (!mapa.has(o.nome)) mapa.set(o.nome, []);
    mapa.get(o.nome).push(`${o.arquivo}:${o.linha}`);
  }
  return [...mapa.entries()].map(([nome, usos]) => ({ nome, usos }));
}

function main() {
  const declaradas = readVarDeclaradas(ENV_EXAMPLE);
  const usos = usoVarEnv(SRC);
  const naoDeclaradas = encontrarNaoDeclaradas(usos, declaradas);
  const naoVerificadas = encontrarNaoVerificadas(usos);

  if (naoDeclaradas.length === 0 && naoVerificadas.length > 0) {
    console.error('[check-env-vars] NAO VERIFICADO: import.meta.env lido por chave dinamica, sem nenhum nome VITE_* no arquivo:');
    for (const uso of naoVerificadas) console.error(`  - ${uso}`);
    console.error('\nEscreva os nomes no proprio arquivo (lista de constantes) para o guard conseguir conferir.');
    return 2;
  }

  if (naoDeclaradas.length === 0) {
    console.log(`[check-env-vars] OK: todas as ${declaradas.size} variaveis VITE_* lidas em src/ estao no .env.example`);
    return 0;
  }

  console.error('[check-env-vars] FALHOU: variavel lida no codigo e ausente do .env.example');
  console.error('Variavel de ambiente nao declarada vira `undefined` no bundle (build verde, quebra em producao).');
  for (const { nome, usos } of naoDeclaradas) {
    console.error(`  - ${nome}`);
    for (const uso of usos) console.error(`      ${uso}`);
  }
  console.error('\nCorrija o uso para o nome correto OU declare a variavel legitima no .env.example.');
  return 1;
}

const invocadoDiretamente = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (invocadoDiretamente) {
  process.exit(main());
}
