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
    expect(src).toMatch(/persisted = true;/);
    // E o campo precisa chegar ao chamador, não só existir.
    const resposta = src.slice(src.indexOf('return jsonResponse(req, {'));
    expect(resposta, '`persisted` não está no corpo da resposta').toMatch(/persisted,/);
  });

  it('a filiação ao workspace do corpo é conferida antes de gravar', () => {
    const src = lerFn('eval-engine-v2');
    const checagem = src.indexOf(
      'validateWorkspaceMembership(supabaseAdmin, user.id, workspace_id)',
    );
    const insert = src.indexOf("from('eval_runs').insert(");
    expect(
      checagem,
      'sem checagem de filiação: volta a responder 200 para workspace alheio',
    ).toBeGreaterThan(-1);
    expect(insert).toBeGreaterThan(-1);
    expect(checagem, 'a checagem tem de vir ANTES do insert').toBeLessThan(insert);
    expect(src, 'sem 403 o chamador não sabe que foi recusado').toMatch(/403\)/);
  });

  it('o workspace_id segue opcional no schema (não foi removido)', () => {
    const src = lerFn('eval-engine-v2');
    // O plano é explícito: o campo é legítimo, o que faltava era provar que é do dono.
    expect(src).toMatch(/workspace_id:\s*z\.string\(\)\.uuid\(\)\.optional\(\)/);
  });
});
