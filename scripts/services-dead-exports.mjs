#!/usr/bin/env node
/**
 * Mede exports mortos em src/services/ — etapa 206.
 *
 * O inventario mediu "287 funcoes exportadas sem referencia fora do arquivo"
 * UMA vez, por script descartavel. As etapas 176-197 desta faixa provaram que
 * o numero envelheceu: cinco services ganharam consumidor e tres exports
 * revelaram defeitos que o numero unico escondia. O que nao e medido
 * repetidamente volta — e o repositorio ja carrega 3.741 linhas de componente
 * orfao (achado UI-ORPH-02) pela mesma razao.
 *
 * TRES categorias, porque pedem decisoes diferentes:
 *
 *   (i)   morto de verdade  — nenhuma referencia fora do proprio arquivo;
 *   (ii)  vivo so pelo barril — referenciado apenas por src/services/index.ts.
 *         Mantem o arquivo no bundle sem que exista tela; nao e bug, e
 *         divida de decisao (exportar ou remover do barril);
 *   (iii) vivo so em teste   — referenciado apenas por *.test.ts. E o caso de
 *         `learnSkill` (etapa 186): o teste passa, a feature nao existe.
 *
 * Um numero unico esconde os tres e foi por isso que o inventario classificou
 * como "0 consumidores" coisas que tinham barril ou teste.
 *
 * Nao conta: src/services/types/ e src/services/presets/ (tipos e constantes
 * importados pelos proprios services — inv/services.md §7.4 ja os revisou como
 * sem defeito por desenho).
 *
 * Uso: node scripts/services-dead-exports.mjs [--json]
 * Saida: codigo 0 sempre. O gate e src/test/architecture-services-orphans.test.ts (etapa 207).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_PADRAO = resolve(dirname(new URL(import.meta.url).pathname), '..');

const EXCLUIDAS = new Set(['types', 'presets']);

// Tipo e valor pedem decisoes diferentes: um tipo exportado e so erasure, nao
// pesa no bundle e nao e divida de funcionalidade. Fica fora da contagem.
const EXPORT_RE = [
  /^export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm,
  /^export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/gm,
  /^export\s+class\s+([A-Za-z_$][\w$]*)/gm,
];

function escaparRegex(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function listar(dir, extensoes) {
  const saida = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || EXCLUIDAS.has(e.name)) continue;
      saida.push(...listar(p, extensoes));
      continue;
    }
    if (extensoes.some((x) => e.name.endsWith(x))) saida.push(p);
  }
  // readdirSync nao garante ordem entre sistemas de arquivos; sem sort a
  // medicao muda de uma maquina para outra e o baseline vira moeda de troca.
  return saida.sort();
}

function exportsDe(src) {
  const nomes = new Set();
  for (const re of EXPORT_RE) {
    // `new RegExp(re)` clona com lastIndex zerado: EXPORT_RE é constante de
    // módulo com flag /g, então reaproveitar o mesmo objeto entre arquivos
    // arrasta o lastIndex da chamada anterior e a varredura perde exports.
    const local = new RegExp(re.source, 'gm');
    let m;
    while ((m = local.exec(src)) !== null) nomes.add(m[1]);
  }
  // `export { a, b as c };` — declaracao separada da exportacao. O nome que o consumidor importa e o
  // de depois do `as`. Re-export (`} from`) e lista de tipos nao contam.
  for (const m of src.matchAll(/^export\s*\{([^}]*)\}(?!\s*from\b)/gm)) {
    for (const item of m[1].replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').split(',')) {
      const [local, publico = local] = item.trim().split(/\s+as\s+/);
      if (!local || /^type\s/.test(local)) continue;
      const ehTipo = new RegExp(`^\\s*(?:export\\s+)?(?:declare\\s+)?(?:interface|type)\\s+${escaparRegex(local)}\\b`, 'm');
      if (!ehTipo.test(src)) nomes.add(publico);
    }
  }
  return [...nomes];
}

export function medirExportsMortos(ROOT = ROOT_PADRAO) {
  const SERVICES = join(ROOT, 'src/services');
  const BARREL = join(SERVICES, 'index.ts');

  const arquivosService = listar(SERVICES, ['.ts', '.tsx']).filter((f) => !/\.test\.|\.spec\./.test(f));
  const todosTs = listar(join(ROOT, 'src'), ['.ts', '.tsx']);
  const outrosFontes = todosTs.filter((f) => !arquivosService.includes(f));

  const barrelSrc = readFileSync(BARREL, 'utf8');

  // O barril usa `export * from './x'`, entao procurar o NOME do export dentro
  // dele nunca casa. O que o barril faz e manter o ARQUIVO no bundle: se o
  // modulo esta listado ali, todos os seus exports seguem vivos para o bundler.
  const modulosNoBarril = new Set(
    [...barrelSrc.matchAll(/export\s+\*\s+from\s+['"]\.\/([^'"]+)['"]/g)].map(
      (m) => `${m[1].replace(/\.(tsx?|jsx?)$/, '')}.ts`,
    ),
  );
  const moduloNoBarril = (arquivo) => modulosNoBarril.has(basename(arquivo));

  // Identificadores de cada arquivo, lidos uma vez: reler o disco a cada export passava de minutos.
  const palavras = new Map(
    outrosFontes.map((f) => [f, new Set(readFileSync(f, 'utf8').match(/[A-Za-z_$][\w$]*/g) ?? [])]),
  );

  const categorias = { i: [], ii: [], iii: [] };
  let exportsVarridos = 0;

  for (const arquivo of arquivosService) {
    if (arquivo === BARREL) continue;
    const src = readFileSync(arquivo, 'utf8');
    for (const nome of exportsDe(src)) {
      exportsVarridos += 1;
      // Consumidor fora do proprio arquivo e fora do barril.
      const foraDoBarril = outrosFontes
        .filter((f) => f !== arquivo)
        .filter((f) => palavras.get(f).has(nome));

      const naoTeste = foraDoBarril.filter((f) => !/\.test\.|\.spec\./.test(f) && !f.includes('/test/'));
      if (naoTeste.length > 0) continue;

      const soTeste = foraDoBarril.length > 0;
      const noBarril = moduloNoBarril(arquivo);
      const rel = relative(ROOT, arquivo);

      if (soTeste) categorias.iii.push({ arquivo: rel, nome });
      else if (noBarril) categorias.ii.push({ arquivo: rel, nome });
      else categorias.i.push({ arquivo: rel, nome });
    }
  }

  return {
    // Quanto foi lido, para o gate saber se a varredura funcionou: `total` e so o que esta morto.
    arquivosVarridos: arquivosService.length,
    exportsVarridos,
    total: categorias.i.length + categorias.ii.length + categorias.iii.length,
    ...categorias,
  };
}

function main() {
  const resultado = medirExportsMortos();
  const { total } = resultado;

  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(resultado, null, 2));
    return;
  }

  const rotulo = {
    i: 'MORTO (nenhuma referencia fora do arquivo)',
    ii: 'SO PELO BARRIL (src/services/index.ts mantem vivo)',
    iii: 'SO EM TESTE (teste passa, feature nao existe)',
  };

  console.log(`Exports medidos em src/services/ (fora de types/ e presets/): ${total}\n`);
  for (const chave of ['i', 'ii', 'iii']) {
    const itens = resultado[chave];
    console.log(`(${chave}) ${rotulo[chave]} — ${itens.length}`);
    for (const item of itens.sort((a, b) => a.arquivo.localeCompare(b.arquivo))) {
      console.log(`      ${item.arquivo}  ${item.nome}`);
    }
    console.log('');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
