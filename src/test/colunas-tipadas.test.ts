/**
 * Contrato de coluna nos services que passaram a usar `from()` tipado.
 *
 * Motivação (defeito real, medido ao regenerar o `types.ts` na etapa 167):
 * `initiateHandoff` gravava `reason_text` e `priority` em `workflow_handoffs`,
 * colunas que o banco não tem. Enquanto o acesso era por `fromTable()` — um
 * `SupabaseClient` relaxado — o compilador não olhava o payload e o PostgREST
 * respondia `PGRST204` só em runtime. Com `from()` tipado a divergência vira
 * erro de compilação; este teste impede que ela volte sem ninguém notar.
 *
 * As colunas são lidas do `types.ts` gerado do banco real, que é a lista
 * autoritativa — não de uma cópia à mão.
 */
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const TYPES = readFileSync('src/integrations/supabase/types.ts', 'utf8');

/** Colunas de `Row:` da tabela, como o banco as declara. */
function colunasDa(tabela: string): Set<string> {
  const inicio = TYPES.indexOf(`\n      ${tabela}: {`);
  expect(inicio, `tabela ${tabela} ausente do types.ts`).toBeGreaterThan(-1);
  const row = TYPES.indexOf('        Row: {', inicio);
  const fim = TYPES.indexOf('\n        }', row);
  expect(row, `bloco Row de ${tabela} não encontrado`).toBeGreaterThan(inicio);
  return new Set([...TYPES.slice(row, fim).matchAll(/^ {10}([a-z0-9_]+)\??:/gm)].map((m) => m[1]));
}

const FILTROS = new Set(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'is', 'like', 'ilike', 'order', 'contains']);
const ESCRITAS = new Set(['insert', 'update', 'upsert']);

/**
 * Colunas que o código usa, por tabela: todos os filtros da cadeia, as chaves dos objetos de
 * `insert`/`update`/`upsert` (literal na chamada ou na `const` passada) e as do `select`. Por AST:
 * a regex anterior parava no primeiro `.eq()` de cada cadeia, não via `handoffs().eq(…)` e ignorava
 * o payload, que é onde o defeito original (`reason_text`, `priority`) estava.
 */
function colunasPorTabela(fonte: string): Map<string, Set<string>> {
  const arquivo = ts.createSourceFile('servico.ts', fonte, ts.ScriptTarget.Latest, true);
  const out = new Map<string, Set<string>>();
  const literal = (no: ts.Node | undefined): string | null => {
    if (!no) return null;
    if (ts.isStringLiteralLike(no)) return no.text;
    // `asColumn('x')` e casts em volta do nome.
    if (ts.isCallExpression(no)) return literal(no.arguments[0]);
    if (ts.isAsExpression(no) || ts.isParenthesizedExpression(no)) return literal(no.expression);
    return null;
  };
  const semCast = (no: ts.Expression): ts.Expression =>
    ts.isAsExpression(no) || ts.isParenthesizedExpression(no) || ts.isSatisfiesExpression(no)
      ? semCast(no.expression)
      : no;

  // Funções que só devolvem `cliente.from('tabela')` e objetos guardados em `const`.
  const atalhos = new Map<string, string>();
  const objetos = new Map<string, ts.ObjectLiteralExpression[]>();
  const tabelaDoFrom = (no: ts.Node): string | null =>
    ts.isCallExpression(no) && ts.isPropertyAccessExpression(no.expression) && no.expression.name.text === 'from'
      ? literal(no.arguments[0])
      : null;
  const mapear = (no: ts.Node): void => {
    if (ts.isVariableDeclaration(no) && ts.isIdentifier(no.name) && no.initializer) {
      const valor = semCast(no.initializer);
      if (ts.isArrowFunction(valor)) {
        const tabela = tabelaDoFrom(valor.body);
        if (tabela) atalhos.set(no.name.text, tabela);
      }
      if (ts.isObjectLiteralExpression(valor)) {
        objetos.set(no.name.text, [...(objetos.get(no.name.text) ?? []), valor]);
      }
    }
    ts.forEachChild(no, mapear);
  };
  mapear(arquivo);

  /** Tabela da cadeia a que esta chamada pertence, descendo até o `from`. */
  const tabelaDaCadeia = (no: ts.Expression): string | null => {
    let atual: ts.Expression = no;
    for (;;) {
      const tabela = tabelaDoFrom(atual);
      if (tabela) return tabela;
      if (ts.isCallExpression(atual)) {
        if (ts.isIdentifier(atual.expression)) return atalhos.get(atual.expression.text) ?? null;
        atual = atual.expression;
      } else if (ts.isPropertyAccessExpression(atual) || ts.isAsExpression(atual) || ts.isParenthesizedExpression(atual)) {
        atual = atual.expression;
      } else {
        return null;
      }
    }
  };
  const chaves = (no: ts.Expression): string[] => {
    const valor = semCast(no);
    if (ts.isArrayLiteralExpression(valor)) return valor.elements.flatMap(chaves);
    if (ts.isIdentifier(valor)) return (objetos.get(valor.text) ?? []).flatMap(chaves);
    if (!ts.isObjectLiteralExpression(valor)) return [];
    return valor.properties.flatMap((p) => {
      if (ts.isSpreadAssignment(p)) return chaves(p.expression);
      return p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? [p.name.text] : [];
    });
  };
  const visitar = (no: ts.Node): void => {
    ts.forEachChild(no, visitar);
    if (!ts.isCallExpression(no) || !ts.isPropertyAccessExpression(no.expression)) return;
    const metodo = no.expression.name.text;
    let colunas: string[] = [];
    if (FILTROS.has(metodo)) colunas = [literal(no.arguments[0])].filter((c): c is string => c !== null);
    else if (ESCRITAS.has(metodo) && no.arguments[0]) colunas = chaves(no.arguments[0]);
    else if (metodo === 'select') {
      // Só nomes simples: `*`, junções (`tabela(coluna)`) e apelidos ficam para o compilador.
      const lista = literal(no.arguments[0]) ?? '';
      if (/^[\w\s,]+$/.test(lista)) colunas = lista.split(',').map((c) => c.trim()).filter(Boolean);
    }
    if (colunas.length === 0) return;
    const tabela = tabelaDaCadeia(no.expression.expression);
    if (!tabela) return;
    const reunidas = out.get(tabela) ?? new Set<string>();
    for (const c of colunas) reunidas.add(c);
    out.set(tabela, reunidas);
  };
  visitar(arquivo);
  return out;
}

