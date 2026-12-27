import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  aiCostUsd,
  registrarConsumoLlm,
  type AiUsage,
} from '../../supabase/functions/_shared/ai-provider';

const RAIZ = process.cwd();
const SHARED = readFileSync(join(RAIZ, 'supabase/functions/_shared/ai-provider.ts'), 'utf8');

/** Edges que chamam o provedor de IA direto (não pelo llm-gateway) e têm workspace em mãos. */
const INSTRUMENTADAS = [
  'crm-enrich',
  'skill-classify-llm',
  'skill-describe-llm',
  'visual-search',
  'voice-transcribe',
  'voice-synthesize',
  'image-analysis',
  'rag-embed-v2',
];

/** Toda edge que chama `registrarConsumoLlm`: edge nova entra na conferência sozinha. */
const QUE_REGISTRAM = readdirSync(join(RAIZ, 'supabase/functions'))
  .filter((nome) => !nome.startsWith('_') && existsSync(join(RAIZ, 'supabase/functions', nome, 'index.ts')))
  .filter((nome) => fonte(nome).includes('registrarConsumoLlm('));

function fonte(edge: string): string {
  return readFileSync(join(RAIZ, 'supabase/functions', edge, 'index.ts'), 'utf8');
}

/**
 * O que falta em cada chamada de `registrarConsumoLlm(supabase, ctx, model, usage)`. Lido dos
 * argumentos da chamada: procurar `workspaceId:` no arquivo aceitava a assinatura de uma função
 * (`workspaceId: string`) como prova de que o registro recebia o workspace.
 */
function faltasNoRegistro(src: string): string[] {
  const arquivo = ts.createSourceFile('edge.ts', src, ts.ScriptTarget.Latest, true);
  const faltas: string[] = [];
  /** O contexto escrito na chamada, ou na `const` que ela recebe. */
  const objetoDe = (no: ts.Expression | undefined): ts.ObjectLiteralExpression | undefined => {
    if (!no) return undefined;
    if (ts.isObjectLiteralExpression(no)) return no;
    let achado: ts.ObjectLiteralExpression | undefined;
    const procurar = (d: ts.Node): void => {
      if (ts.isVariableDeclaration(d) && d.name.getText(arquivo) === no.getText(arquivo)) {
        if (d.initializer && ts.isObjectLiteralExpression(d.initializer)) achado = d.initializer;
      }
      ts.forEachChild(d, procurar);
    };
    procurar(arquivo);
    return achado;
  };
  const visitar = (no: ts.Node): void => {
    ts.forEachChild(no, visitar);
    if (!ts.isCallExpression(no) || no.expression.getText(arquivo) !== 'registrarConsumoLlm') return;
    const linha = arquivo.getLineAndCharacterOfPosition(no.getStart(arquivo)).line + 1;
    const [, ctx, , usage] = no.arguments;
    const workspace = objetoDe(ctx)?.properties.find((p) => p.name?.getText(arquivo) === 'workspaceId');
    const valor = workspace && ts.isPropertyAssignment(workspace) ? workspace.initializer.getText(arquivo) : null;
    if (!workspace || valor === 'null' || valor === 'undefined' || valor === "''") {
      faltas.push(`linha ${linha}: sem workspaceId`);
    }
    if (!usage || !/usage|prompt_tokens/i.test(usage.getText(arquivo))) faltas.push(`linha ${linha}: sem usage da resposta`);
  };
  visitar(arquivo);
  return faltas;
}

describe('gravação de consumo no caminho do ai-provider (etapa 126)', () => {
  it('o módulo compartilhado expõe a gravação', () => {
    expect(SHARED).toContain('export async function registrarConsumoLlm');
  });

  it.each(INSTRUMENTADAS)('%s grava o consumo da chamada paga', (edge) => {
    const src = fonte(edge);
    expect(src).toContain('registrarConsumoLlm(');
    // O consumo vem da própria resposta da API, não de estimativa por tamanho de texto.
    expect(src).toMatch(/\.usage/);
  });

  it.each(QUE_REGISTRAM)('%s passa o workspace e o usage ao registro', (edge) => {
    // Sem workspace o relatório por inquilino não existe; o registro é no-op.
    expect(faltasNoRegistro(fonte(edge))).toEqual([]);
  });

  it('as edges da lista estão entre as que registram, e o guard enxerga o que falta', () => {
    expect(QUE_REGISTRAM).toEqual(expect.arrayContaining(INSTRUMENTADAS));
    const assinatura = 'async function f(c: { workspaceId: string }) { const u = r.usage; ';
    expect(faltasNoRegistro(`${assinatura} await registrarConsumoLlm(db, { caller: 'x' }, M, 120); }`)).toEqual([
      'linha 1: sem workspaceId',
      'linha 1: sem usage da resposta',
    ]);
    expect(faltasNoRegistro('registrarConsumoLlm(db, { workspaceId: null }, M, r.usage)')).toHaveLength(1);
    expect(faltasNoRegistro('registrarConsumoLlm(db, { caller, workspaceId }, M, r?.usage)')).toEqual([]);
  });

  /** Roda o registro real contra um banco de mentira e devolve o que ele gravou. */
  async function gravado(ctx: { caller: string; workspaceId?: string | null }, model: string, usage: AiUsage | null) {
    const linhas: { tabela: string; linha: Record<string, unknown> }[] = [];
    const banco = {
      from: (tabela: string) => ({
        insert: async (linha: Record<string, unknown>) => {
          linhas.push({ tabela, linha });
          return { error: null };
        },
      }),
    };
    await registrarConsumoLlm(banco, ctx, model, usage);
    return linhas;
  }
  const USO = { prompt_tokens: 1_000_000, completion_tokens: 0, total_tokens: 1_000_000 };

  it('não grava quando falta workspace ou usage', async () => {
    // Guardado no módulo: um edge que esqueça o contexto gravaria lixo sem chave de RLS.
    expect(await gravado({ caller: 'x', workspaceId: null }, 'deepseek-flash', USO)).toEqual([]);
    expect(await gravado({ caller: 'x' }, 'deepseek-flash', USO)).toEqual([]);
    expect(await gravado({ caller: 'x', workspaceId: 'w1' }, 'deepseek-flash', null)).toEqual([]);
  });

  it('modelo da tabela leva o preço dela; o desconhecido leva a marca de sem preço', async () => {
    const [conhecido] = await gravado({ caller: 'x', workspaceId: 'w1' }, 'deepseek-flash', USO);
    expect(conhecido.tabela).toBe('usage_records');
    expect(conhecido.linha).toMatchObject({ workspace_id: 'w1', tokens: 1_000_000 });
    expect(conhecido.linha.cost_usd).toBe(aiCostUsd('deepseek-flash', 1_000_000, 0));
    expect(conhecido.linha.cost_usd).toBeGreaterThan(0);
    expect(conhecido.linha.metadata).not.toHaveProperty('sem_preco');

    // Zero sozinho seria lido como "de graça": quem diz que o custo é desconhecido é a marca.
    const [desconhecido] = await gravado({ caller: 'x', workspaceId: 'w1' }, 'modelo-que-nao-existe', USO);
    expect(aiCostUsd('modelo-que-nao-existe', 1, 1)).toBeNull();
    expect(desconhecido.linha.tokens).toBe(1_000_000);
    expect(desconhecido.linha.metadata).toMatchObject({ sem_preco: true });
  });
});
