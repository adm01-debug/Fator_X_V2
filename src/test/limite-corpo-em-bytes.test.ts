import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { z } from 'zod';

/**
 * Etapa 112 do `docs/qa/04-PLANO.md` (SEC-07).
 *
 * Exercita o `parseBody` de `_shared/validation.ts` com corpos de verdade em volta dos 10 MB.
 * Antes o teste media uma cópia da função escrita aqui: mexer no atalho de performance da real
 * não quebrava nada. Os imports `https:` e o `Deno` do módulo são trocados por dublês.
 */
vi.mock('https://esm.sh/zod@4.6.6', async () => await import('zod'));
vi.hoisted(() => {
  (globalThis as { Deno?: unknown }).Deno ??= { env: { get: () => undefined } };
});

// Caminho em variável: o módulo é Deno e não entra no typecheck do front.
const modulo = resolve(process.cwd(), 'supabase/functions/_shared/validation.ts');
const { MAX_BODY_SIZE: MAX, parseBody } = await import(/* @vite-ignore */ modulo);

const ESQUEMA = z.object({ t: z.string() });
/** `{"t":"…"}`: 8 bytes de moldura em volta do texto. */
const MOLDURA = 8;

/** A edge recusou o corpo por tamanho? Sem `content-length`, como em `Transfer-Encoding: chunked`. */
async function excedeLimiteEmBytes(texto: string): Promise<boolean> {
  const corpo = JSON.stringify({ t: texto });
  const req = { headers: new Headers(), text: async () => corpo } as unknown as Request;
  const r = await parseBody(req, ESQUEMA);
  if (r.error === null) return false;
  expect(r.error.status).toBe(413);
  expect(await r.error.json()).toMatchObject({ code: 'REQUEST_BODY_TOO_LARGE' });
  return true;
}

function lerValidation(): string {
  const bruto = readFileSync(
    resolve(process.cwd(), 'supabase/functions/_shared/validation.ts'),
    'utf-8',
  );
  return bruto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

describe('limite de corpo — bytes, não unidades UTF-16', () => {
  it('corpo sob o limite em .length e acima em bytes é barrado', async () => {
    // 'é' = 1 unidade UTF-16, 2 bytes em UTF-8.
    const texto = 'é'.repeat(MAX / 2);
    expect(texto.length, 'sob o limite pela conta antiga').toBeLessThanOrEqual(MAX);
    expect(await excedeLimiteEmBytes(texto)).toBe(true);
  });

  it('a fronteira é exata, em bytes, para 1, 2, 3 e 4 bytes por caractere', async () => {
    for (const c of ['a', 'é', '€', '🙂']) {
      const bytes = new TextEncoder().encode(c).byteLength;
      const cabem = Math.floor((MAX - MOLDURA) / bytes);
      expect(await excedeLimiteEmBytes(c.repeat(cabem)), `${c}: no limite`).toBe(false);
      expect(await excedeLimiteEmBytes(c.repeat(cabem + 1)), `${c}: um a mais`).toBe(true);
    }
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

  it('não barra corpo legítimo pequeno', async () => {
    expect(await excedeLimiteEmBytes('olá 🙂')).toBe(false);
    expect(await excedeLimiteEmBytes('')).toBe(false);
  });

  it('content-length declarado acima do limite é recusado sem ler o corpo; o inválido não decide', async () => {
    const comTamanho = (declarado: string) => {
      const text = vi.fn(async () => '{"t":"a"}');
      const req = { headers: new Headers({ 'content-length': declarado }), text } as unknown as Request;
      return { req, text };
    };
    const grande = comTamanho(String(MAX + 1));
    expect((await parseBody(grande.req, ESQUEMA)).error?.status).toBe(413);
    expect(grande.text).not.toHaveBeenCalled();
    expect((await parseBody(comTamanho('abc').req, ESQUEMA)).data).toEqual({ t: 'a' });
    expect((await parseBody(comTamanho('9').req, ESQUEMA)).data).toEqual({ t: 'a' });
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
