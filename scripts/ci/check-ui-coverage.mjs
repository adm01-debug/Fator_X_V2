#!/usr/bin/env node
/**
 * Guard de cobertura de UI sobre o backend.
 *
 * O problema que ele resolve: este repo acumulou capacidade de backend sem tela.
 * Em 17/12/2026, medindo alcance real de import a partir de `src/App.tsx`, havia
 * views de auditoria de RLS versionadas desde julho e 11 funções de manutenção
 * que nenhuma página chamava — ninguém percebeu porque "o arquivo existe" passava
 * por "está entregue". O documento `NEXUS-AUDITORIA-FRONTEND-COVERAGE.md`
 * afirmava 56% de cobertura de edges com números de 27 edges, quando já eram 88.
 * Auditoria em markdown envelhece; guard não.
 *
 * O que ele mede, por **alcance**, não por existência de arquivo: parte de
 * `src/App.tsx`, segue os imports (`@/`, relativos, `import()` de rota lazy) e
 * monta o conjunto de módulos que o usuário consegue atingir. Depois verifica se
 * cada objeto de backend é citado por algum desses módulos:
 *
 *   - edge  — pasta em `supabase/functions/` (fora as `_*`);
 *   - table — bloco `Tables` de `src/integrations/supabase/types.ts`;
 *   - view  — bloco `Views`;
 *   - rpc   — bloco `Functions`.
 *
 * Objeto sem alcance precisa estar em `ui-coverage-baseline.json` com um motivo e
 * um tipo:
 *
 *   - `por_desenho`    — nunca terá tela (webhook de entrada, helper SQL chamado
 *                        por outra função ou policy, partição, cache interno,
 *                        variante não usada, tabela legada). O motivo diz onde a
 *                        capacidade aparece para o usuário.
 *   - `gap_conhecido`  — capacidade de backend sem nenhuma tela. É dívida, não
 *                        justificativa: o guard é ratchet e o total só pode cair.
 *
 * Falha quando:
 *   1. um objeto novo fica sem tela e sem entrada na baseline;
 *   2. uma entrada da baseline passou a ter tela, ou o objeto saiu do repo
 *      (justificativa morta — tem de sair, senão a baseline vira depósito);
 *   3. o número de `gap_conhecido` passa de `meta.max_gaps_conhecidos`;
 *   4. uma entrada tem tipo inválido ou motivo vazio.
 *
 * Uso: node scripts/ci/check-ui-coverage.mjs
 *      node scripts/ci/check-ui-coverage.mjs --write   (regrava a baseline)
 */

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SRC = join(RAIZ, 'src');
export const ENTRADA = join(SRC, 'App.tsx');
export const TYPES = join(SRC, 'integrations', 'supabase', 'types.ts');
export const FUNCTIONS_DIR = join(RAIZ, 'supabase', 'functions');
export const BASELINE = join(RAIZ, 'scripts', 'ci', 'ui-coverage-baseline.json');

const EXTENSOES = ['.ts', '.tsx', '.js', '.jsx'];

/** Resolve um specifier de import para caminho em disco, ou `null`. */
export function resolverImport(spec, arquivoOrigem, src = SRC) {
  let base;
  if (spec.startsWith('@/')) base = join(src, spec.slice(2));
  else if (spec.startsWith('.')) base = resolve(dirname(arquivoOrigem), spec);
  else return null;

  for (const ext of EXTENSOES) {
    if (existsSync(base + ext)) return base + ext;
  }
  for (const ext of EXTENSOES) {
    const indice = join(base, `index${ext}`);
    if (existsSync(indice)) return indice;
  }
  if (existsSync(base) && statSync(base).isFile()) return base;
  return null;
}

