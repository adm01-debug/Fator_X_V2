import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import tabelas from './fixtures/tabelas-com-inquilino.json';

/**
 * Guard: `.insert()`/`.upsert()` numa tabela com inquilino tem de mandar o que a policy de
 * INSERT exige (`workspace_id`, `user_id`). Sem isso a RLS recusa a linha, e com `user_id` de
 * fora só o admin do workspace consegue gravar — o defeito que apareceu em 57 telas e serviços.
 *
 * `fixtures/tabelas-com-inquilino.json` retrata as policies de INSERT de produção em 27/12/2026.
 * Tabela que não está lá não tem policy de INSERT para o usuário logado (ex.: `audit_log`): o
 * insert do navegador é sempre recusado. Tabela nova entra no arquivo junto com a migration.
 *
 * Para corrigir uma acusação: `...(await carimboDoInquilino(workspaceDoPai))` ou
 * `...(await carimboDoPai('tabela_pai', id))`.
 */
const RAIZ = join(process.cwd(), 'src');
const REGRAS = new Map(tabelas.map((t) => [t.tabela, t]));

/** `arquivo|tabela` → por que a gravação está certa mesmo sem o guard enxergar. */
const EXCECOES: Record<string, string> = {
  'src/stores/agentBuilderStore.ts|agents':
    'a linha vem de agentToDbRow(agente, user.id), de outro arquivo, que põe user_id e workspace_id',
};

type Campo = 'workspace_id' | 'user_id';
interface Acusacao {
  chave: string;
  linha: number;
  motivo: string;
}

const semCasca = (no: ts.Expression): ts.Expression => {
  if (
    ts.isParenthesizedExpression(no) || ts.isAsExpression(no) || ts.isAwaitExpression(no) ||
    ts.isNonNullExpression(no) || ts.isSatisfiesExpression(no)
  ) return semCasca(no.expression);
  return no;
};

