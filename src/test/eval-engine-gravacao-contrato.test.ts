import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 097 do `docs/qa/04-PLANO.md` (SEC-10).
 *
 * Três defeitos no bloco de gravação do `eval-engine-v2`:
 *
 * 1. comentário dizia "table may not exist yet" — `eval_runs` existe (medido);
 * 2. o erro do insert era descartado (supabase-js devolve `{error}`, não lança), então
 *    recusa de RLS virava 200 "avaliado" sem linha gravada e sem log;
 * 3. o `workspace_id` vinha do corpo sem checagem de pertencimento.
 *
 * A function é módulo Deno e não importa sob Vitest; o que este guard trava é a forma
 * — e forma é exatamente o que regride aqui (o `catch {}` vazio é um atrator).
 */
function lerFn(nome: string): string {
  const bruto = readFileSync(
    resolve(process.cwd(), `supabase/functions/${nome}/index.ts`),
    'utf-8',
  );
  return bruto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

describe('eval-engine-v2 — gravação não pode falhar em silêncio', () => {
  it('o erro do insert é lido, não descartado', () => {
    const src = lerFn('eval-engine-v2');
    expect(src, 'o insert voltou a descartar o resultado').toMatch(
      /const\s*{\s*error:\s*\w+\s*}\s*=\s*await supabase\.from\('eval_runs'\)\.insert\(/,
    );
    expect(src, 'catch vazio de volta: recusa de RLS some outra vez').not.toMatch(/catch\s*{\s*}/);
  });

  it('a resposta diz se gravou', () => {
    const src = lerFn('eval-engine-v2');
    expect(src).toMatch(/let persisted = false;/);
    // `true` só no ramo sem erro do insert, e em lugar nenhum além dele: incondicional, a
    // resposta diria "gravei" justamente quando a RLS recusou.
    const erro = src.match(/const\s*{\s*error:\s*(\w+)\s*}\s*=\s*await supabase\.from\('eval_runs'\)\.insert\(/)?.[1];
    expect(erro).toBeTruthy();
    expect(src).toMatch(
      new RegExp(`if \\(${erro}\\) \\{[^{}]*\\} else \\{\\s*persisted = true;\\s*\\}`),
    );
    expect(src.match(/persisted\s*=(?!=)/g), 'há outra atribuição a persisted').toHaveLength(2);
    // E o campo precisa chegar ao chamador, não só existir.
    const resposta = src.slice(src.indexOf('return jsonResponse(req, {'));
    expect(resposta, '`persisted` não está no corpo da resposta').toMatch(/persisted,/);
  });

  it('a autorização usa a MESMA definição da RLS, e vem antes de gravar', () => {
    const src = lerFn('eval-engine-v2');
    // Tolera a quebra de linha que o prettier põe entre `rpc(` e o nome da função.
    const checagem = src.search(/\.rpc\(\s*'get_user_workspace_ids'/);
    const insert = src.indexOf("from('eval_runs').insert(");
    expect(
      checagem,
      'o portão voltou a usar uma definição própria: get_user_workspace_ids é workspace_members UNION workspaces.owner_id, e é o que a policy eval_runs_member_insert usa',
    ).toBeGreaterThan(-1);
    expect(insert).toBeGreaterThan(-1);
    expect(checagem, 'a checagem tem de vir ANTES do insert').toBeLessThan(insert);
    expect(src, 'sem 403 o chamador não sabe que foi recusado').toMatch(/403\)/);

    // Regressão que a revisão adversarial pegou: `validateWorkspaceMembership` olha só
    // `workspace_members`, então é MAIS ESTREITO que a RLS — dono de workspace sem
    // linha de membership passa pela policy e tomaria 403 aqui.
    expect(
      src,
      'validateWorkspaceMembership de volta: nega para dono de workspace que a RLS aceita',
    ).not.toMatch(/validateWorkspaceMembership/);

    // Falha de leitura do portão não pode virar 403 ("não é seu") nem liberar.
    expect(src, 'falha ao resolver workspaces precisa falhar fechado, com status próprio').toMatch(
      /503\)/,
    );
  });

  it('o workspace_id segue opcional no schema (não foi removido)', () => {
    const src = lerFn('eval-engine-v2');
    // O plano é explícito: o campo é legítimo, o que faltava era provar que é do dono.
    expect(src).toMatch(/workspace_id:\s*z\.string\(\)\.uuid\(\)\.optional\(\)/);
  });
});
