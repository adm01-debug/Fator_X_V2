/**
 * Etapa 299 do `docs/qa/04-PLANO.md` (A11Y-01, 6 das 31 supressoes).
 *
 * Seis `<label>` EMBRULHAVAM o controle e alguem concluiu "e falso positivo do jsx-a11y,
 * silencio o arquivo". Metade era falso positivo (o ESLint nao reconhece componente
 * React); a outra metade nao: `Checkbox`/`Input`/`Textarea` sao wrappers de Radix, e o
 * Radix renderiza `<button role="checkbox">` -- `<button>` NAO e rotulado por estar
 * dentro de `<label>` (ao contrario de `<input>`). Resultado: checkbox sem nome na arvore
 * de acessibilidade.
 *
 * Achado extra medido aqui, pior que o do plano: em PublicForumPage o `<label
 * htmlFor>` de "Titulo" apontava para o id do campo "Mensagem" -- clicar no rotulo
 * "Titulo" focava o campo errado.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = path.resolve(__dirname, '../..');
const ler = (rel: string) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');

const ARQUIVOS = [
  'src/components/agents/detail/RestorePresetMenu.tsx',
  'src/components/agents/versioning/TimelineRangeFilter.tsx',
  'src/pages/NLPPipelinePage.tsx',
  'src/pages/PublicForumPage.tsx',
  'src/components/agents/traces/ClearFiltersConfirm.tsx',
];

describe('rótulos sobre controles Radix associados por htmlFor (etapa 299)', () => {
  it.each(ARQUIVOS)('%s não tem mais supressão de a11y de arquivo inteiro', (f) => {
    expect(ler(f).split('\n')[0]).not.toContain('eslint-disable jsx-a11y');
  });

  it.each(ARQUIVOS)('%s: todo <label> de texto declara htmlFor', (f) => {
    const fonte = ler(f);
    for (const linha of fonte.split('\n')) {
      if (/^\s*<label\s*$/.test(linha)) continue; // multi-linha: conferido abaixo
      if (!linha.includes('<label')) continue;
      expect(linha).toContain('htmlFor');
    }
  });

  it('RestorePresetMenu liga o rótulo ao id do useId', () => {
    const f = ler('src/components/agents/detail/RestorePresetMenu.tsx');
    expect(f).toMatch(/<label\s+htmlFor=\{asDefaultId\}/);
    expect(f).toMatch(/<Checkbox\s+id=\{asDefaultId\}/);
  });

  it('TimelineRangeFilter liga vMax e o "Até" de data', () => {
    const f = ler('src/components/agents/versioning/TimelineRangeFilter.tsx');
    expect(f).toMatch(/htmlFor="range-vmax"[\s\S]{0,200}<Input\s+id="range-vmax"/);
    expect(f).toMatch(/htmlFor="range-to"[\s\S]{0,200}<Input\s+id="range-to"/);
  });

  it('NLPPipelinePage: o id gerado por ferramenta virou um nome que diz o que o campo é', () => {
    const f = ler('src/pages/NLPPipelinePage.tsx');
    expect(f).not.toContain('nlppipelinepage-field-adbbf6');
    expect(f).toMatch(/htmlFor="nlp-sentiment"[\s\S]{0,200}<Checkbox\s+id="nlp-sentiment"/);
  });

  it('ClearFiltersConfirm: o checkbox sem id ganhou um', () => {
    const f = ler('src/components/agents/traces/ClearFiltersConfirm.tsx');
    expect(f).toContain('const skipId = useId();');
    expect(f).toMatch(/htmlFor=\{skipId\}/);
    expect(f).toMatch(/<Checkbox\s+id=\{skipId\}/);
  });

  it('PublicForumPage: Título e Mensagem apontam para os próprios campos', () => {
    const f = ler('src/pages/PublicForumPage.tsx');
    expect(f).not.toContain('publicforumpage-t-tulo-cf08c2');
    const titulo = f.indexOf('htmlFor="forum-titulo"');
    const campoMensagem = f.indexOf('id="forum-mensagem"');
    // o id do bloco "Título" não pode ser o mesmo do textarea "Mensagem"
    expect(titulo).toBeGreaterThan(-1);
    expect(campoMensagem).toBeGreaterThan(titulo);
    expect(f).toMatch(/htmlFor="forum-titulo"[\s\S]{0,140}<Input\s+id="forum-titulo"/);
    expect(f).toMatch(/htmlFor="forum-mensagem"[\s\S]{0,140}<Textarea\s+id="forum-mensagem"/);
  });

  it('o clique no texto do rótulo continua funcionando (nada virou aria-label + span)', () => {
    for (const f of ARQUIVOS) {
      const fonte = ler(f);
      // o texto precisa continuar DENTRO do <label>, que tem cursor-pointer
      expect(fonte).not.toMatch(
        /<span>\s*Não perguntar novamente nesta sessão\s*<\/span>\s*<\/label>\s*\n\s*<Checkbox/,
      );
    }
    expect(ler('src/components/agents/traces/ClearFiltersConfirm.tsx')).toContain('cursor-pointer');
  });
});
