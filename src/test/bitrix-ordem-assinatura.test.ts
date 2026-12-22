import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 110 do `docs/qa/04-PLANO.md` (WH-ORDER-01).
 *
 * O dedupe de `bitrix24-webhook` rodava ANTES da rejeição por assinatura. Quem
 * acertasse um domínio Bitrix registrado recebia `200 {"deduped":true}` para um evento
 * já processado e `401` para um id novo — a diferença entre as duas respostas permitia
 * enumerar o que já foi processado sem conhecer o token. E a consulta ao banco
 * acontecia antes de autenticar, que é vetor de carga.
 *
 * O defeito é de ORDEM, e ordem é o que este guard trava. A function é módulo Deno e
 * não importa sob Vitest; o invariante é a posição relativa dos blocos.
 */
function lerFn(nome: string): string {
  const bruto = readFileSync(
    resolve(process.cwd(), `supabase/functions/${nome}/index.ts`),
    'utf-8',
  );
  return bruto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

describe('bitrix24-webhook — autentica antes de consultar o banco', () => {
  it('a rejeição por assinatura vem antes do dedupe', () => {
    const src = lerFn('bitrix24-webhook');
    const rejeicao = src.indexOf('if (!signatureValid)');
    // `from('bitrix24_webhook_events')` tambem aparece no helper `writeAudit`, definido
    // antes do handler — o que identifica a consulta de dedupe e o filtro por
    // `bitrix_event_id`, que so ela usa.
    const dedupe = src.indexOf("eq('bitrix_event_id'");
    expect(rejeicao, 'bloco de rejeição por assinatura não encontrado').toBeGreaterThan(-1);
    expect(dedupe, 'consulta de dedupe não encontrada').toBeGreaterThan(-1);
    expect(
      rejeicao,
      'o dedupe voltou a rodar antes da autenticação: oráculo de enumeração reaberto',
    ).toBeLessThan(dedupe);
  });

  it('a assinatura é calculada antes de ser usada, e com comparação de tempo constante', () => {
    const src = lerFn('bitrix24-webhook');
    const calculo = src.indexOf('const signatureValid = await validateSignature(');
    const uso = src.indexOf('if (!signatureValid)');
    expect(calculo).toBeGreaterThan(-1);
    expect(calculo).toBeLessThan(uso);
    // validateSignature não foi tocada e precisa continuar em tempo constante.
    expect(src, 'comparação de token deixou de ser em tempo constante').toMatch(
      /constantTimeEqual/,
    );
  });

  it('nenhuma consulta ao banco roda antes da rejeição por assinatura', () => {
    // A revisão pegou o furo da primeira versão desta PR: o dedupe tinha saído da
    // frente, mas `resolveWorkspace` — que consulta `workspace_secrets` com o domínio
    // que o chamador manda — continuava rodando antes de validar a assinatura. Ou
    // seja, a PR não entregava o que o título diz. Este caso trava o handler inteiro,
    // não só o dedupe.
    const src = lerFn('bitrix24-webhook');
    // Desde a #591 a edge e embrulhada por `handlerComTelemetria`; o handler
    // segue sendo o `async (req)` imediatamente apos o `serve(`.
    const inicioServe = src.indexOf('serve(');
    const inicioHandler = inicioServe >= 0 ? src.indexOf('async (req)', inicioServe) : -1;
    const rejeicao = src.indexOf('if (!signatureValid)');
    expect(inicioHandler).toBeGreaterThan(-1);
    expect(rejeicao).toBeGreaterThan(inicioHandler);
    const antesDaRejeicao = src.slice(inicioHandler, rejeicao);
    expect(
      antesDaRejeicao,
      'resolveWorkspace voltou a consultar workspace_secrets antes de autenticar',
    ).not.toMatch(/resolveWorkspace\(/);
    expect(
      antesDaRejeicao,
      'apareceu consulta ao banco antes da autenticação no handler',
    ).not.toMatch(/client\s*\n?\s*\.from\(|client\.from\(/);
  });

  it('as duas respostas seguem distintas (não uniformizadas)', () => {
    const src = lerFn('bitrix24-webhook');
    // O plano alerta contra "devolver sempre 200 para não dar pista": isso cegaria o
    // chamador legítimo. Fechar o oráculo é questão de ordem, não de esconder status.
    expect(src).toMatch(/deduped:\s*true/);
    expect(src).toMatch(/status:\s*401/);
  });
});
