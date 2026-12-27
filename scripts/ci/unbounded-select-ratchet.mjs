#!/usr/bin/env node
// Etapa 262 (PERF-03): ratchet das consultas de leitura sem limite.
//
// As etapas 239-261 corrigiram consulta sem teto em boa parte do repositorio;
// nada impedia a proxima de entrar. Este guard congela o numero de hoje por
// arquivo e falha quando ele SOBE — mesmo padrao de
// scripts/ci/implicit-any-ratchet.mjs (baseline versionado, falha so no
// aumento). Nao e gate absoluto de proposito: exigir zero hoje barraria toda PR
// antes de a correcao terminar.
//
// Medido por AST (TypeScript compiler API), nao por regex: a cadeia
// `.from('x').select('*')` normalmente e quebrada em varias linhas e o `.limit()`
// frequentemente aparece depois de um filtro condicional, entao regex de linha
// erra nos dois sentidos.
//
// O que conta como sem limite, partindo de cada `.from(...)` ate o fim da cadeia:
//   - a cadeia TEM `.select(...)`;
//   - nao tem `.limit(`, `.range(`, `.single(`, `.maybeSingle(`;
//   - o `select` nao pede contagem (`{ count: 'exact' }` / `'planned'`).
// Escritas (`.insert(`, `.update(`, `.upsert(`, `.delete(`) nao entram.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join, relative, resolve, sep } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_BASELINE = join(__dirname, "unbounded-select-baseline.json");
const DEFAULT_ROOT = join(__dirname, "..", "..");
// Todo o front, menos os testes. Ate 27/12/2026 so service, hook e lib entravam, com a
// premissa de que tela nao fala com o banco: 27 consultas sem teto em pages, components,
// stores e contexts ficavam fora da conta, e mover uma pasta zerava o numero.
const SCAN_DIRS = ["src"];
const IGNORED_DIRS = new Set(["src/test"]);
const MAX_REPORTED = 40;

const LIMITING = new Set(["limit", "range", "single", "maybeSingle"]);
const WRITING = new Set(["insert", "update", "upsert", "delete"]);
const COUNT_SELECT = /\bcount\s*:\s*["'](?:exact|planned)["']/u;

export function loadTs(root) {
  const entry = join(root, "node_modules", "typescript", "lib", "typescript.js");
  if (!existsSync(entry)) {
    throw new Error(
      `TypeScript local nao encontrado em ${entry}. Sem ele o guard nao consegue ` +
        `analisar a cadeia de chamadas; ausencia de compilador e falha operacional, nao "zero consultas".`,
    );
  }
  return pathToFileURL(entry).href;
}

function listFiles(root, dir) {
  const base = join(root, dir);
  // Pasta ausente e falha operacional: devolver [] virava "todas as consultas corrigidas".
  if (!existsSync(base)) throw new Error(`pasta varrida nao existe: ${dir}. Nada foi medido.`);
  const out = [];
  const walk = (current) => {
    for (const entry of readdirSync(current)) {
      const fullPath = join(current, entry);
      if (statSync(fullPath).isDirectory()) {
        if (!IGNORED_DIRS.has(relative(root, fullPath).split(sep).join("/"))) walk(fullPath);
      } else if (/\.tsx?$/u.test(entry) && !/\.test\.tsx?$/u.test(entry) && !/\.d\.ts$/u.test(entry)) out.push(fullPath);
    }
  };
  walk(base);
  return out.sort();
}

// Sobe da chamada ate a raiz da cadeia `supabase.from(...).select(...)....` e
// devolve os nomes dos metodos, do inicio para o fim. Cada `.metodo()` da cadeia
// tem como pai a PropertyAccessExpression do metodo seguinte (ou `await`
// quando e o ultimo), entao so este no de cima e a cadeia inteira, na ordem.
export function chainCalls(ts, call) {
  let topo = call;
  let node = topo;
  for (let guard = 0; guard < 100; guard += 1) {
    const pai = node.parent;
    if (ts.isPropertyAccessExpression(pai) && pai.expression === node) {
      node = pai;
    } else if (ts.isCallExpression(pai) && pai.expression === node) {
      topo = pai;
      node = pai;
    } else {
      break;
    }
  }
  const chamadas = [];
  let atual = topo;
  while (ts.isCallExpression(atual) && ts.isPropertyAccessExpression(atual.expression)) {
    chamadas.push({ nome: atual.expression.name.text, no: atual });
    atual = atual.expression.expression;
  }
  return chamadas.reverse();
}

/**
 * Conta consultas de leitura sem limite num arquivo. Exportado para o teste
 * poder exercitar o criterio sem depender do repositorio inteiro.
 */
export function countUnbounded(ts, source, fileName = "arquivo.ts") {
  // setParentNodes=true e obrigatorio: chainCalls sobe pelos .parent ate o topo da cadeia.
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const achados = [];
  const visitar = (node) => {
    let medido = false;
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const chamadas = chainCalls(ts, node);
      // O topo da cadeia e o no mais externo: so ele e medido, senao cada sufixo
      // `from().select()` seria contado de novo. Comparar por posicao, nao por
      // identidade: a subida pelos `.parent` reconstroi os nos.
      const topo = chamadas[chamadas.length - 1];
      medido = Boolean(topo) && topo.no.pos === node.pos && topo.no.end === node.end;
      if (medido && chamadas.length >= 2 && chamadas[0].nome === "from") {
        const nomes = chamadas.map((c) => c.nome);
        const select = chamadas.find((c) => c.nome === "select");
        const escreve = nomes.some((n) => WRITING.has(n));
        const limita = nomes.some((n) => LIMITING.has(n));
        const conta = select ? COUNT_SELECT.test(select.no.arguments.map((a) => a.getText(file)).join(",")) : false;
        if (select && !escreve && !limita && !conta) {
          const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
          achados.push({ line: line + 1, texto: node.getText(file).replace(/\s+/gu, " ").slice(0, 120) });
        }
      }
    }
    // sempre desce: o topo de uma cadeia contem outras cadeias (aninhadas em
    // callback, por exemplo) que tambem precisam ser medidas.
    ts.forEachChild(node, visitar);
  };
  visitar(file);
  return achados;
}

