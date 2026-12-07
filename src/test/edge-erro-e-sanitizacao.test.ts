/**
 * Guard dos alertas CodeQL de sanitizacao em edge:
 *  - js/incomplete-multi-character-sanitization: trocar tag por '' junta palavras e,
 *    pior, deixa o passo incompleto quando a tag esta malformada. O separador e ' '.
 *  - js/stack-trace-exposure: 5xx nunca devolve a mensagem crua do provider.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const RAIZ = resolve(__dirname, '../..');
const ler = (rel: string) => readFileSync(resolve(RAIZ, rel), 'utf8');

describe('tags em texto plano', () => {
  for (const edge of ['smolagent-runtime', 'doc-parse']) {
    it(`${edge} troca tag por espaco, nunca por vazio`, () => {
      const src = ler(`supabase/functions/${edge}/index.ts`);
      const chamadas = src.match(/replace\(\/<\[\^>\]\+>\/g, '( ?)'\)/g) ?? [];
      expect(chamadas.length).toBeGreaterThan(0);
      for (const c of chamadas) expect(c).toBe("replace(/<[^>]+>/g, ' ')");
    });
  }
});

describe('whatsapp-outbound', () => {
  const src = ler('supabase/functions/whatsapp-outbound/index.ts');

  it('erro de provider passa por errorResponse (5xx generico)', () => {
    expect(src).toContain('return errorResponse(req, msg, 502)');
    expect(src).not.toContain('jsonResponse(req, { ok: false, error: msg }');
  });
});