/** `tabela.coluna` citadas no código e ausentes do banco. */
function inexistentes(fonte: string, tabelas: string[]): string[] {
  const usadas = colunasPorTabela(fonte);
  return tabelas.flatMap((tabela) => {
    const reais = colunasDa(tabela);
    expect(reais.size).toBeGreaterThan(5);
    return [...(usadas.get(tabela) ?? [])].filter((c) => !reais.has(c)).map((c) => `${tabela}.${c}`);
  });
}

const CASOS: Array<{ arquivo: string; tabelas: string[] }> = [
  { arquivo: 'src/services/agentHandoffService.ts', tabelas: ['workflow_handoffs'] },
  {
    arquivo: 'src/services/workflowCheckpointService.ts',
    tabelas: ['workflow_executions', 'workflow_checkpoints'],
  },
];

describe('colunas usadas nos services tipados existem no banco', () => {
  it.each(CASOS)('$arquivo usa só colunas reais das tabelas que toca', ({ arquivo, tabelas }) => {
    const fonte = readFileSync(arquivo, 'utf8');
    const usadas = colunasPorTabela(fonte);
    for (const tabela of tabelas) {
      expect(usadas.get(tabela)?.size ?? 0, `nenhuma coluna de ${tabela} encontrada`).toBeGreaterThan(1);
    }
    const offenders = inexistentes(fonte, tabelas);
    expect(offenders, `colunas inexistentes: ${offenders.join(', ')}`).toEqual([]);
  });

  it('enxerga o payload, todos os filtros da cadeia e a cadeia que começa num atalho', () => {
    const usadas = colunasPorTabela(readFileSync('src/services/agentHandoffService.ts', 'utf8'));
    // Filtros de `handoffs()` e chaves do objeto guardado em `record`.
    for (const coluna of ['id', 'target_agent_id', 'status', 'created_at', 'source_agent_id']) {
      expect([...(usadas.get('workflow_handoffs') ?? [])]).toContain(coluna);
    }
  });

  it('detecta coluna inventada (prova negativa do guard)', () => {
    const reais = colunasDa('workflow_handoffs');
    // Os dois nomes que o código realmente gravava e o banco nunca teve.
    expect(reais.has('reason_text')).toBe(false);
    expect(reais.has('priority')).toBe(false);

    // E o guard reprova o código que os grava, nas três formas em que ele pode voltar.
    for (const fonte of [
      "const record = { id: 1, reason_text: 'x' };\ndb.from('workflow_handoffs').insert(record as never).select();",
      "db.from('workflow_handoffs').update({ status: 'ok', reason_text: r }).eq('id', id);",
      "const h = () => db.from('workflow_handoffs');\nh().select('*').eq('id', 1).order('reason_text');",
    ]) {
      expect(inexistentes(fonte, ['workflow_handoffs']), fonte).toEqual(['workflow_handoffs.reason_text']);
    }
  });
});
