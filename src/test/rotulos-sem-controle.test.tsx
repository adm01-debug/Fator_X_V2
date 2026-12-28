/**
 * Etapa 300 do `docs/qa/04-PLANO.md` -- as 4 ultimas supressoes de
 * `label-has-associated-control` do repositorio. Aqui a tag `<label>` estava simplesmente
 * errada: nao existe controle a rotular.
 *
 * Dois casos eram `<label>` em volta de um `<Switch>` (Radix) que JA tinha `aria-label` --
 * o label so dava area de clique ao texto. Trocar por `<span>` mataria o clique no texto,
 * entao esses dois viraram `htmlFor`/`id` (receita da etapa 299) e mantem o `aria-label`.
 * Os outros dois eram `<label>` sobre conteudo de leitura (`<div>`): viraram `<span>`.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = path.resolve(__dirname, '../..');
const ler = (rel: string) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');

describe('rótulos que não rotulavam controle nenhum (etapa 300)', () => {
  it('a última supressão de label-has-associated-control saiu do src/', () => {
    const achados: string[] = [];
    const varrer = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) varrer(p);
        else if (/\.(tsx?|jsx?)$/.test(e.name) && !p.includes(`${path.sep}test${path.sep}`)) {
          if (ler(path.relative(RAIZ, p)).includes('jsx-a11y/label-has-associated-control')) {
            achados.push(path.relative(RAIZ, p));
          }
        }
      }
    };
    varrer(path.join(RAIZ, 'src'));
    expect(achados).toEqual([]);
  });

  describe('ObsidianModeToggle: os dois switches', () => {
    const f = () => ler('src/components/super-cerebro/ObsidianModeToggle.tsx');

    it('o rótulo dá a área de clique e continua clicável', () => {
      const fonte = f();
      expect(fonte).toMatch(/<label htmlFor=\{modeId\} className="[^"]*cursor-pointer/);
      expect(fonte).toMatch(/<label\s+htmlFor=\{accentId\}\s+className="[^"]*cursor-pointer/);
    });

    it('cada label aponta para o id do seu próprio Switch', () => {
      const fonte = f();
      expect(fonte).toMatch(/htmlFor=\{modeId\}[\s\S]{0,260}<Switch\s+id=\{modeId\}/);
      expect(fonte).toMatch(/htmlFor=\{accentId\}[\s\S]{0,400}<Switch\s+id=\{accentId\}/);
    });

    it('os ids vêm de useId, não são literais repetidos', () => {
      const fonte = f();
      expect(fonte).toContain('const modeId = useId();');
      expect(fonte).toContain('const accentId = useId();');
      // aspas simples ou duplas: o Prettier reescreve o arquivo no pre-commit hook
      expect(fonte).toMatch(/import \{ useId \} from ['"]react['"];/);
    });

    it('o aria-label de cada switch foi preservado (não apostamos tudo no htmlFor)', () => {
      const fonte = f();
      expect(fonte).toContain('aria-label="Ativar Obsidian Mode"');
      expect(fonte).toContain('aria-label="Trocar accent para roxo Obsidian"');
    });

    it('o role="group" do contêiner e o TooltipTrigger asChild ficaram intactos', () => {
      const fonte = f();
      expect(fonte).toContain('role="group"');
      expect(fonte).toContain('aria-label="Alternar Obsidian Mode"');
      expect(fonte.match(/<TooltipTrigger asChild>/g)).toHaveLength(2);
    });
  });

  it('AgentArenaPage: "Resposta" é texto, não rótulo', () => {
    const fonte = ler('src/pages/AgentArenaPage.tsx');
    expect(fonte.split('\n')[0]).not.toContain('eslint-disable');
    expect(fonte).toMatch(
      /<span className="block text-meta font-bold uppercase[^"]*">\s*Resposta\s*<\/span>/,
    );
  });

  it('TypographyDocsPage: o "Nome do agente" da maquete não é rótulo', () => {
    const fonte = ler('src/pages/TypographyDocsPage.tsx');
    expect(fonte).toContain(
      '<span className="block text-body-lg font-medium">Nome do agente</span>',
    );
    expect(fonte).not.toContain('decorative label adjacent to control');
  });

  it('nenhum htmlFor aponta para elemento que não é controle (o atalho que o plano proíbe)', () => {
    // label[for] só vale para controle de formulário; apontar para <div> é HTML inválido.
    // AgentArenaPage tem htmlFor legítimos (arena-prompt, arena-agent-a/b) -- o que não
    // pode existir é label apontando para o <div> de resposta, que não tem id.
    const arena = ler('src/pages/AgentArenaPage.tsx');
    for (const alvo of arena.matchAll(/htmlFor="([^"]+)"/g)) {
      expect(arena).toContain(`id="${alvo[1]}"`);
    }
    expect(ler('src/pages/TypographyDocsPage.tsx')).not.toMatch(/<label/);
  });

  it('a exceção de eslint.config.js da página de tipografia não foi mexida', () => {
    const cfg = ler('eslint.config.js');
    expect(cfg).toContain('TypographyDocsPage.tsx');
    expect(cfg).toContain('nexus-design/no-adhoc-typography');
  });
});
