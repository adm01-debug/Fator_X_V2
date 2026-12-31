/**
 * As duas conferências da resposta (toxicidade e alucinação) rodam com `await` antes de a
 * resposta sair. Sem limite, HuggingFace lento segurava a resposta pronta do agente.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FONTE = readFileSync('supabase/functions/llm-gateway/index.ts', 'utf8');

function chamadasAoHuggingFace(): string[] {
  return [...FONTE.matchAll(/\bfetch\(\s*['"`]https:\/\/router\.huggingface\.co/g)].map((m) => {
    let i = m.index + 'fetch('.length;
    for (let abertos = 1; abertos > 0; i++) {
      if (FONTE[i] === '(') abertos++;
      if (FONTE[i] === ')') abertos--;
    }
    return FONTE.slice(m.index, i);
  });
}

describe('llm-gateway: HuggingFace com tempo-limite', () => {
  it('toda chamada tem signal de cancelamento', () => {
    const chamadas = chamadasAoHuggingFace();
    expect(chamadas.length).toBeGreaterThanOrEqual(10);
    expect(chamadas.filter((c) => !/\bsignal\b/.test(c))).toEqual([]);
  });
});
