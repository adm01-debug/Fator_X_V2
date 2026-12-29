/**
 * Plugin ESLint local: nexus-design
 *
 * Regras autofix para reduzir dívida técnica do design system Nexus.
 *
 * 1. no-hardcoded-colors:
 *    Substitui utilitários Tailwind com cores cruas (bg-red-500, text-blue-600/40, etc.)
 *    pelos tokens semânticos `nexus-*` definidos em tailwind.config.ts.
 *
 * 2. no-adhoc-typography:
 *    Substitui tamanhos ad-hoc (text-xs, text-sm, text-base, text-lg, text-[10px], text-[11px])
 *    pela escala semântica (text-meta, text-body-sm, text-body, text-title-sm).
 *
 * Ambas as regras atuam sobre `Literal` (strings) e `TemplateElement` (template literals),
 * cobrindo assim `className="..."`, `cn("...")` e classes construídas dinamicamente.
 */

const COLOR_MAP = {
  red: 'nexus-red',
  blue: 'nexus-blue',
  green: 'nexus-green',
  yellow: 'nexus-yellow',
  orange: 'nexus-orange',
  purple: 'nexus-purple',
  pink: 'nexus-rose',
  indigo: 'nexus-purple',
  violet: 'nexus-purple',
  fuchsia: 'nexus-purple',
  amber: 'nexus-amber',
  emerald: 'nexus-emerald',
  rose: 'nexus-rose',
  cyan: 'nexus-cyan',
  sky: 'nexus-cyan',
  teal: 'nexus-teal',
  lime: 'nexus-green',
};

const PREFIX =
  '(?:bg|text|border|from|to|via|ring|fill|stroke|shadow|decoration|outline|divide|placeholder|caret|accent)';
const COLOR_NAMES = Object.keys(COLOR_MAP).join('|');
// Captura opcionalmente modificadores como `hover:`, `dark:`, `md:`, `group-hover:`, etc.
const COLOR_REGEX = new RegExp(
  `(?<![\\w-])((?:[a-z-]+:)*)(${PREFIX})-(${COLOR_NAMES})-\\d{2,3}(/\\d+)?`,
  'g',
);

const TYPO_MAP = {
  'text-xs': 'text-meta',
  'text-sm': 'text-body-sm',
  'text-base': 'text-body',
  'text-lg': 'text-title-sm',
  'text-xl': 'text-title',
  'text-2xl': 'text-title-lg',
  'text-3xl': 'text-hero',
  'text-4xl': 'text-hero',
  'text-5xl': 'text-hero-lg',
  'text-6xl': 'text-hero-lg',
  'text-[9px]': 'text-meta',
  'text-[10px]': 'text-meta',
  'text-[11px]': 'text-meta',
  'text-[12px]': 'text-meta',
  'text-[13px]': 'text-body-sm',
  'text-[14px]': 'text-body-sm',
  'text-[15px]': 'text-body',
  'text-[16px]': 'text-body-lg',
  'text-[17px]': 'text-body-lg',
  'text-[18px]': 'text-title-sm',
  'text-[20px]': 'text-title',
  'text-[22px]': 'text-title',
  'text-[24px]': 'text-title-lg',
  'text-[26px]': 'text-title-lg',
  'text-[28px]': 'text-hero',
  'text-[30px]': 'text-hero',
  'text-[32px]': 'text-hero',
  'text-[36px]': 'text-hero',
  'text-[40px]': 'text-hero-lg',
  'text-[48px]': 'text-hero-lg',
};
const TYPO_REGEX = new RegExp(
  `(?<![\\w-])((?:[a-z-]+:)*)(text-(?:xs|sm|base|lg|xl|2xl|3xl|4xl|5xl|6xl|\\[(?:9|1\\d|2\\d|3\\d|4\\d|5\\d|6\\d)px\\]))(?![\\w-])`,
  'g',
);

// ---- Peso de fonte ---------------------------------------------------------
// `font-black`/`font-extrabold` saem da escala: o teto do sistema ? `font-bold`.
const WEIGHT_MAP = {
  'font-black': 'font-bold',
  'font-extrabold': 'font-bold',
};
const WEIGHT_REGEX = /(?<![\w-])((?:[a-z-]+:)*)(font-(?:black|extrabold))(?![a-z-])/g;