const RE_IMPORT =
  /(?:import\s[^'"`]*from\s*|import\s*|export\s[^'"`]*from\s*|import\(\s*)['"`]([^'"`]+)['"`]/g;

/** Specifiers citados por um arquivo. */
export function specifiersDe(texto) {
  const achados = [];
  RE_IMPORT.lastIndex = 0;
  let m;
  while ((m = RE_IMPORT.exec(texto))) achados.push(m[1]);
  return achados;
}

/**
 * Conjunto de módulos alcançáveis a partir da entrada. Arquivos de teste ficam
 * de fora de propósito: teste citar um objeto não dá tela a ninguém.
 */
export function modulosAlcancaveis(entrada = ENTRADA, src = SRC) {
  const vistos = new Set([entrada]);
  const fila = [entrada];
  while (fila.length > 0) {
    const atual = fila.pop();
    let texto;
    try {
      texto = readFileSync(atual, 'utf8');
    } catch {
      continue;
    }
    for (const spec of specifiersDe(texto)) {
      const dep = resolverImport(spec, atual, src);
      if (!dep) continue;
      if (dep.includes(`${src}/test/`) || dep.includes('__tests__')) continue;
      if (vistos.has(dep)) continue;
      vistos.add(dep);
      fila.push(dep);
    }
  }
  return [...vistos];
}

/**
 * Nomes do primeiro nível de um bloco (`Tables`, `Views`, `Functions`) do types.ts.
 *
 * O arquivo pode declarar o mesmo bloco em mais de um schema (hoje: `graphql_public`, cujo corpo é
 * `[_ in never]: never`, e `public`, o schema real). Por isso varremos TODAS as ocorrências e
 * devolvemos a união — parar na primeira faria o inventário enxergar só o schema vazio.
 */
export function nomesDoBloco(texto, bloco) {
  const linhas = texto.split('\n');
  const nomes = [];
  for (let inicio = 0; inicio < linhas.length; inicio += 1) {
    if (linhas[inicio] !== `    ${bloco}: {`) continue;
    for (let i = inicio + 1; i < linhas.length; i += 1) {
      if (linhas[i] === '    }') break;
      const m = /^ {6}([A-Za-z0-9_]+): \{$/.exec(linhas[i]);
      if (m) nomes.push(m[1]);
    }
  }
  return [...new Set(nomes)];
}

/** Pastas de edge function (ignora `_shared` e afins). */
export function edgeFunctions(dir = FUNCTIONS_DIR) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((nome) => !nome.startsWith('_'))
    .filter((nome) => statSync(join(dir, nome)).isDirectory())
    .sort();
}

/**
 * Remove comentário de bloco e linha de comentário do texto.
 *
 * Sem isso o guard aceita documentação como tela: basta escrever o nome da
 * tabela entre crases num cabeçalho `/** ... *\u002F` para o objeto contar como
 * coberto. Só tira o que é inequivocamente comentário — bloco `/* ... *\u002F` e
 * linha que começa com `//` ou `*` — porque cortar a partir de um `//` no meio
 * da linha apagaria `https://` dentro de string e sumiria com chamada real.
 */
export function semComentarios(texto) {
  return texto
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split('\n')
    .filter((linha) => {
      const t = linha.trim();
      return !t.startsWith('//') && !t.startsWith('*');
    })
    .join('\n');
}

/**
 * Objetos citados em pelo menos um dos textos alcançáveis.
 * Edge entra também por caminho (`/nome`, do `fetch` para `/functions/v1/<nome>`).
 */
export function objetosCitados(textos, objetos) {
  const blob = textos.map(semComentarios).join('\n');
  const citados = new Set();
  for (const { tipo, nome } of objetos) {
    const comAspas =
      blob.includes(`'${nome}'`) || blob.includes(`"${nome}"`) || blob.includes(`\`${nome}\``);
    const comCaminho = tipo === 'edge' && blob.includes(`/${nome}`);
    if (comAspas || comCaminho) citados.add(`${tipo}:${nome}`);
  }
  return citados;
}

/** Inventário completo de objetos de backend do repositório. */
export function inventario({ typesPath = TYPES, functionsDir = FUNCTIONS_DIR } = {}) {
  const types = existsSync(typesPath) ? readFileSync(typesPath, 'utf8') : '';
  return [
    ...edgeFunctions(functionsDir).map((nome) => ({ tipo: 'edge', nome })),
    ...nomesDoBloco(types, 'Tables').map((nome) => ({ tipo: 'table', nome })),
    ...nomesDoBloco(types, 'Views').map((nome) => ({ tipo: 'view', nome })),
    ...nomesDoBloco(types, 'Functions').map((nome) => ({ tipo: 'rpc', nome })),
  ];
}

export const TIPOS_VALIDOS = new Set(['por_desenho', 'gap_conhecido']);

/**
 * Compara inventário, alcance e baseline.
 *
 * @returns `{ semTela, novosSemJustificativa, baselineMorta, gaps, entradasInvalidas, tetoGaps }`
 */
export function check(objetos, citados, baseline) {
  const entradas = baseline.objetos ?? {};
  const tetoGaps = baseline.meta?.max_gaps_conhecidos ?? 0;

  const chaves = objetos.map(({ tipo, nome }) => `${tipo}:${nome}`);
  const semTela = chaves.filter((chave) => !citados.has(chave)).sort();
  const justificados = new Set(Object.keys(entradas));

  const novosSemJustificativa = semTela.filter((chave) => !justificados.has(chave));
  const baselineMorta = [...justificados]
    .filter((chave) => citados.has(chave) || !chaves.includes(chave))
    .sort();

  const entradasInvalidas = [];
  for (const [chave, valor] of Object.entries(entradas)) {
    if (!valor || typeof valor !== 'object') {
      entradasInvalidas.push(`${chave}: entrada deve ser objeto { tipo, motivo }`);
      continue;
    }
    if (!TIPOS_VALIDOS.has(valor.tipo)) {
      entradasInvalidas.push(`${chave}: tipo inválido (${String(valor.tipo)})`);
    }
    const motivo = typeof valor.motivo === 'string' ? valor.motivo.trim() : '';
    if (motivo.length < 20 || motivo === 'SEM MOTIVO REGISTRADO') {
      entradasInvalidas.push(`${chave}: motivo ausente ou genérico demais`);
    }
  }

  const gaps = [...justificados]
    .filter((chave) => entradas[chave]?.tipo === 'gap_conhecido' && !citados.has(chave))
    .sort();

  return { semTela, novosSemJustificativa, baselineMorta, gaps, entradasInvalidas, tetoGaps };
}

/** Mensagens de violação, vazias quando está tudo certo. */
export function violacoes({
  novosSemJustificativa,
  baselineMorta,
  gaps,
  entradasInvalidas,
  tetoGaps,
}) {
  const msgs = [];
  for (const chave of novosSemJustificativa) {
    msgs.push(
      `sem tela e sem entrada na baseline: ${chave} — nenhum módulo alcançável a partir de src/App.tsx cita este objeto. ` +
        `Crie a UI, ou registre tipo e motivo em scripts/ci/ui-coverage-baseline.json.`,
    );
  }
  for (const chave of baselineMorta) {
    msgs.push(
      `entrada morta na baseline: ${chave} — o objeto passou a ter tela (ou saiu do repo). Remova a entrada.`,
    );
  }
  for (const m of entradasInvalidas) {
    msgs.push(`baseline inválida — ${m}`);
  }
  if (gaps.length > tetoGaps) {
    msgs.push(
      `gaps conhecidos subiram para ${gaps.length}, acima do teto ${tetoGaps}: ${gaps.join(', ')}. ` +
        `Este guard é ratchet: o total de capacidade de backend sem tela só pode cair.`,
    );
  }
  return msgs;
}

function main() {
  const regravar = process.argv.includes('--write');
  const objetos = inventario();
  const modulos = modulosAlcancaveis();
  const textos = modulos.map((f) => readFileSync(f, 'utf8'));
  const citados = objetosCitados(textos, objetos);
  const baseline = existsSync(BASELINE)
    ? JSON.parse(readFileSync(BASELINE, 'utf8'))
    : { meta: { max_gaps_conhecidos: 0 }, objetos: {} };

  const resultado = check(objetos, citados, baseline);

  if (regravar) {
    const antigos = baseline.objetos ?? {};
    const objetosNovos = {};
    for (const chave of resultado.semTela) {
      objetosNovos[chave] = antigos[chave] ?? {
        tipo: 'gap_conhecido',
        motivo: 'SEM MOTIVO REGISTRADO',
      };
    }
    const gaps = Object.values(objetosNovos).filter((v) => v.tipo === 'gap_conhecido').length;
    const saida = {
      meta: { ...(baseline.meta ?? {}), max_gaps_conhecidos: gaps },
      objetos: objetosNovos,
    };
    writeFileSync(BASELINE, `${JSON.stringify(saida, null, 2)}\n`);
    console.log(
      `baseline regravada: ${resultado.semTela.length} objeto(s) sem tela, ${gaps} marcado(s) como gap_conhecido`,
    );
    return;
  }

  const total = objetos.length;
  const cobertos = total - resultado.semTela.length;
  console.log(
    `Cobertura de UI: ${cobertos}/${total} objetos de backend citados por módulo alcançável ` +
      `(${modulos.length} módulos a partir de ${relative(RAIZ, ENTRADA)}); ` +
      `${resultado.semTela.length} sem tela — ${resultado.gaps.length} gap(s) conhecido(s) ` +
      `(teto ${resultado.tetoGaps}), o resto por desenho.`,
  );

  const msgs = violacoes(resultado);
  if (msgs.length > 0) {
    console.error(`\n${msgs.length} violação(ões) de cobertura de UI:\n`);
    for (const m of msgs) console.error(`  - ${m}`);
    process.exit(1);
  }
  console.log(
    `OK: nenhum objeto de backend sem tela e sem justificativa; gaps conhecidos dentro do teto` +
      `${resultado.gaps.length > 0 ? ` (${resultado.gaps.join(', ')})` : ''}.`,
  );
}

if (process.argv[1] && process.argv[1].endsWith('check-ui-coverage.mjs')) main();
