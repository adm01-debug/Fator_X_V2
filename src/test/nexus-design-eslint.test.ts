/**
 * Testes unitários do plugin ESLint local `nexus-design`.
 *
 * Cobre:
 *  - no-hardcoded-colors: mapeamento de cores Tailwind cruas → tokens nexus-*
 *  - no-adhoc-typography: mapeamento de tamanhos ad-hoc → escala semântica
 *  - Autofix (output) preservando modificadores (hover:, dark:, md:) e opacidade (/40)
 *  - Cobertura em Literal (className="...") e TemplateElement (cn(`...`))
 *  - Ausência de falsos positivos em classes já corretas
 *
 * As fixtures com classes cruas ficam em `eslint-plugins/fixtures/` porque o
 * passo de guardrails do CI força `nexus-design/*` como erro dentro de `src/`.
 */
import { describe } from 'vitest';
import { RuleTester } from 'eslint';
// @ts-expect-error - plugin JS sem tipos
import nexusDesign from '../../eslint-plugins/nexus-design.js';
import {
  colorInvalidBasic,
  colorInvalidTemplate,
  colorValidBasic,
  colorValidNoFalsePositive,
  colorValidTemplate,
  typographyInvalidBasic,
  typographyInvalidExtended,
  typographyInvalidTemplate,
  typographyValidBasic,
  typographyValidExtended,
  typographyValidNoFalsePositive,
  typographyValidTemplate,
  shapeInvalidBasic,
  shapeValidBasic,
  tokenInvalidBasic,
  tokenValidBasic,
} from '../../eslint-plugins/fixtures/nexus-design-eslint-cases';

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
    valid: colorValidBasic,
    invalid: colorInvalidBasic,
  });

  ruleTester.run('no-hardcoded-colors', colorRule, {
    valid: colorValidTemplate,
    invalid: colorInvalidTemplate,
  });

  ruleTester.run('no-hardcoded-colors', colorRule, {
    valid: colorValidNoFalsePositive,
    invalid: [],
  });
});

describe('nexus-design/no-adhoc-typography', () => {
  ruleTester.run('no-adhoc-typography', typoRule, {
    valid: typographyValidBasic,
    invalid: typographyInvalidBasic,
  });

  ruleTester.run('no-adhoc-typography', typoRule, {
    valid: typographyValidTemplate,
    invalid: typographyInvalidTemplate,
  });

  ruleTester.run('no-adhoc-typography', typoRule, {
    valid: typographyValidNoFalsePositive,
    invalid: [],
  });

  ruleTester.run('no-adhoc-typography', typoRule, {
    valid: typographyValidExtended,
    invalid: typographyInvalidExtended,
  });
});

const shapeRule = nexusDesign.rules['no-adhoc-shape'];

describe('nexus-design/no-adhoc-shape', () => {
  ruleTester.run('no-adhoc-shape', shapeRule, {
    valid: shapeValidBasic,
    invalid: shapeInvalidBasic,
  });
});

const tokenRule = nexusDesign.rules['no-unknown-token'];

describe('nexus-design/no-unknown-token', () => {
  ruleTester.run('no-unknown-token', tokenRule, {
    valid: tokenValidBasic,
    invalid: tokenInvalidBasic,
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
