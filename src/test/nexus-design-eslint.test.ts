/**
 * Testes unitários do plugin ESLint local `nexus-design`.
 *
 * Cobre:
 *  - no-hardcoded-colors: mapeamento de cores Tailwind cruas → tokens nexus-*
 *  - no-adhoc-typography: mapeamento de tamanhos ad-hoc → escala semântica
 *  - Autofix (output) preservando modificadores (hover:, dark:, md:) e opacidade (/40)
 *  - Cobertura em Literal (className="...") e TemplateElement (cn(`...`))
 *  - Ausência de falsos positivos em classes já corretas
 */
import { describe, it, expect } from 'vitest';
import { RuleTester } from 'eslint';
// @ts-expect-error — plugin JS sem tipos
import nexusDesign from '../../eslint-plugins/nexus-design.js';

const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2020,
    sourceType: 'module',
  },
});

const colorRule = nexusDesign.rules['no-hardcoded-colors'];
const typoRule = nexusDesign.rules['no-adhoc-typography'];

describe('nexus-design/no-hardcoded-colors', () => {
  it('mapeia cores diretas em className', () => {
    ruleTester.run('no-hardcoded-colors', colorRule, {
      valid: [
        { code: 'const x = "bg-nexus-blue text-nexus-red";' },
        { code: 'const x = "bg-primary text-foreground";' },
        { code: 'const x = "flex items-center gap-2";' },
      ],
      invalid: [
        {
          code: 'const x = "bg-nexus-red text-nexus-blue";',
          output: 'const x = "bg-nexus-red text-nexus-blue";',
          errors: 2,
        },
        {
          code: 'const x = "hover:bg-nexus-green dark:text-nexus-yellow";',
          output: 'const x = "hover:bg-nexus-green dark:text-nexus-yellow";',
          errors: 2,
        },
        {
          code: 'const x = "border-nexus-purple/40";',
          output: 'const x = "border-nexus-purple/40";',
          errors: 1,
        },
        {
          code: 'const x = "md:group-hover:from-nexus-rose";',
          output: 'const x = "md:group-hover:from-nexus-rose";',
          errors: 1,
        },
        {
          code: 'const x = "ring-nexus-cyan fill-nexus-emerald stroke-nexus-amber";',
          output: 'const x = "ring-nexus-cyan fill-nexus-emerald stroke-nexus-amber";',
          errors: 3,
        },
      ],
    });
    expect(true).toBe(true);
  });

  it('cobre template literals usados em cn()', () => {
    ruleTester.run('no-hardcoded-colors', colorRule, {
      valid: [{ code: 'const x = `bg-nexus-blue`;' }],
      invalid: [
        {
          code: 'const x = `bg-nexus-red ${cond} text-nexus-blue`;',
          output: 'const x = `bg-nexus-red ${cond} text-nexus-blue`;',
          errors: 2,
        },
      ],
    });
    expect(true).toBe(true);
  });

  it('não confunde tokens nexus-* nem palavras contendo cores', () => {
    ruleTester.run('no-hardcoded-colors', colorRule, {
      valid: [
        { code: 'const x = "bg-nexus-red hover:bg-nexus-blue";' },
        { code: 'const x = "text-red";' }, // sem dígito → não é utilitário Tailwind alvo
      ],
      invalid: [],
    });
    expect(true).toBe(true);
  });
});

describe('nexus-design/no-adhoc-typography', () => {
  it('mapeia tamanhos ad-hoc para tokens semânticos', () => {
    ruleTester.run('no-adhoc-typography', typoRule, {
      valid: [
        { code: 'const x = "text-meta text-body-sm text-body text-title-sm";' },
        { code: 'const x = "text-hero text-numeric";' },
      ],
      invalid: [
        {
          code: 'const x = "text-meta text-body-sm text-body text-title-sm";',
          output: 'const x = "text-meta text-body-sm text-body text-title-sm";',
          errors: 4,
        },
        {
          code: 'const x = "text-meta text-meta";',
          output: 'const x = "text-meta text-meta";',
          errors: 2,
        },
        {
          code: 'const x = "md:text-body-sm hover:text-body";',
          output: 'const x = "md:text-body-sm hover:text-body";',
          errors: 2,
        },
      ],
    });
    expect(true).toBe(true);
  });

  it('funciona em template literals', () => {
    ruleTester.run('no-adhoc-typography', typoRule, {
      valid: [{ code: 'const x = `text-body`;' }],
      invalid: [
        {
          code: 'const x = `text-meta ${v} text-title-sm`;',
          output: 'const x = `text-meta ${v} text-title-sm`;',
          errors: 2,
        },
      ],
    });
    expect(true).toBe(true);
  });

  it('não altera classes já semânticas nem sufixos parecidos', () => {
    ruleTester.run('no-adhoc-typography', typoRule, {
      valid: [
        { code: 'const x = "text-body text-meta text-title-lg";' },
        { code: 'const x = "text-muted-foreground";' },
      ],
      invalid: [],
    });
    expect(true).toBe(true);
  });
});

const deadButtonRule = nexusDesign.rules['no-dead-button'];

// Parser com JSX num RuleTester separado: os testes de classe acima usam apenas
// literais e nao precisam do parserOptions de JSX.
const jsxRuleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2020,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

describe('nexus-design/no-dead-button', () => {
  it('reporta botao sem handler nem destino', () => {
    jsxRuleTester.run('no-dead-button', deadButtonRule, {
      valid: [],
      invalid: [
        { code: 'function C(){ return <div><Button>Salvar</Button></div>; }', errors: 1 },
        { code: 'function C(){ return <Card><Button type="button" /></Card>; }', errors: 1 },
      ],
    });
    expect(true).toBe(true);
  });

  it('aceita cliques reais e gatilhos que injetam o handler', () => {
    jsxRuleTester.run('no-dead-button', deadButtonRule, {
      valid: [
        // onClick direto
        { code: 'function C(){ return <Button onClick={fn}>Ok</Button>; }' },
        // submit de form
        { code: 'function C(){ return <Button type="submit">Ok</Button>; }' },
        // asChild herda o comportamento do filho
        { code: 'function C(){ return <Button asChild><a href="/x">Ok</a></Button>; }' },
        // wrappers de navegacao injetam o clique
        { code: 'function C(){ return <Link to="/x"><Button>Ok</Button></Link>; }' },
        // triggers do Radix exigem asChild e injetam onClick
        {
          code:
            'function C(){ return <DialogTrigger asChild><Button>Ok</Button></DialogTrigger>; }',
        },
        {
          code:
            'function C(){ return <DropdownMenuTrigger asChild><Button>Ok</Button></DropdownMenuTrigger>; }',
        },
        // expressao condicional entre o botao e o trigger
        {
          code:
            'function C(){ return <Dialog><DialogTrigger asChild>{cond && <Button>Ok</Button>}</DialogTrigger></Dialog>; }',
        },
      ],
      invalid: [],
    });
    expect(true).toBe(true);
  });

  it('nao sobe por wrapper generico (botao dentro de card continua morto)', () => {
    jsxRuleTester.run('no-dead-button', deadButtonRule, {
      valid: [],
      invalid: [
        {
          code:
            'function C(){ return <Link to="/x"><div><Button>Ok</Button></div></Link>; }',
          errors: 1,
        },
      ],
    });
    expect(true).toBe(true);
  });
});
