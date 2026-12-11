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
import { describe } from 'vitest';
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
  ruleTester.run('no-hardcoded-colors', colorRule, {
      valid: [
        { code: 'const x = "bg-nexus-blue text-nexus-red";' },
        { code: 'const x = "bg-primary text-foreground";' },
        { code: 'const x = "flex items-center gap-2";' },
      ],
      invalid: [
        {
          code: 'const x = "bg-red-500 text-blue-600";',
          output: 'const x = "bg-nexus-red text-nexus-blue";',
          errors: 2,
        },
        {
          code: 'const x = "hover:bg-green-500 dark:text-yellow-600";',
          output: 'const x = "hover:bg-nexus-green dark:text-nexus-yellow";',
          errors: 2,
        },
        {
          code: 'const x = "border-purple-500/40";',
          output: 'const x = "border-nexus-purple/40";',
          errors: 1,
        },
        {
          code: 'const x = "md:group-hover:from-rose-500";',
          output: 'const x = "md:group-hover:from-nexus-rose";',
          errors: 1,
        },
        {
          code: 'const x = "ring-cyan-500 fill-emerald-600 stroke-amber-700";',
          output: 'const x = "ring-nexus-cyan fill-nexus-emerald stroke-nexus-amber";',
          errors: 3,
        },
      ],
  });

  ruleTester.run('no-hardcoded-colors', colorRule, {
      valid: [{ code: 'const x = `bg-nexus-blue`;' }],
      invalid: [
        {
          code: 'const x = `bg-red-500 ${cond} text-blue-600`;',
          output: 'const x = `bg-nexus-red ${cond} text-nexus-blue`;',
          errors: 2,
        },
      ],
    });

  ruleTester.run('no-hardcoded-colors', colorRule, {
      valid: [
        { code: 'const x = "bg-nexus-red hover:bg-nexus-blue";' },
        { code: 'const x = "text-red";' }, // sem dígito → não é utilitário Tailwind alvo
      ],
      invalid: [],
    });
});

describe('nexus-design/no-adhoc-typography', () => {
  ruleTester.run('no-adhoc-typography', typoRule, {
      valid: [
        { code: 'const x = "text-meta text-body-sm text-body text-title-sm";' },
        { code: 'const x = "text-hero text-numeric";' },
      ],
      invalid: [
        {
          code: 'const x = "text-xs text-sm text-base text-lg";',
          output: 'const x = "text-meta text-body-sm text-body text-title-sm";',
          errors: 4,
        },
        {
          code: 'const x = "text-xs text-xs";',
          output: 'const x = "text-meta text-meta";',
          errors: 2,
        },
        {
          code: 'const x = "md:text-sm hover:text-base";',
          output: 'const x = "md:text-body-sm hover:text-body";',
          errors: 2,
        },
      ],
    });

  ruleTester.run('no-adhoc-typography', typoRule, {
      valid: [{ code: 'const x = `text-body`;' }],
      invalid: [
        {
          code: 'const x = `text-xs ${v} text-lg`;',
          output: 'const x = `text-meta ${v} text-title-sm`;',
          errors: 2,
        },
      ],
    });

  ruleTester.run('no-adhoc-typography', typoRule, {
      valid: [
        { code: 'const x = "text-body text-meta text-title-lg";' },
        { code: 'const x = "text-muted-foreground";' },
      ],
      invalid: [],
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
  jsxRuleTester.run('no-dead-button', deadButtonRule, {
      valid: [],
      invalid: [
        { code: 'function C(){ return <div><Button>Salvar</Button></div>; }', errors: 1 },
        { code: 'function C(){ return <Card><Button type="button" /></Card>; }', errors: 1 },
      ],
    });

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
          code: 'function C(){ return <DialogTrigger asChild><Button>Ok</Button></DialogTrigger>; }',
        },
        {
          code: 'function C(){ return <DropdownMenuTrigger asChild><Button>Ok</Button></DropdownMenuTrigger>; }',
        },
        // expressao condicional entre o botao e o trigger
        {
          code: 'function C(){ return <Dialog><DialogTrigger asChild>{cond && <Button>Ok</Button>}</DialogTrigger></Dialog>; }',
        },
      ],
      invalid: [],
    });

  jsxRuleTester.run('no-dead-button', deadButtonRule, {
      valid: [],
      invalid: [
        {
          code: 'function C(){ return <Link to="/x"><div><Button>Ok</Button></div></Link>; }',
          errors: 1,
        },
      ],
    });
});