// ---- Shadow (elevation) tokens ---------------------------------------------
// Substitui utilitários Tailwind de sombra padrão pelos tokens `shadow-nexus-*`
// que consomem `--nexus-shadow` (adaptado a light/dark automaticamente).
const SHADOW_MAP = {
  'shadow-sm': 'shadow-nexus-sm',
  shadow: 'shadow-nexus-md',
  'shadow-md': 'shadow-nexus-md',
  'shadow-lg': 'shadow-nexus-lg',
  'shadow-xl': 'shadow-nexus-xl',
  'shadow-2xl': 'shadow-nexus-2xl',
  'shadow-inner': 'shadow-nexus-inner',
};
const SHADOW_REGEX = new RegExp(
  `(?<![\\w-])((?:[a-z-]+:)*)(shadow(?:-sm|-md|-lg|-xl|-2xl|-inner)?)(?![\\w-/])`,
  'g',
);
// Não converter estas variantes (não fazem parte do sistema de elevação):
// `shadow-none`, `shadow-<cor>` (ex. `shadow-nexus-emerald/40`, `shadow-primary`).

/**
 * Reporta e corrige substrings dentro de um nó, preservando delimitadores.
 */
function reportMatches(context, node, raw, regex, buildReplacement, message) {
  const matches = [...raw.matchAll(regex)];
  if (matches.length === 0) return;

  const rawText = context.getSourceCode().getText(node);
  // Detecta offset entre o valor lógico (`raw`) e o texto real do source
  // (Literal inclui aspas; TemplateElement pode ter escapes).
  // Estratégia simples: se o rawText contém `raw`, use o offset direto;
  // caso contrário, corrija por match sequencial no rawText.
  const useDirect = rawText.includes(raw);
  const baseOffset = useDirect ? rawText.indexOf(raw) : -1;

  for (const m of matches) {
    const replacement = buildReplacement(m);
    if (replacement === m[0]) continue;

    let start, end;
    if (useDirect) {
      start = node.range[0] + baseOffset + m.index;
      end = start + m[0].length;
    } else {
      const idx = rawText.indexOf(m[0]);
      if (idx === -1) continue;
      start = node.range[0] + idx;
      end = start + m[0].length;
    }

    context.report({
      node,
      loc: {
        start: context.getSourceCode().getLocFromIndex(start),
        end: context.getSourceCode().getLocFromIndex(end),
      },
      ...message(m, replacement),
      fix(fixer) {
        return fixer.replaceTextRange([start, end], replacement);
      },
    });
  }
}

/** @type {import('eslint').Rule.RuleModule} */
const noHardcodedColors = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Proíbe cores Tailwind cruas (bg-red-500) — use tokens nexus-* do design system.',
    },
    fixable: 'code',
    schema: [],
    messages: {
      replace: 'Cor Tailwind crua "{{from}}" — substitua pelo token do design system "{{to}}".',
    },
  },
  create(context) {
    const check = (node, raw) => {
      reportMatches(
        context,
        node,
        raw,
        COLOR_REGEX,
        (m) => {
          const [, modifiers, prefix, colorName, opacity = ''] = m;
          const token = COLOR_MAP[colorName];
          return `${modifiers}${prefix}-${token}${opacity}`;
        },
        (m, replacement) => ({
          messageId: 'replace',
          data: { from: m[0], to: replacement },
        }),
      );
    };
    return {
      Literal(node) {
        if (typeof node.value === 'string') check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.raw);
      },
    };
  },
};

/**
 * Formas e camadas fora do padr?o: cantos arredondados al?m de `rounded-xl`,
 * valores `z-[...]` improvisados e dura??o de anima??o longa.
 */
