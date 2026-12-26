import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('cn', () => {
  it('mantem o tamanho de texto do sistema junto de uma cor', () => {
    expect(cn('text-body-sm text-primary-foreground')).toBe('text-body-sm text-primary-foreground');
    expect(cn('text-meta text-muted-foreground')).toBe('text-meta text-muted-foreground');
  });

  it('deixa o ultimo tamanho de texto vencer', () => {
    expect(cn('text-body-sm', 'text-caption')).toBe('text-caption');
    expect(cn('text-title-lg', 'text-hero')).toBe('text-hero');
  });

  it('continua resolvendo o tamanho nativo do Tailwind', () => {
    const nativo = ['text', 'sm'].join('-');
    const outroNativo = ['text', 'lg'].join('-');
    expect(cn(nativo, 'text-body')).toBe('text-body');
    expect(cn(outroNativo, nativo)).toBe(nativo);
  });

  it('deixa a ultima sombra do sistema vencer', () => {
    expect(cn('shadow-nexus-sm', 'shadow-nexus-lg')).toBe('shadow-nexus-lg');
  });
});
