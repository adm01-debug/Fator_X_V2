import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 137 do `docs/qa/04-PLANO.md` (achado UI-MOCK-01).
 *
 * `handleAutoGenerateSummary` esperava 1500 ms para simular latência de rede,
 * montava o resumo com três `if` sobre o texto do prompt, prefixava com `IA: ` e
 * avisava "Resumo gerado com IA!". Nenhuma IA era chamada. E fechava com "e melhorou
 * a clareza da persona", afirmação que nenhum dos `if` verificou — elogio constante.
 *
 * A heurística fica: o resultado é rascunho editável, não número que alimenta
 * decisão. O que este guard trava é a etiqueta falsa e a espera artificial.
 */
const CAMINHO = 'src/components/agent-builder/modules/PromptModule.tsx';

function lerFonte(): string {
  return readFileSync(resolve(process.cwd(), CAMINHO), 'utf-8');
}
function semComentario(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\/[^\n]*/g, '');
}

describe('PromptModule — o resumo não se apresenta como IA', () => {
  it('não há prefixo "IA:" nem toast de IA', () => {
    const src = semComentario(lerFonte());
    expect(src, 'o prefixo IA: voltou ao resumo').not.toMatch(/`IA: \$\{/);
    expect(src, 'o toast afirmando IA voltou').not.toMatch(/gerado com IA/);
    expect(src, 'o título do botão voltou a prometer IA').not.toMatch(/resumo com IA/i);
  });

  it('não há elogio constante colado no resumo', () => {
    // Nenhum dos `if` verifica clareza de persona: era afirmação fixa.
    expect(semComentario(lerFonte()), 'o elogio fixo voltou').not.toMatch(
      /melhorou a clareza da persona/,
    );
  });

  it('não há espera artificial para parecer chamada de rede', () => {
    const src = semComentario(lerFonte());
    expect(src, 'o setTimeout de latência falsa voltou').not.toMatch(/setTimeout\(resolve/);
    expect(src, 'o estado de carregamento da falsa chamada voltou').not.toMatch(
      /isGeneratingSummary/,
    );
  });

  it('a heurística de verdade continua lá, com os três fatos verificáveis', () => {
    const src = semComentario(lerFonte());
    // Mantida de propósito: são fatos sobre o texto, e o resultado é editável.
    expect(src).toMatch(/expandiu as instruções/);
    expect(src).toMatch(/refinou as instruções/);
    expect(src).toMatch(/includes\('JSON'\)/);
    expect(src).toMatch(/includes\('##'\)/);
    expect(src, 'o botão perdeu o handler').toMatch(/onClick=\{handleAutoGenerateSummary\}/);
  });
});