function analisar(arquivo: string, codigo: string): Acusacao[] {
  const fonte = ts.createSourceFile(arquivo, codigo, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const acusacoes: Acusacao[] = [];

  /** Declaração do nome visível a partir de `no` (variável, parâmetro, função ou desestruturação). */
  function declaracao(nome: string, no: ts.Node): ts.Node | undefined {
    for (let escopo: ts.Node | undefined = no.parent; escopo; escopo = escopo.parent) {
      if (ts.isFunctionLike(escopo)) {
        for (const p of escopo.parameters) {
          if (ts.isIdentifier(p.name) && p.name.text === nome) return p;
          if (ts.isObjectBindingPattern(p.name)) {
            const e = p.name.elements.find((el) => ts.isIdentifier(el.name) && el.name.text === nome);
            if (e) return e;
          }
        }
      }
      if (!ts.isBlock(escopo) && !ts.isSourceFile(escopo) && !ts.isCaseClause(escopo)) continue;
      for (const s of escopo.statements) {
        if (ts.isFunctionDeclaration(s) && s.name?.text === nome) return s;
        if (!ts.isVariableStatement(s)) continue;
        for (const d of s.declarationList.declarations) {
          if (ts.isIdentifier(d.name) && d.name.text === nome) return d;
          if (ts.isObjectBindingPattern(d.name)) {
            const e = d.name.elements.find((el) => ts.isIdentifier(el.name) && el.name.text === nome);
            if (e) return e;
          }
        }
      }
    }
    return undefined;
  }

  /** Campos citados num tipo, seguindo as interfaces e aliases do próprio arquivo. */
  function doTipo(tipo: ts.Node | undefined, visto = new Set<string>()): Set<Campo> {
    const campos = new Set<Campo>();
    if (!tipo) return campos;
    const visitar = (n: ts.Node) => {
      if (ts.isPropertySignature(n) && (n.name.getText() === 'workspace_id' || n.name.getText() === 'user_id'))
        campos.add(n.name.getText() as Campo);
      if (ts.isTypeReferenceNode(n) && ts.isIdentifier(n.typeName) && !visto.has(n.typeName.text)) {
        const nome = n.typeName.text;
        visto.add(nome);
        if (nome === 'CarimboDoInquilino') campos.add('workspace_id').add('user_id');
        for (const s of fonte.statements)
          if ((ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s)) && s.name.text === nome)
            doTipo(s, visto).forEach((c) => campos.add(c));
      }
      n.forEachChild(visitar);
    };
    visitar(tipo);
    // `Omit<Linha, 'user_id'>` e parecidos: o que foi tirado do tipo não vem.
    for (const [, tirado] of tipo.getText().matchAll(/'(workspace_id|user_id)'/g))
      campos.delete(tirado as Campo);
    return campos;
  }

  const juntar = (...cs: Set<Campo>[]) => new Set(cs.flatMap((c) => [...c]));
  const comuns = (cs: Set<Campo>[]) =>
    cs.length === 0 ? new Set<Campo>() : cs.reduce((a, b) => new Set([...a].filter((c) => b.has(c))));

  function daFuncao(f: ts.Node, visto: Set<ts.Node>): Set<Campo> {
    const corpo = (f as ts.FunctionLikeDeclaration).body;
    if (!corpo) return new Set();
    if (!ts.isBlock(corpo)) return campos(corpo as ts.Expression, visto);
    const retornos: Set<Campo>[] = [];
    const visitar = (n: ts.Node) => {
      if (n !== f && ts.isFunctionLike(n)) return;
      if (ts.isReturnStatement(n) && n.expression) retornos.push(campos(n.expression, visto));
      n.forEachChild(visitar);
    };
    corpo.forEachChild(visitar);
    return comuns(retornos);
  }

  /** Colunas de inquilino que a expressão garante em toda linha gravada. */
  function campos(expr: ts.Expression, visto: Set<ts.Node> = new Set()): Set<Campo> {
    const no = semCasca(expr);
    if (visto.has(no)) return new Set();
    visto.add(no);
    const achados = lerCampos(no, visto);
    visto.delete(no); // só barra ciclo: a mesma variável pode aparecer em dois ramos
    return achados;
  }

  function lerCampos(no: ts.Expression, visto: Set<ts.Node>): Set<Campo> {
    if (ts.isObjectLiteralExpression(no)) {
      return juntar(
        ...no.properties.map((p) => {
          if (ts.isSpreadAssignment(p)) return campos(p.expression, visto);
          const nome = p.name?.getText().replace(/['"]/g, '');
          return new Set<Campo>(nome === 'workspace_id' || nome === 'user_id' ? [nome] : []);
        }),
      );
    }
    if (ts.isArrayLiteralExpression(no))
      return comuns(no.elements.map((e) => campos(ts.isSpreadElement(e) ? e.expression : e, visto)));
    if (ts.isConditionalExpression(no))
      return comuns([campos(no.whenTrue, visto), campos(no.whenFalse, visto)]);
    if (ts.isBinaryExpression(no) && /^(\?\?|\|\|)$/.test(no.operatorToken.getText()))
      return comuns([campos(no.left, visto), campos(no.right, visto)]);
    if (ts.isIdentifier(no)) return doNome(no, visto);
    if (ts.isCallExpression(no)) return daChamada(no, visto);
    return new Set();
  }

  function doNome(id: ts.Identifier, visto: Set<ts.Node>): Set<Campo> {
    const d = declaracao(id.text, id);
    if (!d) return new Set();
    if (ts.isParameter(d)) return doTipo(d.type);
    if (ts.isBindingElement(d)) {
      // `const { x, ...resto } = input`: o resto leva o que o tipo de `input` tem e não foi tirado.
      const padrao = d.parent as ts.ObjectBindingPattern;
      const dono = padrao.parent;
      if (!d.dotDotDotToken) return new Set();
      const origem = ts.isVariableDeclaration(dono) && dono.initializer
        ? campos(dono.initializer, visto)
        : doTipo((dono as ts.ParameterDeclaration).type);
      const tirados = padrao.elements.filter((e) => e !== d).map((e) => (e.propertyName ?? e.name).getText());
      return new Set([...origem].filter((c) => !tirados.includes(c)));
    }
    if (!ts.isVariableDeclaration(d)) return new Set();
    let achados = juntar(doTipo(d.type), d.initializer ? campos(d.initializer, visto) : new Set());
    // `linhas.push({...})` e `linha.user_id = ...` depois da declaração.
    const empurrados: Set<Campo>[] = [];
    const visitar = (n: ts.Node) => {
      if (
        ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) &&
        n.expression.name.text === 'push' && n.expression.expression.getText() === id.text
      ) empurrados.push(...n.arguments.map((a) => campos(a as ts.Expression, visto)));
      n.forEachChild(visitar);
    };
    d.parent.parent.parent?.forEachChild(visitar);
    if (empurrados.length > 0) achados = juntar(achados, comuns(empurrados));
    return achados;
  }

  function daChamada(no: ts.CallExpression, visto: Set<ts.Node>): Set<Campo> {
    const alvo = no.expression;
    if (ts.isIdentifier(alvo)) {
      if (/^carimboDo(Inquilino|Pai)$/.test(alvo.text)) return new Set<Campo>(['workspace_id', 'user_id']);
      if (alvo.text === 'asJson' && no.arguments[0]) return campos(no.arguments[0], visto);
      const d = declaracao(alvo.text, alvo);
      if (d && ts.isFunctionDeclaration(d)) return juntar(doTipo(d.type), daFuncao(d, visto));
      if (d && ts.isVariableDeclaration(d) && d.initializer && ts.isArrowFunction(d.initializer))
        return daFuncao(d.initializer, visto);
      return new Set();
    }
    if (ts.isPropertyAccessExpression(alvo)) {
      const metodo = alvo.name.text;
      const [f] = no.arguments;
      if ((metodo === 'map' || metodo === 'flatMap') && f) {
        if (ts.isArrowFunction(f) || ts.isFunctionExpression(f)) {
          const p = f.parameters[0]?.name.getText();
          const proprios = daFuncao(f, visto);
          // `linhas.map((l) => ({ ...l, user_id }))` preserva o que a linha já tinha.
          return p && new RegExp(`\\.\\.\\.${p}\\b`).test(f.body.getText())
            ? juntar(proprios, campos(alvo.expression, visto))
            : proprios;
        }
        const d = ts.isIdentifier(f) ? declaracao(f.text, f) : undefined;
        return d && ts.isFunctionDeclaration(d) ? daFuncao(d, visto) : new Set();
      }
      if (['slice', 'filter', 'concat'].includes(metodo)) return campos(alvo.expression, visto);
    }
    return new Set();
  }

  /** Nome da tabela na cadeia `.from('x')` / `fromTable('x')`; `null` = nome dinâmico. */
  function tabelaDe(no: ts.Expression): string | null | undefined {
    for (let n = semCasca(no); ; ) {
      if (ts.isCallExpression(n)) {
        const nome = ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : n.expression.getText();
        if (nome === 'from' || nome === 'fromTable') {
          const arg = n.arguments[0] && semCasca(n.arguments[0]);
          if (arg && ts.isStringLiteralLike(arg)) return arg.text;
          const d = arg && ts.isIdentifier(arg) ? declaracao(arg.text, arg) : undefined;
          const valor = d && ts.isVariableDeclaration(d) && d.initializer ? semCasca(d.initializer) : undefined;
          return valor && ts.isStringLiteralLike(valor) ? valor.text : null;
        }
        n = semCasca(n.expression);
      } else if (ts.isPropertyAccessExpression(n)) n = semCasca(n.expression);
      else return undefined;
    }
  }

  const visitar = (n: ts.Node) => {
    n.forEachChild(visitar);
    if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression)) return;
    if (!/^(insert|upsert)$/.test(n.expression.name.text) || !n.arguments[0]) return;
    const tabela = tabelaDe(n.expression.expression);
    if (tabela === undefined) return;
    const linha = fonte.getLineAndCharacterOfPosition(n.expression.name.getStart()).line + 1;
    const acusar = (motivo: string) =>
      acusacoes.push({ chave: `${arquivo}|${tabela ?? 'dinâmica'}`, linha, motivo });
    if (tabela === null) return acusar('tabela dinâmica: o guard não sabe o que ela exige');
    const regra = REGRAS.get(tabela);
    if (!regra) return acusar('tabela sem policy de INSERT para o usuário logado (ou fora da lista)');
    const tem = campos(n.arguments[0]);
    const falta = [
      regra.exige_workspace && !tem.has('workspace_id') && 'workspace_id',
      regra.exige_user && !tem.has('user_id') && 'user_id',
    ].filter(Boolean);
    if (falta.length > 0) acusar(`falta ${falta.join(' e ')}`);
  };
  visitar(fonte);
  return acusacoes;
}

