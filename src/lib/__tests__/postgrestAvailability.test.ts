import { describe, expect, it } from 'vitest';
import { classificarErro, mensagemErro } from '@/lib/postgrestAvailability';

describe('classificarErro', () => {
  it('ausência de erro é ok', () => {
    expect(classificarErro(null)).toBe('ok');
    expect(classificarErro(undefined)).toBe('ok');
  });

  it('códigos de objeto inexistente', () => {
    for (const code of ['42P01', '42883', 'PGRST202', 'PGRST204', 'PGRST205']) {
      expect(classificarErro({ code })).toBe('ausente');
    }
  });

  it('código de privilégio insuficiente', () => {
    expect(classificarErro({ code: '42501' })).toBe('sem_permissao');
  });

  it('cai na mensagem quando não há código', () => {
    expect(classificarErro({ message: 'relation "x" does not exist' })).toBe('ausente');
    expect(classificarErro({ message: 'Could not find the function public.foo' })).toBe('ausente');
    expect(classificarErro({ message: 'permission denied for view v' })).toBe('sem_permissao');
    expect(classificarErro({ message: 'Acesso negado: requer administrador' })).toBe(
      'sem_permissao',
    );
  });

  it('erro de infraestrutura devolve null para o chamador estourar', () => {
    expect(classificarErro({ code: '08006', message: 'connection failure' })).toBeNull();
    expect(classificarErro({ message: 'timeout' })).toBeNull();
  });
});

describe('mensagemErro', () => {
  it('usa message do Error', () => {
    expect(mensagemErro(new Error('quebrou'))).toBe('quebrou');
  });

  it('usa message do objeto simples do PostgREST', () => {
    expect(mensagemErro({ code: '08006', message: 'connection failure' })).toBe(
      'connection failure',
    );
  });

  it('cai em details e depois em code', () => {
    expect(mensagemErro({ details: 'detalhe' })).toBe('detalhe');
    expect(mensagemErro({ code: '23505' })).toBe('erro 23505');
  });

  it('string crua passa direto', () => {
    expect(mensagemErro('texto')).toBe('texto');
  });

  it('nada reconhecível vira mensagem genérica', () => {
    expect(mensagemErro(null)).toBe('erro desconhecido');
    expect(mensagemErro(undefined)).toBe('erro desconhecido');
    expect(mensagemErro({})).toBe('erro desconhecido');
    expect(mensagemErro(42)).toBe('erro desconhecido');
  });
});
