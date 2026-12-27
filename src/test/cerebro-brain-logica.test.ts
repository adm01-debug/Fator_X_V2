/** cerebro-brain: relações do grafo por coocorrência e busca do Brain Sandbox. */
import { describe, it, expect } from 'vitest';
import {
  contextoEmCamadas,
  forcaDaRelacao,
  ordenarPorRelevancia,
  paresCoocorrentes,
  termosDaPergunta,
} from '../../supabase/functions/cerebro-brain/logica';

describe('paresCoocorrentes', () => {
  it('liga só quem aparece na mesma frase e conta as repetições', () => {
    const pares = paresCoocorrentes(
      'Ana trabalha na Acme. Carlos mora em Santos.\nA Acme promoveu Ana.',
      ['Ana', 'Acme', 'Carlos', 'Santos'],
    );
    expect(pares.map((p) => [p.a, p.b, p.frases])).toEqual([
      ['Acme', 'Ana', 2],
      ['Carlos', 'Santos', 1],
    ]);
    expect(pares[0].trecho).toBe('Ana trabalha na Acme.');
  });

  it('não casa nome dentro de outra palavra', () => {
    expect(paresCoocorrentes('A Anatel fiscaliza a Acme.', ['Ana', 'Acme'])).toEqual([]);
  });

  it('força cresce com a evidência e fica abaixo de 1', () => {
    expect(forcaDaRelacao(1)).toBe(0.5);
    expect(forcaDaRelacao(9)).toBe(0.9);
  });
});

describe('busca do Brain Sandbox', () => {
  it('extrai termos sem palavras vazias nem sintaxe de tsquery', () => {
    expect(termosDaPergunta('Qual é o prazo de entrega? & | !(')).toEqual(['prazo', 'entrega']);
  });

  it('põe na frente o trecho que responde à pergunta', () => {
    const trechos = [
      { content: 'Política de férias' },
      { content: 'O prazo de entrega é de 5 dias' },
    ];
    expect(ordenarPorRelevancia(trechos, ['prazo', 'entrega'])[0]).toBe(trechos[1]);
  });
});

describe('contextoEmCamadas (sandbox, modo tiered)', () => {
  it('traz L0 de todos, L1 dos três primeiros e L2 só do primeiro', () => {
    const texto = contextoEmCamadas(
      [1, 2, 3, 4].map((n) => ({
        content: `texto-${n}`,
        l0_abstract: `resumo-${n}`,
        l1_overview: `visao-${n}`,
      })),
    );

    expect(texto).toContain('resumo-4');
    expect(texto).toContain('visao-3');
    expect(texto).not.toContain('visao-4');
    expect(texto).toContain('L2 (trecho principal):\ntexto-1');
  });
});
