/**
 * Etapa 298 do `docs/qa/04-PLANO.md` (A11Y-01, 8 das 31 supressoes).
 *
 * Quatro arquivos com `eslint-disable` de arquivo e oito rotulos que NAO tinham a mesma
 * correcao. Classificados antes de corrigir, como o plano manda:
 *  - "Dominios Permitidos" -> rotulo de 1 controle (<textarea> sem id)  [2x]
 *  - "Runtime" e "Linguagem:" -> selecao exclusiva (o clique SUBSTITUI a escolha),
 *    entao radiogroup + radio + aria-checked, nao `htmlFor`            [4x]
 *  - "Limites de Recursos" -> rotulo de grupo sobre varios sliders     [2x]
 *
 * O achado colateral (o painel de workflows reimplementa as 3 abas) ficou registrado
 * como proximo passo: e refatoracao de componente, nao correcao de a11y.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = path.resolve(__dirname, '../..');
const ler = (rel: string) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');

const SANDBOX = 'src/components/sandbox';
const PAINEL = 'src/components/workflows/SandboxExecutionPanel.tsx';
const ARQUIVOS = [
  `${SANDBOX}/SandboxConfigTab.tsx`,
  `${SANDBOX}/SandboxExecuteTab.tsx`,
  `${SANDBOX}/SandboxSecurityTab.tsx`,
  PAINEL,
];

describe('família Sandbox: cada tipo de rótulo com a correção certa (etapa 298)', () => {
  it.each(ARQUIVOS)('%s não tem mais supressão de a11y de arquivo inteiro', (f) => {
    expect(ler(f).split('\n')[0]).not.toContain('eslint-disable jsx-a11y');
  });

  it.each([`${SANDBOX}/SandboxSecurityTab.tsx`, PAINEL])(
    '%s: "Domínios Permitidos" é rótulo de 1 controle (htmlFor == id do textarea)',
    (f) => {
      const fonte = ler(f);
      expect(fonte).toMatch(/<label htmlFor=\{dominiosId\}/);
      expect(fonte).toMatch(/<textarea\s+id=\{dominiosId\}/);
    },
  );

  it.each([`${SANDBOX}/SandboxConfigTab.tsx`, PAINEL])(
    '%s: Runtime é radiogroup rotulado, com radio/aria-checked em cada opção',
    (f) => {
      const fonte = ler(f);
      expect(fonte).toMatch(/role="radiogroup"[\s\S]{0,80}aria-labelledby=\{runtimeLabelId\}/);
      expect(fonte).toMatch(/role="radio"\s+aria-checked=\{[^}]*\.runtime === rt\.id\}/);
      expect(fonte).not.toMatch(/<label[^>]*>Runtime<\/label>/);
    },
  );

  it.each([`${SANDBOX}/SandboxConfigTab.tsx`, PAINEL])(
    '%s: "Limites de Recursos" rotula o grupo, não um controle',
    (f) => {
      const fonte = ler(f);
      expect(fonte).toMatch(/role="group"[\s\S]{0,60}aria-labelledby=\{limitesLabelId\}/);
      expect(fonte).not.toMatch(/<label[^>]*>\s*Limites de Recursos/);
    },
  );

  it.each([`${SANDBOX}/SandboxExecuteTab.tsx`, PAINEL])(
    '%s: "Linguagem:" virou rótulo de radiogroup de badges clicáveis',
    (f) => {
      const fonte = ler(f);
      expect(fonte).toMatch(/role="radiogroup"[\s\S]{0,80}aria-labelledby=\{linguagemLabelId\}/);
      expect(fonte).toMatch(/role="radio"\s+aria-checked=\{language === lang\}/);
      expect(fonte).not.toMatch(/<label[^>]*>Linguagem:/);
    },
  );
});
