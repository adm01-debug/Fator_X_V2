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
import { createRequire } from 'node:module';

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

/**
 * Alcancabilidade real a partir de src/main.tsx (a unica entrada do index.html).
 *
 * O medidor por string acima nao enxerga tres casos, e foi por eles que 12 arquivos
 * escaparam do guard (varredura de 14/12/2026):
 *   1. barrel: `export { X } from './X'` em um index.ts contava como uso de X mesmo
 *      quando ninguem importava X pelo barrel;
 *   2. homonimo: `@/hooks/use-toast` "consumia" `components/ui/use-toast.ts`;
 *   3. pastas fora de DIRS_CANDIDATOS/DIRS_NAO_UI (src/data, src/types, src/stores,
 *      src/integrations) e os proprios barrels, que ninguem importa pelo nome do arquivo.
 *
 * Aqui quem resolve e o compilador do TypeScript (tsconfig.app.json, alias `@/`):
 * import nomeado vai ate o arquivo que DECLARA o simbolo, entao re-export nao e uso;
 * import namespace, side-effect e `import()` marcam o modulo inteiro (e, se ele for
 * barrel puro, tudo que ele re-exporta). Teste nunca e entrada.
 *
 * @param {string} raiz
 * @returns {string[]} arquivos de producao de src/ inalcancaveis a partir de src/main.tsx
 */
export function medirInalcancaveis(raiz) {
  const ts = createRequire(join(raiz, 'package.json'))('typescript');
  const cfgArq = join(raiz, 'tsconfig.app.json');
  const cfg = ts.parseJsonConfigFileContent(ts.readConfigFile(cfgArq, ts.sys.readFile).config, ts.sys, raiz);
  // O programa de medicao usa a resolucao do tsconfig, nao a do bundler: o alias
  // lucide-react -> src/shims/lucide.ts do vite.config.ts existe so para o build e, se
  // vigesse aqui, mudaria o grafo (calendar.tsx deixaria de ser orfao). Desliga os
  // paths do tsconfig para que o medidor veja apenas os imports escritos em src/.
  const options = { ...cfg.options, baseUrl: undefined, paths: undefined, noEmit: true };
  const programa = ts.createProgram({ rootNames: cfg.fileNames, options });
  const checker = programa.getTypeChecker();
  const rel = (f) => relative(raiz, f).split('\\').join('/');
  const fontes = new Map(
    programa
      .getSourceFiles()
      .filter((sf) => rel(sf.fileName).startsWith('src/'))
      .map((sf) => [sf.fileName, sf]),
  );
  const resolver = (spec, de) => {
    const f = ts.resolveModuleName(spec, de, options, ts.sys).resolvedModule?.resolvedFileName;
    return f && fontes.has(f) ? f : null;
  };
  const barrelPuro = (sf) =>
    sf.statements.length > 0 && sf.statements.every((s) => ts.isExportDeclaration(s) && s.moduleSpecifier);
  const reexportados = (arq, vistos = new Set()) => {
    if (vistos.has(arq)) return [];
    vistos.add(arq);
    const saida = [];
    for (const s of fontes.get(arq).statements) {
      if (!ts.isExportDeclaration(s) || !s.moduleSpecifier) continue;
      const alvo = resolver(s.moduleSpecifier.text, arq);
      if (!alvo) continue;
      saida.push(alvo);
      if (barrelPuro(fontes.get(alvo))) saida.push(...reexportados(alvo, vistos));
    }
    return saida;
  };
  const declarados = (simbolo) => {
    if (!simbolo) return [];
    let s = simbolo;
    if (s.flags & ts.SymbolFlags.Alias) {
      try {
        s = checker.getAliasedSymbol(s);
      } catch {
        return [];
      }
    }
    return (s.declarations ?? []).map((d) => d.getSourceFile().fileName).filter((f) => fontes.has(f));
  };

  const alcancados = new Set();
  const fila = [];
  const marcar = (f) => {
    if (f && !alcancados.has(f)) {
      alcancados.add(f);
      fila.push(f);
    }
  };
  marcar(join(raiz, 'src/main.tsx'));
  // Modulos de src/ ligados pelo alias do vite.config.ts (ex.: src/shims/lucide.ts)
  // nunca aparecem como import de src/main.tsx: quem os puxa e o bundler, a partir
  // do config. Sem isto o medidor os reporta como inalcancaveis, o que e falso.
  const configVite = ts.sys.readFile(join(raiz, 'vite.config.ts')) ?? '';
  for (const m of configVite.matchAll(/replacement:\s*path\.resolve\(__dirname,\s*['"]([^'"]+)['"]\)/g)) {
    const alvo = join(raiz, m[1].replace(/^\.\//, ''));
    if (fontes.has(alvo)) marcar(alvo);
  }
  while (fila.length) {
    const arq = fila.shift();
    const visitar = (no) => {
      if (ts.isImportDeclaration(no) && ts.isStringLiteral(no.moduleSpecifier)) {
        const alvo = resolver(no.moduleSpecifier.text, arq);
        if (!alvo) return;
        marcar(alvo);
        const clausula = no.importClause;
        const inteiro = !clausula || (clausula.namedBindings && ts.isNamespaceImport(clausula.namedBindings));
        if (inteiro) {
          if (barrelPuro(fontes.get(alvo))) reexportados(alvo).forEach(marcar);
          return;
        }
        const nomes = [];
        if (clausula.name) nomes.push(clausula.name);
        if (clausula.namedBindings && ts.isNamedImports(clausula.namedBindings))
          for (const el of clausula.namedBindings.elements) nomes.push(el.name);
        for (const n of nomes) declarados(checker.getSymbolAtLocation(n)).forEach(marcar);
        return;
      }
      if (ts.isExportDeclaration(no)) return; // re-export nao e uso
      if (
        ts.isCallExpression(no) &&
        no.expression.kind === ts.SyntaxKind.ImportKeyword &&
        no.arguments[0] &&
        ts.isStringLiteralLike(no.arguments[0])
      ) {
        const alvo = resolver(no.arguments[0].text, arq);
        if (alvo) {
          marcar(alvo);
          if (barrelPuro(fontes.get(alvo))) reexportados(alvo).forEach(marcar);
        }
      }
      ts.forEachChild(no, visitar);
    };
    ts.forEachChild(fontes.get(arq), visitar);
  }

  return [...fontes.keys()]
    .filter((f) => !alcancados.has(f) && !ehTeste(f) && !/\.stories\.[jt]sx?$/.test(f) && !f.endsWith('.d.ts'))
    .map(rel)
    .sort();
}
