/**
 * Toda coluna que uma edge grava precisa existir em `types.ts` (gerado do banco).
 *
 * O PostgREST recusa o insert inteiro quando uma chave não existe, e quase todo registro das edges
 * só faz `console.error`: `agent-invoke` perdeu o trace de cada atendimento por mandar `model`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/** Já corrigidas em PR aberta de outro autor. Ao entrar, apague a linha; não acrescente novas. */
const PENDENTES = new Set(['workflow-engine-v2/index.ts workflow_runs']);

const RAIZ = 'supabase/functions';
const ESCRITAS = new Set(['insert', 'update', 'upsert']);

function analisar(caminho: string) {
  return ts.createSourceFile(caminho, readFileSync(caminho, 'utf8'), ts.ScriptTarget.Latest, true);
}

function nome(no: ts.PropertyName | undefined): string | undefined {
  return no && (ts.isIdentifier(no) || ts.isStringLiteral(no)) ? no.text : undefined;
}

/** `Tables.<tabela>.Row` de types.ts. */
function colunasPorTabela(): Map<string, Set<string>> {
  const tabelas = new Map<string, Set<string>>();
  const membros = (no: ts.TypeNode | undefined) =>
    no && ts.isTypeLiteralNode(no) ? no.members.filter(ts.isPropertySignature) : [];
  const visitar = (no: ts.Node): void => {
    if (ts.isPropertySignature(no) && nome(no.name) === 'Tables') {
      for (const tabela of membros(no.type)) {
        const row = membros(tabela.type).find((m) => nome(m.name) === 'Row');
        const colunas = membros(row?.type).flatMap((m) => nome(m.name) ?? []);
        const chave = nome(tabela.name);
        if (chave && colunas.length > 0) tabelas.set(chave, new Set(colunas));
      }
      return;
    }
    ts.forEachChild(no, visitar);
  };
  visitar(analisar('src/integrations/supabase/types.ts'));
  return tabelas;
}

function arquivos(dir: string): string[] {
  return readdirSync(dir).flatMap((item) => {
    const caminho = join(dir, item);
    if (statSync(caminho).isDirectory()) return arquivos(caminho);
    return item.endsWith('.ts') && !/test/.test(caminho) ? [caminho] : [];
  });
}

/** Gravações com a tabela e o objeto escritos no próprio código, com ou sem array em volta. */
function escritas(caminho: string): Array<{ op: string; tabela: string; colunas: string[] }> {
  const achadas: Array<{ op: string; tabela: string; colunas: string[] }> = [];
  const visitar = (no: ts.Node): void => {
    ts.forEachChild(no, visitar);
    if (!ts.isCallExpression(no) || !ts.isPropertyAccessExpression(no.expression)) return;
    if (!ESCRITAS.has(no.expression.name.text)) return;
    let origem: ts.Expression = no.expression.expression;
    while (ts.isParenthesizedExpression(origem) || ts.isAsExpression(origem))
      origem = origem.expression;
    if (!ts.isCallExpression(origem) || !ts.isPropertyAccessExpression(origem.expression)) return;
    const tabela = origem.arguments[0];
    if (origem.expression.name.text !== 'from' || !tabela || !ts.isStringLiteral(tabela)) return;
    let valor: ts.Expression | undefined = no.arguments[0];
    if (valor && ts.isArrayLiteralExpression(valor)) valor = valor.elements[0];
    if (!valor || !ts.isObjectLiteralExpression(valor)) return;
    achadas.push({
      op: no.expression.name.text,
      tabela: tabela.text,
      colunas: valor.properties.flatMap((p) => nome(p.name) ?? []),
    });
  };
  visitar(analisar(caminho));
  return achadas;
}

describe('edge só grava coluna que existe', () => {
  const tabelas = colunasPorTabela();
  const todas = arquivos(RAIZ).flatMap((caminho) =>
    escritas(caminho).map((e) => ({ ...e, arquivo: caminho.slice(RAIZ.length + 1) })),
  );

  it('lê o schema e as gravações (o teste não passa por estar vazio)', () => {
    expect(tabelas.size).toBeGreaterThan(150);
    expect(todas.length).toBeGreaterThan(60);
  });

  it('nenhuma gravação usa coluna inexistente', () => {
    const erradas = todas.flatMap(({ arquivo, tabela, colunas }) => {
      const existentes = tabelas.get(tabela);
      if (!existentes || PENDENTES.has(`${arquivo} ${tabela}`)) return [];
      const fora = colunas.filter((c) => !existentes.has(c));
      return fora.length > 0 ? [`${arquivo} ${tabela}: ${fora.join(', ')}`] : [];
    });
    expect(erradas).toEqual([]);
  });

  it('todo webhook gravado leva o workspace, que é obrigatório no banco', () => {
    // UPDATE muda o status de uma linha que já nasceu com o workspace.
    const webhooks = todas.filter((e) => e.tabela === 'webhook_events' && e.op !== 'update');
    expect(webhooks.length).toBeGreaterThan(1);
    expect(webhooks.filter((e) => !e.colunas.includes('workspace_id'))).toEqual([]);
  });
});