const SHAPE_MAP = {
  'rounded-2xl': 'rounded-xl',
  'rounded-3xl': 'rounded-xl',
  'rounded-[4px]': 'rounded-sm',
  'rounded-[6px]': 'rounded-md',
  'rounded-[8px]': 'rounded-lg',
  'rounded-[10px]': 'rounded-lg',
  'rounded-[12px]': 'rounded-lg',
  'rounded-[16px]': 'rounded-xl',
  'rounded-[20px]': 'rounded-xl',
  'rounded-[24px]': 'rounded-xl',
  'duration-300': 'duration-200',
  'duration-500': 'duration-200',
  'duration-700': 'duration-200',
  'duration-1000': 'duration-200',
};
const SHAPE_REGEX = new RegExp(
  `(?<![\\w-])((?:[a-z-]+:)*)(rounded-(?:2xl|3xl|\\[(?:\\d+)px\\])|z-\\[\\d+\\]|duration-(?:300|500|700|1000))(?![\\w-])`,
  'g',
);

/** @type {import('eslint').Rule.RuleModule} */
const noAdhocShape = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Pro?be forma e camada ad-hoc (rounded-2xl/3xl, rounded-[Npx], z-[N], duration longa) ? use a escala do design system.',
    },
    fixable: 'code',
    schema: [],
    messages: {
      replace: 'Forma ad-hoc "{{from}}" ? use o padr?o "{{to}}".',
    },
  },
  create(context) {
    const check = (node, raw) => {
      reportMatches(
        context,
        node,
        raw,
        SHAPE_REGEX,
        (m) => {
          const [, modifiers, cls] = m;
          if (/^z-\[/.test(cls)) return `${modifiers}z-50`;
          const token = SHAPE_MAP[cls];
          return token ? `${modifiers}${token}` : m[0];
        },
        (m, replacement) => ({
          messageId: 'replace',
          data: { from: m[0], to: replacement },
        }),
      );
    };
    return {
      Literal(node) {
        if (typeof node.value === 'string') check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.raw);
      },
    };
  },
};

// ---- Tokens de cor existentes ---------------------------------------------
// Espelha `theme.extend.colors` de tailwind.config.ts. Classe de cor fora desta
// lista n?o gera CSS nenhum: o aviso sai igual ao texto comum e ningu?m percebe.
const KNOWN_FAMILIES = [
  'background',
  'foreground',
  'card',
  'popover',
  'primary',
  'secondary',
  'muted',
  'accent',
  'destructive',
  'border',
  'input',
  'ring',
  'success',
  'warning',
  'info',
  'sidebar',
];
const KNOWN_NEXUS = [
  'glow',
  'cyan',
  'emerald',
  'amber',
  'rose',
  'blue',
  'green',
  'yellow',
  'red',
  'purple',
  'orange',
  'gold',
  'teal',
  'surface-1',
  'surface-2',
  'surface-3',
];
const KNOWN_SUFFIXES = [
  'foreground',
  'background',
  'primary',
  'primary-foreground',
  'accent',
  'accent-foreground',
  'border',
  'ring',
];
const KNOWN_TOKENS = new Set(KNOWN_FAMILIES);
for (const family of [
  'card',
  'popover',
  'primary',
  'secondary',
  'muted',
  'accent',
  'destructive',
]) {
  KNOWN_TOKENS.add(`${family}-foreground`);
}
for (const family of ['success', 'warning', 'info']) KNOWN_TOKENS.add(`${family}-foreground`);
for (const suffix of KNOWN_SUFFIXES) KNOWN_TOKENS.add(`sidebar-${suffix}`);
// `shadow-nexus-*` é elevação, não cor: a escala fica em SHADOW_MAP.
for (const nome of KNOWN_NEXUS) KNOWN_TOKENS.add(`nexus-${nome}`);

const TOKEN_PREFIXES =
  '(?:bg|text|border|from|to|via|ring|fill|stroke|decoration|outline|divide|placeholder|caret|accent)';
// Só olha famílias que o projeto nomeia; `border-2`, `text-center` e `bg-cover`
// ficam de fora porque não são cores.
const CANDIDATE_REGEX = new RegExp(
  `(?<![\\w-])((?:[a-z-]+:)*)(${TOKEN_PREFIXES})-(nexus-[a-z0-9-]+|(?:success|warning|info|primary|secondary|muted|accent|destructive|card|popover|sidebar)-[a-z0-9-]+)(\\/\\d+)?(?![\\w-])`,
  'g',
);
// `text-muted-foreground/40` some no fundo: abaixo de 80% de opacidade o texto
// de apoio deixa de passar contraste.
const MUTED_OPACITY_REGEX =
  /(?<![\w-])((?:[a-z-]+:)*)text-(muted-foreground|foreground)\/([1-7]\d)(?![\w-])/g;

