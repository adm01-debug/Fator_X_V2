/**
 * Mede componentes/paginas de UI sem NENHUM consumidor em src/.
 *
 * Por que existe: o achado UI-ORPH-02 do guard de services citava "3.741 linhas
 * de componente orfao" de uma medicao manual que envelheceu em silencio. O guard
 * de services travava export morto de service, mas nada travava a UI. O que nao
 * e medido repetidamente volta — este medidor e o par reprodutivel do guard.
 *
 * O que conta como consumidor: qualquer string entre aspas que termine com
 * `/<basename>` (import estatico, `lazy(() => import('@/pages/X'))`, `import()`).
 * Casar so `from '...'` perde import dinamico e infla o numero em ~8x.
 *
 * Grau 1: arquivo sob src/components ou src/pages sem consumidor de producao.
 * Grau N: arquivo cujo unico consumidor ja e orfao (cadeia de codigo morto).
 * O fecho e calculado por iteracao: a cada rodada os orfaos saem do conjunto de
 * consumidores, ate estabilizar. Sem isso um painel orfao "legitima" os helpers
 * que so ele importa, e o numero real fica subestimado.
 *
 * Teste nunca conta como consumidor: componente que so o teste importa nao
 * chegou ao produto (mesma logica da categoria (iii) do guard de services).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, basename, extname } from 'node:path';

const DIRS_CANDIDATOS = ['src/components', 'src/pages'];
const EXT_CANDIDATOS = new Set(['.ts', '.tsx']);
const EXT_CONSUMIDORES = new Set(['.ts', '.tsx', '.js', '.mjs', '.jsx']);

function ehTeste(caminho) {
  return (
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(caminho) ||
    /[\\/]__tests__[\\/]/.test(caminho) ||
    /[\\/]src[\\/]test[\\/]/.test(caminho)
  );
}

function andar(dir, saida = []) {
  let entradas;
  try {
    entradas = readdirSync(dir);
  } catch {
    return saida;
  }
  for (const entrada of entradas) {
    const completo = join(dir, entrada);
    if (statSync(completo).isDirectory()) andar(completo, saida);
    else saida.push(completo);
  }
  return saida;
}

function linhasDe(caminho) {
  return readFileSync(caminho, 'utf-8').split('\n').length;
}

function regexDe(base) {
  return new RegExp(
    "['\"`][^'\"`]*/" + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "['\"`]",
  );
}

/**
 * @param {string} raiz
 * @param {string[]} dirsCandidatos diretorios (relativos a raiz) cujos arquivos serao medidos
 * @returns {{grau1: {arquivo: string, linhas: number}[], transitivos: {arquivo: string, linhas: number}[], linhasTotais: number}}
 */
export function medirOrfaosEm(raiz, dirsCandidatos) {
  const todos = andar(join(raiz, 'src'));
  const consumidores = todos.filter((p) => EXT_CONSUMIDORES.has(extname(p)) && !ehTeste(p));
  const conteudo = new Map(consumidores.map((p) => [p, readFileSync(p, 'utf-8')]));

  const candidatos = todos.filter(
    (p) =>
      EXT_CANDIDATOS.has(extname(p)) &&
      !ehTeste(p) &&
      dirsCandidatos.some((d) => relative(raiz, p).startsWith(d + '/')),
  );

  const referenciadoPor = (candidato, universo) => {
    const re = regexDe(basename(candidato, extname(candidato)));
    return universo.some((p) => p !== candidato && re.test(conteudo.get(p) ?? ''));
  };

  const grau1 = [];
  const conjuntoOrfao = new Set();
  for (const candidato of candidatos) {
    if (!referenciadoPor(candidato, consumidores)) {
      grau1.push({ arquivo: relative(raiz, candidato), linhas: linhasDe(candidato) });
      conjuntoOrfao.add(candidato);
    }
  }

  // Fecho: reaproveita os candidatos que ainda nao sao orfaos de grau 1.
  const restantes = candidatos.filter((c) => !conjuntoOrfao.has(c));
  let universo = consumidores.filter((p) => !conjuntoOrfao.has(p));
  let pendentes = restantes;
  let onda = [];
  while (onda.length > 0 || pendentes === restantes) {
    onda = [];
    const novos = new Set();
    for (const candidato of pendentes) {
      if (!referenciadoPor(candidato, universo)) {
        onda.push({ arquivo: relative(raiz, candidato), linhas: linhasDe(candidato) });
        novos.add(candidato);
      }
    }
    if (onda.length === 0) break;
    for (const c of novos) conjuntoOrfao.add(c);
    universo = universo.filter((p) => !novos.has(p));
    pendentes = pendentes.filter((c) => !novos.has(c));
  }

  const ordenar = (lista) => lista.sort((a, b) => a.arquivo.localeCompare(b.arquivo));
  const transitivos = ordenar(onda);
  const g1 = ordenar(grau1);

  return {
    grau1: g1,
    transitivos,
    linhasTotais:
      g1.reduce((s, o) => s + o.linhas, 0) + transitivos.reduce((s, o) => s + o.linhas, 0),
  };
}

/**
 * Diretorios medidos pelo mesmo medidor fora da UI. A primeira leitura (08/12/2026)
 * achou 6 arquivos / 440 linhas; cada um tem veredito em docs/qa/06-ORFAOS-UI.md.
 */
export const DIRS_NAO_UI = ['src/hooks', 'src/lib', 'src/utils', 'src/config', 'src/services'];

/** @param {string} raiz */
export function medirComponentesOrfaos(raiz) {
  return medirOrfaosEm(raiz, DIRS_CANDIDATOS);
}

/** @param {string} raiz */
export function medirOrfaosNaoUi(raiz) {
  return medirOrfaosEm(raiz, DIRS_NAO_UI);
}