function arquivos(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((e) => {
    const caminho = join(pasta, e.name);
    if (e.isDirectory()) return /^(test|__tests__|integrations)$/.test(e.name) ? [] : arquivos(caminho);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [caminho] : [];
  });
}

describe('grava com inquilino', () => {
  const lidos = arquivos(RAIZ)
    .map((a) => [relative(process.cwd(), a), readFileSync(a, 'utf8')] as const)
    .filter(([, codigo]) => /\.(insert|upsert)\(/.test(codigo));

  it('toda gravação do front leva o que a policy de INSERT exige', () => {
    // Piso: hoje são mais de 80 arquivos com insert. Muito menos que isso é varredura quebrada.
    expect(lidos.length).toBeGreaterThan(60);
    const acusacoes = lidos
      .flatMap(([arquivo, codigo]) => analisar(arquivo, codigo))
      .filter((a) => !EXCECOES[a.chave]);
    expect(acusacoes.map((a) => `${a.chave} (linha ${a.linha}): ${a.motivo}`)).toEqual([]);
  });

  it('toda exceção ainda corresponde a uma gravação que o guard acusa', () => {
    const chaves = new Set(lidos.flatMap(([a, c]) => analisar(a, c)).map((x) => x.chave));
    expect(Object.keys(EXCECOES).filter((e) => !chaves.has(e))).toEqual([]);
  });

  it.each([
    ['sem nada', `db.from('budgets').insert({ name })`, 'falta workspace_id e user_id'],
    ['só workspace', `db.from('budgets').insert({ workspace_id: ws, name })`, 'falta user_id'],
    ['objeto montado antes', `const linha = { name, workspace_id: ws }; db.from('budgets').upsert(linha as never)`, 'falta user_id'],
    ['lista em que uma linha não leva', `db.from('budgets').insert([{ workspace_id, user_id }, { name }])`, 'falta workspace_id e user_id'],
    ['push sem dono', `const l = []; l.push({ workspace_id: ws }); db.from('budgets').insert(l)`, 'falta user_id'],
    ['filtro não conta como coluna gravada', `db.from('budgets').insert({ name }).eq('workspace_id', ws).eq('user_id', u)`, 'falta workspace_id e user_id'],
    ['tabela sem policy', `db.from('audit_log').insert({ workspace_id, user_id })`, 'sem policy'],
  ])('acusa: %s', (_caso, corpo, motivo) => {
    const achados = analisar('exemplo.ts', `async function f() { ${corpo} }`);
    expect(achados).toHaveLength(1);
    expect(achados[0].motivo).toContain(motivo);
  });

  it.each([
    ['carimbo', `db.from('budgets').insert({ ...(await carimboDoInquilino(ws)), name })`],
    ['carimbo do pai', `const c = await carimboDoPai('agents', id); db.from('budgets').insert({ name, ...c })`],
    ['campos escritos', `db.from('budgets').insert([{ workspace_id: ws, user_id: u.id, name }])`],
    ['map que completa as linhas', `const l = [{ workspace_id: ws }]; db.from('budgets').insert(l.map((x) => ({ ...x, user_id })))`],
    ['sem inquilino a exigir', `db.from('trace_events').insert({ session_trace_id })`],
  ])('aceita: %s', (_caso, corpo) => {
    expect(analisar('exemplo.ts', `async function f() { ${corpo} }`)).toEqual([]);
  });
});