/** @type {import('eslint').Rule.RuleModule} */
const noUnknownToken = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Pro?be classe de cor que n?o existe em tailwind.config.ts e texto neutro com opacidade abaixo de 80%.',
    },
    fixable: null,
    schema: [],
    messages: {
      unknown: 'A classe "{{from}}" n?o existe no tema: n?o gera cor nenhuma.',
      faded: 'Texto neutro "{{from}}" fica ileg?vel: use opacidade a partir de 80.',
    },
  },
  create(context) {
    const check = (node, raw) => {
      for (const m of raw.matchAll(CANDIDATE_REGEX)) {
        const [, , , token] = m;
        if (KNOWN_TOKENS.has(token)) continue;
        context.report({ node, messageId: 'unknown', data: { from: m[0] } });
      }
      for (const m of raw.matchAll(MUTED_OPACITY_REGEX)) {
        context.report({ node, messageId: 'faded', data: { from: m[0] } });
      }
    };
    return {
      Literal(node) {
        if (typeof node.value === 'string') check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.raw);
      },
    };
  },
};

/** @type {import('eslint').Rule.RuleModule} */
const noAdhocTypography = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Proíbe tamanhos de fonte Tailwind ad-hoc — use tokens semânticos (text-meta, text-body-sm, text-body, text-title-sm).',
    },
    fixable: 'code',
    schema: [],
    messages: {
      replace:
        'Tipografia ad-hoc "{{from}}" — use o token semântico "{{to}}". Ver /docs/typography.',
    },
  },
  create(context) {
    const check = (node, raw) => {
      reportMatches(
        context,
        node,
        raw,
        TYPO_REGEX,
        (m) => {
          const [, modifiers, cls] = m;
          return `${modifiers}${TYPO_MAP[cls]}`;
        },
        (m, replacement) => ({
          messageId: 'replace',
          data: { from: m[0], to: replacement },
        }),
      );
      reportMatches(
        context,
        node,
        raw,
        WEIGHT_REGEX,
        (m) => {
          const [, modifiers, cls] = m;
          return `${modifiers}${WEIGHT_MAP[cls]}`;
        },
        (m, replacement) => ({
          messageId: 'replace',
          data: { from: m[0], to: replacement },
        }),
      );
    };
    return {
      Literal(node) {
        if (typeof node.value === 'string') check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.raw);
      },
    };
  },
};

/** @type {import('eslint').Rule.RuleModule} */
const noAdhocShadows = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Proíbe sombras Tailwind padrão — use tokens de elevação nexus (shadow-nexus-sm/md/lg/xl/2xl/inner).',
    },
    fixable: 'code',
    schema: [],
    messages: {
      replace: 'Sombra Tailwind ad-hoc "{{from}}" — use o token de elevação "{{to}}".',
    },
  },
  create(context) {
    const check = (node, raw) => {
      reportMatches(
        context,
        node,
        raw,
        SHADOW_REGEX,
        (m) => {
          const [, modifiers, cls] = m;
          const token = SHADOW_MAP[cls];
          return token ? `${modifiers}${token}` : m[0];
        },
        (m, replacement) => ({
          messageId: 'replace',
          data: { from: m[0], to: replacement },
        }),
      );
    };
    return {
      Literal(node) {
        if (typeof node.value === 'string') check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.raw);
      },
    };
  },
};

/**
 * Ações que provam que um `<Button>` faz alguma coisa. `type="submit"` cobre o
 * botão que delega ao `<form>`; `disabled` sozinho NÃO prova nada (botão
 * desabilitado por estado ainda precisa do handler para quando habilitar).
 */
const ACTION_PROPS = new Set([
  'onClick',
  'onMouseDown',
  'onPointerDown',
  'onSubmit',
  'asChild',
  'formAction',
]);

