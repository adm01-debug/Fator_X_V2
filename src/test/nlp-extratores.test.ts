import { describe, expect, it } from 'vitest';
import {
  extractCPF,
  extractPhone,
  extractProduct,
  temUrgencia,
} from '../../supabase/functions/nlp-pipeline/extract.ts';

describe('nlp-pipeline: palavra terminada em letra acentuada', () => {
  it.each([
    ['quero 100 boné personalizado', 'boné'],
    ['orçamento de crachá', 'crachá'],
    ['500 bonés azuis', 'boné'],
    ['CANECAS', 'caneca'],
  ])('%s -> %s', (texto, produto) => {
    expect(extractProduct(texto)).toBe(produto);
  });

  it('não casa pedaço de outra palavra', () => {
    expect(extractProduct('bonézinho e telefone')).toBeUndefined();
  });

  it('"preciso já" é urgente', () => {
    expect(temUrgencia('preciso já')).toBe(true);
    expect(temUrgencia('preciso já, por favor')).toBe(true);
    expect(temUrgencia('jacaré agorafobia')).toBe(false);
  });
});

describe('nlp-pipeline: CPF x telefone', () => {
  // 529.982.247-25 é o CPF de exemplo com dígitos verificadores válidos.
  it.each(['cpf 52998224725', 'cpf 529.982.247-25', 'cpf 529982247-25'])(
    '%s não vira telefone',
    (texto) => {
      expect(extractPhone(texto)).toEqual([]);
      expect(extractCPF(texto).map((e) => e.value)).toEqual(['52998224725']);
    },
  );

  it.each([
    '11987654321',
    '(11) 98765-4321',
    '+55 11 98765-4321',
    '5511987654321',
    '(011) 98765-4321',
    '011 98765-4321',
  ])('celular %s segue telefone, e não CPF', (texto) => {
    expect(extractPhone(texto).map((e) => e.value)).toEqual(['+5511987654321']);
    expect(extractCPF(texto)).toEqual([]);
  });

  it('fixo segue reconhecido e CNPJ não vira telefone', () => {
    expect(extractPhone('ligar 1133334444').map((e) => e.value)).toEqual(['+551133334444']);
    expect(extractPhone('cnpj 12345678000190')).toEqual([]);
  });
});
