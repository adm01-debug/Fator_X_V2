import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 099 do `docs/qa/04-PLANO.md` (SEC-10).
 *
 * `rag-rerank` e `rag-rerank-v2` repetiam o mesmo bloco de 6 linhas:
 * `.eq('user_id', user.id).limit(1)` **sem `order()`**. Para quem participa de mais de
 * um workspace, a chave do Cohere lida em seguida — e a conta cobrada pelo rerank —
 * era a do workspace que o Postgres devolvesse primeiro, e isso pode mudar entre dois
 * pedidos idênticos. Quando saía `undefined`, as camadas de rerank eram puladas e a
 * resposta vinha `original_order`: pior resultado, em silêncio.
 *
 * O plano é explícito sobre o atalho a evitar: só acrescentar `.order(...)` nos dois
 * arquivos deixa a lógica duplicada pronta para divergir de novo. O ganho é ter **um**
 * lugar onde workspace é decidido — o helper. Este guard trava justamente isso.
 */
const RERANKERS = ['rag-rerank', 'rag-rerank-v2'];

/** Lê um arquivo do repo pelo caminho, sem comentários. */
function lerFn2(caminho: string): string {
  const bruto = readFileSync(resolve(process.cwd(), caminho), 'utf-8');
  return bruto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

function lerFn(nome: string): string {
  const bruto = readFileSync(
    resolve(process.cwd(), `supabase/functions/${nome}/index.ts`),
    'utf-8',
  );
  return bruto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

describe('rerank — workspace resolvido num só lugar', () => {
  for (const fn of RERANKERS) {
    it(`${fn}: não resolve workspace por conta própria`, () => {
      const src = lerFn(fn);
      expect(
        src,
        `${fn} voltou a consultar workspace_members direto: resolução duplicada e sem ordem`,
      ).not.toMatch(/from\('workspace_members'\)/);
    });

    it(`${fn}: exige workspace no helper, em vez de degradar calado`, () => {
      const src = lerFn(fn);
      expect(src, `${fn} autentica sem exigir workspace`).toMatch(
        /authenticateRequest\(req,\s*{\s*requireWorkspace:\s*true\s*}\)/,
      );
      expect(src, `${fn} precisa usar o workspace do helper`).toMatch(
        /workspaceId\s*}\s*=\s*auth|workspaceId\s*\?\?\s*undefined/,
      );
    });

    it(`${fn}: mantém a ordem autenticar -> rate limit -> validar corpo`, () => {
      const src = lerFn(fn);
      const autentica = src.indexOf('authenticateRequest(req');
      const rate = src.indexOf('getRateLimitIdentifier(req, user.id)');
      const corpo = src.indexOf('parseBody(req,');
      expect(autentica).toBeGreaterThan(-1);
      expect(
        rate,
        `${fn}: o rate limit precisa do user.id, que vem da autenticação`,
      ).toBeGreaterThan(autentica);
      expect(corpo, `${fn}: corpo validado antes de autenticar`).toBeGreaterThan(rate);
    });
  }

  it('o helper onde a resolução foi centralizada é determinístico', () => {
    // Regressão que a revisão adversarial pegou: centralizar a resolução em
    // `authenticateRequest` não resolvia nada enquanto a escolha LÁ continuasse
    // arbitrária — só movia o sorteio para um lugar só. `id` é o único desempate
    // garantido: `invited_at` e `created_at` são nuláveis nesta tabela.
    const auth = lerFn2('supabase/functions/_shared/auth.ts');
    const i = auth.indexOf("from('workspace_members')");
    expect(i, 'consulta de filiação não encontrada no helper').toBeGreaterThan(-1);
    const trecho = auth.slice(i, auth.indexOf('.limit(', i));
    expect(
      trecho,
      'o helper voltou a escolher workspace sem order(): o não-determinismo só mudou de lugar',
    ).toMatch(/\.order\('id'/);
    expect(trecho).toMatch(/\.order\('invited_at'/);
  });

  it('as três camadas de rerank seguem de pé nas duas', () => {
    // O plano manda não mexer na cadeia Cohere -> modelo local -> ordem original.
    for (const fn of RERANKERS) {
      const src = lerFn(fn);
      expect(src, `${fn}: camada Cohere desapareceu`).toMatch(/cohere/i);
    }
    expect(lerFn('rag-rerank'), 'o fallback de ordem original desapareceu').toMatch(
      /original_order/,
    );
  });
});