/** Wrappers do Radix que injetam o handler no filho via `asChild`. */
const TRIGGER_WRAPPERS = new Set([
  'AlertDialogAction',
  'AlertDialogCancel',
  'DialogClose',
  'SheetClose',
]);

/** Componentes que apenas repassam o filho sem capturar o clique. */
const PASSTHROUGH_WRAPPERS = new Set(['Link', 'NavLink', 'AccessControl']);

/**
 * Wrappers que aplicam `asChild` no próprio filho: `<Link asChild><Button/></Link>`,
 * `<DangerousActionDialog trigger={<Button/>}>` etc. O clique vem do pai.
 */
const PASSES_CHILD_CLICK = new Set(['Link', 'NavLink', 'AccessControl']);

const isActionProp = (attr) => {
  if (attr.type === 'JSXSpreadAttribute') return true;
  if (attr.type !== 'JSXAttribute') return false;
  if (attr.name.type === 'JSXNamespacedName') return false;
  const name = attr.name.name;
  if (ACTION_PROPS.has(name)) return true;
  if (name === 'type') {
    return attr.value?.type === 'Literal' && attr.value.value === 'submit';
  }
  return false;
};

const elementName = (node) =>
  node?.type === 'JSXOpeningElement' && node.name.type === 'JSXIdentifier' ? node.name.name : null;

/** @type {import('eslint').Rule.RuleModule} */
const noDeadButton = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Proíbe <Button> sem ação (onClick/asChild/type="submit"). Botão desabilitado também precisa do ' +
        'handler, porque só o handler funciona quando o estado o habilitar. São considerados válidos o filho de ' +
        '*Trigger asChild e o <Button> passado como prop para um wrapper (ex.: `trigger={<Button/>}`).',
    },
    schema: [],
    messages: {
      dead: '<Button> sem ação: adicione `onClick`, `asChild` ou `type="submit"` — ou remova o botão.',
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (elementName(node) !== 'Button') return;
        if (node.attributes.some(isActionProp)) return;

        // `node.parent` é o `JSXElement` do próprio `<Button>`; o pai
        // sintático está em `element.parent`.
        const element = node.parent;
        const parent = element?.parent;

        // `trigger={<Button/>}` — o wrapper aplica `asChild` no filho.
        if (parent?.type === 'JSXExpressionContainer' && parent.parent?.type === 'JSXAttribute') {
          return;
        }

        // Resolve o elemento que contém o `<Button>`: pode ser o pai direto
        // (`*Trigger asChild`, `<Link>`) ou um ancestral depois de expressões
        // (`{cond && …}`) e de wrappers que só repassam o filho.
        const enclosing = (n) => {
          let cur = n?.parent ?? null;
          while (cur && cur.type !== 'JSXElement') cur = cur.parent ?? null;
          return cur;
        };
        const hasAsChild = (el) =>
          el.openingElement.attributes.some(
            (a) =>
              a.type === 'JSXAttribute' &&
              a.name.type !== 'JSXNamespacedName' &&
              a.name.name === 'asChild',
          );
        const passesClick = (el) => {
          const name = elementName(el.openingElement) ?? '';
          if (PASSES_CHILD_CLICK.has(name)) return true;
          return hasAsChild(el) && (TRIGGER_WRAPPERS.has(name) || /Trigger$/.test(name));
        };

        let owner = enclosing(element);
        for (let hops = 0; owner && hops < 4; hops += 1) {
          if (passesClick(owner)) return;
          if (!PASSTHROUGH_WRAPPERS.has(elementName(owner.openingElement) ?? '')) break;
          owner = enclosing(owner);
        }

        context.report({ node, messageId: 'dead' });
      },
    };
  },
};

export default {
  rules: {
    'no-hardcoded-colors': noHardcodedColors,
    'no-dead-button': noDeadButton,
    'no-adhoc-typography': noAdhocTypography,
    'no-adhoc-shadows': noAdhocShadows,
    'no-adhoc-shape': noAdhocShape,
    'no-unknown-token': noUnknownToken,
  },
};
