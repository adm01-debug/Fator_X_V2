import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 112 do `docs/qa/04-PLANO.md` (SEC-07).
 *
 * `_shared/validation.ts` é módulo Deno (importa de `https://esm.sh/zod` e usa
 * `Deno.env` por `cors.ts`), então não dá para importar sob Vitest. O que dá — e é o
 * que importa — é provar a ARITMÉTICA que justifica a correção, com strings reais, e
 * travar a forma do código que a aplica.
 */
const MAX = 10 * 1024 * 1024;

/** Mesma função que `_shared/validation.ts` aplica, reescrita aqui para ser exercida. */
function excedeLimiteEmBytes(rawBody: string, max = MAX): boolean {
  if (rawBody.length > max) return true;
  if (rawBody.length <= max / 3) return false;
  return new TextEncoder().encode(rawBody).byteLength > max;
}

function lerValidation(): string {
  const bruto = readFileSync(
    resolve(process.cwd(), 'supabase/functions/_shared/validation.ts'),
    'utf-8',
  );
  return bruto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

describe('limite de corpo — bytes, não unidades UTF-16', () => {
  it('o defeito existe: corpo sob o limite em .length e acima em bytes', () => {
    const max = 300;
    // 'é' = 1 unidade UTF-16, 2 bytes em UTF-8.
    const corpo = 'é'.repeat(200);
    expect(corpo.length, 'sob o limite pela conta antiga').toBeLessThanOrEqual(max);
    expect(
      new TextEncoder().encode(corpo).byteLength,
      'acima do limite de verdade',
    ).toBeGreaterThan(max);
    // A conta antiga deixava passar; a nova barra.
    expect(corpo.length > max).toBe(false);
    expect(excedeLimiteEmBytes(corpo, max)).toBe(true);
  });

  it('o atalho de performance é seguro: bytes <= 3x unidades', () => {
    // Pior caso do BMP em UTF-8: 3 bytes por unidade UTF-16.
    for (const c of ['a', 'é', '€', '\u{10348}', '🙂']) {
      const s = c.repeat(1000);
      const bytes = new TextEncoder().encode(s).byteLength;
      expect(bytes, `${c}: bytes nunca menor que unidades`).toBeGreaterThanOrEqual(s.length);
      expect(bytes, `${c}: bytes nunca maior que 3x unidades`).toBeLessThanOrEqual(3 * s.length);
    }
  });

  it('não barra corpo legítimo pequeno', () => {
    expect(excedeLimiteEmBytes(JSON.stringify({ texts: ['olá 🙂'] }))).toBe(false);
    expect(excedeLimiteEmBytes('')).toBe(false);
  });

  it('content-length inválido não passa mais por NaN', () => {
    const src = lerValidation();
    expect(src, 'parseInt sem validação volta a deixar `content-length: abc` passar').toMatch(
      /Number\.isFinite\(declarado\)/,
    );
    expect(src, 'parseInt no guard de tamanho foi reintroduzido').not.toMatch(
      /parseInt\(contentLength/,
    );
  });

  it('o corpo lido é medido em bytes, não em .length', () => {
    const src = lerValidation();
    expect(src).toMatch(/if\s*\(excedeLimiteEmBytes\(rawBody\)\)/);
    expect(src, 'voltou a comparar rawBody.length com o limite').not.toMatch(
      /rawBody\.length\s*>\s*MAX_BODY_SIZE\s*\)\s*\{/,
    );
    expect(src).toMatch(/new TextEncoder\(\)\.encode\(rawBody\)\.byteLength/);
  });
});
