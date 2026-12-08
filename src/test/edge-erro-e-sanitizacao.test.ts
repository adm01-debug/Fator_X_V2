/**
 * Guard dos alertas CodeQL de sanitizacao em edge:
 *  - js/incomplete-multi-character-sanitization: uma passada de `replace(/<[^>]+>/g, '')`
 *    deixa tag para tras quando o aninhamento RECRIA outra (`<scr<script>ipt>`). O
 *    `removerTags` da main repete ate estabilizar por isso.
 *  - js/stack-trace-exposure: 5xx nunca devolve a mensagem crua do provider.
 *
 * Resgatado da PR #406 (tag `arquivo/20261208/codeql-edge-406`). O original conferia
 * `replace(/<[^>]+>/g, ' ')`, que era a abordagem daquela PR; a main ficou com o loop
 * `removerTags` (melhor) + `whatsapp-outbound` corrigido pela #409. Este arquivo
 * guarda o que sobrou valido, adaptado a implementacao que foi para a main.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = resolve(__dirname, '../..');
const ler = (rel: string) => readFileSync(resolve(RAIZ, rel), 'utf8');

describe('tags em texto plano de edge', () => {
  for (const edge of ['smolagent-runtime', 'doc-parse']) {
    it(`${edge} remove tag ate estabilizar`, () => {
      const src = ler(`supabase/functions/${edge}/index.ts`);
      expect(src).toMatch(/function removerTags\(/);
      // Remover uma tag pode recriar outra: o laco precisa repetir ate igualar.
      expect(src).toMatch(
        /do \{[\s\S]*?atual = atual\.replace\(\/<\[\^>\]\+>\/g, ''\)[\s\S]*?\} while \(atual !== anterior\)/,
      );
    });

    it(`${edge} passa o conteudo por removerTags`, () => {
      const src = ler(`supabase/functions/${edge}/index.ts`);
      expect(src).toMatch(/removerTags\(/g);
      expect((src.match(/removerTags\(/g) ?? []).length).toBeGreaterThan(1);
    });
  }
});

describe('whatsapp-outbound', () => {
  const src = ler('supabase/functions/whatsapp-outbound/index.ts');

  it('erro de provider passa por errorResponse (5xx generico)', () => {
    expect(src).toContain('return errorResponse(req, msg, 502)');
    expect(src).not.toContain('jsonResponse(req, { ok: false, error: msg }');
  });

  it('errorResponse troca a mensagem por texto generico em 5xx', () => {
    const cors = ler('supabase/functions/_shared/cors.ts');
    const trecho = cors.slice(cors.indexOf('export function errorResponse'));
    expect(trecho).toContain('Erro interno');
  });
});
