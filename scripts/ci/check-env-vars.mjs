#!/usr/bin/env node
/**
 * Etapa 059 (ENV-01): o build nao pode ler variavel de ambiente que ninguem define.
 *
 * `import.meta.env.X` de variavel inexistente e `undefined`, nao erro — o build
 * fica verde e a tela manda requisicao sem credencial em producao. Foi assim que
 * `VITE_SUPABASE_ANON_KEY` (que nao existe) chegou a 4 telas e ao bundle com
 * `apikey:void 0`.
 *
 * Regra: todo `import.meta.env.VITE_*` de `src/` precisa estar declarado no
 * `.env.example`.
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

export function usoVarEnv(dirSrc) {
  const ocorrencias = [];
  for (const arquivo of varrerArquivos(dirSrc)) {
    if (arquivo.endsWith('.d.ts')) continue;
    const linhas = readFileSync(arquivo, 'utf8').split(/\r?\n/);
    linhas.forEach((linha, i) => {
      let idx = linha.indexOf('import.meta.env.');
      while (idx !== -1) {
        // Em template literal a variavel vem seguida de `}`: o nome termina no
        // primeiro caractere fora de [A-Za-z0-9_].
        const resto = linha.slice(idx + 'import.meta.env.'.length);
        let nome = '';
        for (const ch of resto) {
          const ok = (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch === '_';
          if (!ok) break;
          nome += ch;
        }
        if (nome && !IGNORADAS_DO_VITE.has(nome)) {
          ocorrencias.push({ arquivo: relative(RAIZ, arquivo), linha: i + 1, nome });
        }
        idx = linha.indexOf('import.meta.env.', idx + 1);
      }
    });
  }
  return ocorrencias;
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
  const naoDeclaradas = encontrarNaoDeclaradas(usoVarEnv(SRC), declaradas);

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
