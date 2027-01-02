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

export const typographyInvalidExtended: InvalidCase[] = [
  {
    code: 'const x = "text-xl text-2xl text-3xl text-4xl text-5xl text-6xl";',
    output: 'const x = "text-title text-title-lg text-hero text-hero text-hero-lg text-hero-lg";',
    errors: 6,
  },
  {
    code: 'const x = "text-[9px] text-[13px] text-[18px] text-[32px]";',
    output: 'const x = "text-meta text-body-sm text-title-sm text-hero";',
    errors: 4,
  },
  {
    code: 'const x = "font-black font-extrabold";',
    output: 'const x = "font-bold font-bold";',
    errors: 2,
  },
];

export const typographyValidExtended: ValidCase[] = [
  { code: 'const x = "text-hero-lg text-hero text-title text-title-lg";' },
  { code: 'const x = "font-bold font-semibold font-medium";' },
  { code: 'const x = "text-nexus-blue";' },
];

export const shapeInvalidBasic: InvalidCase[] = [
  {
    code: 'const x = "rounded-2xl rounded-3xl rounded-[12px]";',
    output: 'const x = "rounded-xl rounded-xl rounded-lg";',
    errors: 3,
  },
  {
    code: 'const x = "z-[999] duration-500 hover:duration-700";',
    output: 'const x = "z-50 duration-200 hover:duration-200";',
    errors: 3,
  },
];

export const shapeValidBasic: ValidCase[] = [
  { code: 'const x = "rounded-sm rounded-md rounded-lg rounded-xl rounded-full";' },
  { code: 'const x = "z-10 z-50 duration-75 duration-150 duration-200";' },
  { code: 'const x = "border-2";' },
];

export const tokenInvalidBasic: InvalidCase[] = [
  {
    code: 'const x = "text-nexus-primary bg-nexus-success";',
    errors: 2,
  },
  {
    code: 'const x = "border-primary-500 text-muted-foreground/40";',
    errors: 2,
  },
  {
    code: 'const x = "bg-nexus-surface-4 hover:text-foreground/30";',
    errors: 2,
  },
];

export const tokenValidBasic: ValidCase[] = [
  {
    code: 'const x = "bg-background text-foreground border-border text-muted-foreground/80";',
  },
  {
    code: 'const x = "text-nexus-cyan bg-nexus-emerald/15 border-nexus-amber/30 text-success";',
  },
  { code: 'const x = "text-center bg-cover border-2 hover:text-card-foreground";' },
  { code: 'const x = "bg-sidebar-accent text-sidebar-primary border-sidebar-border";' },
];
