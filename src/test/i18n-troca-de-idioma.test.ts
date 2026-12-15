import { describe, expect, it } from 'vitest';
import { normalizarLocale } from '@/i18n/I18nProvider';
import { SUPPORTED_LOCALES } from '@/i18n/translations';

describe('Troca de idioma tem efeito (D1-L01, I1)', () => {
  it("'en' do botão da barra lateral vira 'en-US'", () => {
    expect(normalizarLocale('en')).toBe('en-US');
    expect(normalizarLocale('EN')).toBe('en-US');
    expect(normalizarLocale('en_us')).toBe('en-US');
  });

  it('idioma já suportado passa intacto', () => {
    for (const l of SUPPORTED_LOCALES) expect(normalizarLocale(l)).toBe(l);
  });

  it('valor desconhecido ou vazio cai no padrão pt-BR', () => {
    expect(normalizarLocale('klingon')).toBe('pt-BR');
    expect(normalizarLocale(null)).toBe('pt-BR');
    expect(normalizarLocale(undefined)).toBe('pt-BR');
    expect(normalizarLocale('')).toBe('pt-BR');
  });
});