export async function collect(root) {
  // typescript.js e CommonJS: o namespace do import dinamico expoe tudo em
  // `default`. Sem esse fallback `ts.isCallExpression` nao existe, a varredura
  // lanca e o guard cai no catch -- anunciando zero consultas com o repositorio
  // cheio delas (o falso zero que o implicit-any-ratchet ja teve de corrigir).
  const modulo = await import(loadTs(root));
  const ts = modulo.default ?? modulo;
  if (typeof ts.isCallExpression !== 'function') {
    throw new Error('TypeScript carregado sem a API do compilador (isCallExpression ausente).');
  }
  const porArquivo = {};
  const detalhes = [];
  for (const dir of SCAN_DIRS) {
    for (const fullPath of listFiles(root, dir)) {
      const rel = relative(root, fullPath).split(sep).join("/");
      const achados = countUnbounded(ts, readFileSync(fullPath, "utf8"), fullPath);
      if (achados.length) porArquivo[rel] = achados.length;
      for (const a of achados) detalhes.push(`${rel}:${a.line} — ${a.texto}`);
    }
  }
  return { porArquivo, detalhes };
}

function comparar(porArquivo, baseline) {
  const regressoes = [];
  for (const [arquivo, n] of Object.entries(porArquivo)) {
    const permitido = baseline[arquivo] ?? 0;
    if (n > permitido) regressoes.push(`${arquivo}: ${n} (baseline ${permitido})`);
  }
  return regressoes;
}

// Arquivo do baseline que nao existe mais: a consulta foi embora junto ou mudou de endereco.
// Quem moveu tira a linha; sem isso o baseline guarda folga para divida nova.
function sumidos(root, baseline) {
  return Object.keys(baseline).filter((arquivo) => !existsSync(join(root, arquivo)));
}

export async function runRatchet({ root = DEFAULT_ROOT, baselinePath = DEFAULT_BASELINE } = {}) {
  try {
    const { arquivos } = JSON.parse(readFileSync(baselinePath, "utf8"));
    const { porArquivo, detalhes } = await collect(root);
    const total = Object.values(porArquivo).reduce((a, b) => a + b, 0);
    const totalBaseline = Object.values(arquivos).reduce((a, b) => a + b, 0);
    console.log(`consultas sem limite: ${total} (baseline: ${totalBaseline})`);

    const regressoes = comparar(porArquivo, arquivos);
    if (regressoes.length) {
      console.error(`\nERROR: consulta sem limite nova em ${regressoes.length} arquivo(s):`);
      for (const linha of regressoes.slice(0, MAX_REPORTED)) console.error(`  ${linha}`);
      console.error("\nColoque `.limit()`/`.range()` na listagem (ou `{ count: 'exact' }` quando for contagem).");
      console.error("Se o achado for legítimo e antigo, ajuste scripts/ci/unbounded-select-baseline.json.");
      return 1;
    }

    const orfaos = sumidos(root, arquivos);
    if (orfaos.length) {
      console.error(`\nERROR: ${orfaos.length} arquivo(s) do baseline nao existem mais:`);
      for (const arquivo of orfaos.slice(0, MAX_REPORTED)) console.error(`  ${arquivo}`);
      console.error("\nRemova a linha de scripts/ci/unbounded-select-baseline.json (movido? a consulta conta no endereco novo).");
      return 1;
    }

    if (total < totalBaseline) {
      console.log(`\nGreat: ${totalBaseline - total} consulta(s) corrigida(s).`);
      console.log(`Atualize scripts/ci/unbounded-select-baseline.json para ${total} para apertar o ratchet.`);
      if (detalhes.length) console.log(`Ainda sem limite (${detalhes.length}):\n  ${detalhes.slice(0, MAX_REPORTED).join("\n  ")}`);
    }

    return 0;
  } catch (error) {
    console.error(`ERRO no unbounded-select ratchet: ${error.message}`);
    return 2;
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = await runRatchet();
}
