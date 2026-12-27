/**
 * Etapa 302 — os sanitizadores precisam remover tag por completo: remover uma tag
 * pode REINTRODUZIR outra (`<scr<script>ipt>`). A URL perigosa é neutralizada, não
 * removida, pelo mesmo motivo.
 */
import { describe, it, expect } from 'vitest';
import { sanitizePromptInput } from '@/lib/validations/promptSanitizer';
import { fixInvisibleChars } from '@/lib/promptAutoFixers';
import { stripUnsafe } from '../../supabase/functions/skill-harvester/lib';

describe('sanitizePromptInput — tags e esquemas de URL', () => {
  it('não deixa sobrar tag parcial em aninhamento', () => {
    const { clean } = sanitizePromptInput('<scr<script>ipt>alert(1)</script>');
    expect(clean).not.toContain('<');
    expect(clean).not.toContain('</script>');
  });

  it('remove a tag perigosa e mantém o resto do texto colado', () => {
    // Tirar toda tag apagava o texto entre um `<` solto e o próximo `>` (A0289).
    const { clean } = sanitizePromptInput('use <b>negrito</b> e <iframe src="x"></iframe>');
    expect(clean).toBe('use <b>negrito</b> e ');
  });

  it('limpa tag malformada (sem `>`) junto com as bem formadas', () => {
    const { clean } = sanitizePromptInput('<script>alert(1)</script><<script');
    expect(clean).not.toContain('<');
    expect(clean).toContain('alert(1)');
  });

  it('neutraliza javascript: em vez de remontar depois da remoção', () => {
    const { clean } = sanitizePromptInput('veja [aqui](javascript:alert(1))');
    expect(clean.toLowerCase()).not.toContain('javascript:');
    expect(clean).toContain('bloqueado:');
  });
});

describe('fixInvisibleChars — mesma garantia', () => {
  it('não remonta tag aninhada', () => {
    const { fixed } = fixInvisibleChars('<scr<script>ipt>alert(1)');
    expect(fixed).not.toContain('<');
  });

  it('limpa tag malformada (sem `>`) quando já há tag completa no texto', () => {
    const { fixed } = fixInvisibleChars('<script>x</script><<script');
    expect(fixed).not.toContain('<');
  });

  it('neutraliza esquema de URL', () => {
    const { fixed } = fixInvisibleChars('[x](javascript:alert(1))');
    expect(fixed.toLowerCase()).not.toContain('javascript:');
  });
});

describe('stripUnsafe (skill-harvester) — tags e esquemas', () => {
  it('não remonta tag aninhada', () => {
    const out = stripUnsafe('<scr<script>ipt>alert(1)</script>');
    expect(out).not.toContain('<');
    expect(out).not.toContain('</script>');
  });

  it('neutraliza javascript: e data:text/html', () => {
    expect(stripUnsafe('javascript:alert(1)')).toBe('bloqueado:alert(1)');
    expect(stripUnsafe('data:text/html;base64,QQ==')).toBe('bloqueado:;base64,QQ==');
  });
});
