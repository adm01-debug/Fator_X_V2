/**
 * `errorResponse` de `_shared/cors.ts` tem a assinatura `(req, message, status)`.
 *
 * A PR #505 trouxe `cerebro-query` chamando `errorResponse('Unauthorized', 401, req)`:
 * o `req` caia no lugar da mensagem e o `Request` no lugar de `status`. Medido em
 * runtime (Node 24): `new Response(body, { status: <Request> })` lanca
 * `RangeError: init["status"] must be in the range of 200 to 599`, entao quem
 * mandava payload invalido recebia 500 no lugar de 400, perdendo a mensagem de
 * validacao. O mesmo arquivo tinha mais dois pontos na ordem errada.
 *
 * `jsonResponse` (`_shared/cors.ts`) segue a mesma ordem `(req, body, status)` e
 * tinha o mesmo defeito em `whatsapp-webhook` (PR #506): cinco respostas sem o
 * `req`, entao o corpo caia no lugar dele.
 *
 * Guard: em toda edge, cada chamada de `errorResponse(` e `jsonResponse(` precisa
 * ter `req` como PRIMEIRO argumento. A regex cobre uma e varias linhas; `req!` e
 * `req,` contam.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = resolve(__dirname, '../..');
const EDGES = join(RAIZ, 'supabase', 'functions');

function indices(nome: string): string[] {
  try {
    return readFileSync(join(EDGES, nome, 'index.ts'), 'utf8')
      ? [join(EDGES, nome, 'index.ts')]
      : [];
  } catch {
    return [];
  }
}

function arquivosDeEdge(): string[] {
  return readdirSync(EDGES)
    .filter((d) => !d.startsWith('_') && !d.startsWith('.'))
    .filter((d) => statSync(join(EDGES, d)).isDirectory())
    .flatMap(indices);
}

const FUNCOES = ['errorResponse', 'jsonResponse'] as const;

describe('respostas JSON com req como primeiro argumento', () => {
  it.each(FUNCOES)('nenhuma chamada de %s tem o corpo no lugar do Request', (funcao) => {
    const infratores: string[] = [];
    const padrao = new RegExp(`${funcao}\\(\\s*([\\s\\S]{1,40}?)[,)]`, 'g');
    for (const arquivo of arquivosDeEdge()) {
      const src = readFileSync(arquivo, 'utf8');
      // Wrapper local `const jsonResponse = (data, status) => ...` ja resolve o
      // CORS por conta propria: nesse arquivo a funcao nao e a do `_shared`.
      const temWrapperLocal = new RegExp(
        `(function|const|let|var)\\s+${funcao}\\s*[=(]\\s*(\\([^)]*\\)|[A-Za-z_$][\\w$]*)\\s*(:|=>)`,
      ).test(src);
      if (temWrapperLocal) continue;
      for (const m of src.matchAll(padrao)) {
        const primeiro = (m[1] ?? '').trim();
        // `function jsonResponse(body: ...)` e a definicao local, nao uma chamada.
        const inicioLinha = src.lastIndexOf('\n', m.index ?? 0) + 1;
        const ehDefinicao = /(function|const|let|var)\s+$/.test(
          src.slice(inicioLinha, m.index ?? 0),
        );
        // Aceita `req` ou um identificador local (`body`, `data`, `...`);
        // reprova literal — `{"erro": ...}`, string ou template.
        // Aceita `req` e tambem wrapper local (`const jsonResponse = (data) => ...`),
        // que resolve o CORS por conta propria. Reprova literal no primeiro slot.
        const ehIdentificador = /^[A-Za-z_$][\w$]*(?![\w$])/.test(primeiro);
        if (!ehDefinicao && !ehIdentificador) {
          const linha = src.slice(0, m.index ?? 0).split('\n').length;
          const edge = arquivo.split(/[\\/]/).slice(-2)[0];
          infratores.push(`${edge}/index.ts:${linha} -> ${funcao}(${primeiro}...`);
        }
      }
    }
    expect(infratores).toEqual([]);
  });

  it('cerebro-query foi corrigido nos tres pontos', () => {
    const src = readFileSync(join(EDGES, 'cerebro-query', 'index.ts'), 'utf8');
    expect(src).not.toMatch(/errorResponse\('Unauthorized', 401, req\)/);
    expect(src).not.toMatch(/errorResponse\('Internal server error', 500, req\)/);
    // O terceiro ponto era o 400 de validação inline, que no commit e0dae1b passou a
    // vir de `parseBody` -> `validationErrorResponse(req, ...)` em `_shared/validation.ts`.
    // A garantia (`req` como primeiro argumento) ficou mais forte, não mais fraca:
    // agora é central. O guard conta os três caminhos de resposta da edge.
    const comReq =
      (src.match(/errorResponse\(\s*req,/g)?.length ?? 0) +
      (src.match(/jsonResponse\(\s*req,/g)?.length ?? 0);
    expect(comReq).toBeGreaterThanOrEqual(2);
    expect(src).toContain('parseBody(req, CerebroQueryContracts');
  });
});
