import { describe, expect, it } from 'vitest';
import { escapeJsString } from '@/pages/WidgetBuilderPage';

// O código embed vira uma string JS dentro de <script>. Qualquer um destes
// caracteres sem escape quebra o embed ou injeta código na página de quem cola.
describe('escapeJsString do Widget Builder', () => {
  it('escapa aspas duplas que fechariam a string', () => {
    expect(escapeJsString('diga "oi"')).toBe('diga \\"oi\\"');
  });

  it('escapa a barra invertida antes da aspa (ordem importa)', () => {
    expect(escapeJsString('C:\\path')).toBe('C:\\\\path');
  });

  it('impede que o texto encerre o bloco script', () => {
    expect(escapeJsString('</script><script>alert(1)</script>')).not.toContain('</script');
  });

  it('transforma quebra de linha em escape, não em linha literal', () => {
    expect(escapeJsString('a\nb')).toBe('a\\nb');
  });

  it('preserva texto comum', () => {
    expect(escapeJsString('Assistente Nexus')).toBe('Assistente Nexus');
  });
});
