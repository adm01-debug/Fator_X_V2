/**
 * Fixtures dos testes do plugin ESLint local `nexus-design`.
 *
 * Vivem fora de `src/` de propósito: o passo de guardrails do CI força as regras
 * `nexus-design/*` como erro em `src/`, e estas fixtures contêm de propósito as
 * classes Tailwind cruas que as regras devem autofixar. Este diretório também é
 * ignorado pelo ESLint (ver `ignores` em eslint.config.js).
 */

export type ValidCase = { code: string };
export type InvalidCase = { code: string; output?: string; errors: number };

export const colorValidBasic: ValidCase[] = [
  { code: 'const x = "bg-nexus-blue text-nexus-red";' },
  { code: 'const x = "bg-primary text-foreground";' },
  { code: 'const x = "flex items-center gap-2";' },
];

export const colorInvalidBasic: InvalidCase[] = [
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
];

export const colorValidTemplate: ValidCase[] = [{ code: 'const x = `bg-nexus-blue`;' }];

export const colorInvalidTemplate: InvalidCase[] = [
  {
    code: 'const x = `bg-red-500 ${cond} text-blue-600`;',
    output: 'const x = `bg-nexus-red ${cond} text-nexus-blue`;',
    errors: 2,
  },
];

export const colorValidNoFalsePositive: ValidCase[] = [
  { code: 'const x = "bg-nexus-red hover:bg-nexus-blue";' },
  { code: 'const x = "text-red";' }, // sem dígito → não é utilitário Tailwind alvo
];

export const typographyValidBasic: ValidCase[] = [
  { code: 'const x = "text-meta text-body-sm text-body text-title-sm";' },
  { code: 'const x = "text-hero text-numeric";' },
];

export const typographyInvalidBasic: InvalidCase[] = [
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
];

export const typographyValidTemplate: ValidCase[] = [{ code: 'const x = `text-body`;' }];

export const typographyInvalidTemplate: InvalidCase[] = [
  {
    code: 'const x = `text-xs ${v} text-lg`;',
    output: 'const x = `text-meta ${v} text-title-sm`;',
    errors: 2,
  },
];

export const typographyValidNoFalsePositive: ValidCase[] = [
  { code: 'const x = "text-body text-meta text-title-lg";' },
  { code: 'const x = "text-muted-foreground";' },
];
