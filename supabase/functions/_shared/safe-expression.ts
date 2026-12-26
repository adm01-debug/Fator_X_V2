// Avaliador restrito para os nós de workflow: caminhos, literais, comparações e lógica.
// Nunca executa código vindo do banco.

type Scope = Record<string, unknown>;

const BLOCKED = new Set(['__proto__', 'prototype', 'constructor']);
const has = (target: object, key: PropertyKey) => Object.prototype.hasOwnProperty.call(target, key);
const TOKEN =
  /\s*(?:(===|!==|==|!=|>=|<=|&&|\|\||[()!<>.[\]])|(-?\d+(?:\.\d+)?)|'([^']*)'|"([^"]*)"|([A-Za-z_$][\w$]*))/y;

type Token = { op?: string; lit?: unknown; name?: string };

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const text = source.trim();
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const m = TOKEN.exec(text);
    if (!m) throw new Error('expressão não suportada');
    const [, op, num, single, double, name] = m;
    if (op) tokens.push({ op });
    else if (num !== undefined) tokens.push({ lit: Number(num) });
    else if (single !== undefined || double !== undefined) tokens.push({ lit: single ?? double });
    else if (name === 'true' || name === 'false') tokens.push({ lit: name === 'true' });
    else if (name === 'null') tokens.push({ lit: null });
    else tokens.push({ name });
  }
  return tokens;
}

export function readProperty(value: unknown, key: string | number): unknown {
  if (value === null || value === undefined || BLOCKED.has(String(key))) return undefined;
  if (key === 'length' && (typeof value === 'string' || Array.isArray(value))) return value.length;
  if (typeof value !== 'object' || !has(value, key)) return undefined;
  return (value as Record<string | number, unknown>)[key];
}

const COMPARATORS: Record<string, (a: unknown, b: unknown) => boolean> = {
  '===': (a, b) => a === b,
  '!==': (a, b) => a !== b,
  '==': (a, b) => a === b,
  '!=': (a, b) => a !== b,
  '>': (a, b) => Number(a) > Number(b),
  '<': (a, b) => Number(a) < Number(b),
  '>=': (a, b) => Number(a) >= Number(b),
  '<=': (a, b) => Number(a) <= Number(b),
};

export function evaluateExpression(source: string, scope: Scope): unknown {
  const tokens = tokenize(source);
  let pos = 0;
  const peek = () => tokens[pos]?.op;
  const eat = (op: string) => {
    if (peek() !== op) return false;
    pos++;
    return true;
  };
  const expect = (op: string) => {
    if (!eat(op)) throw new Error(`esperado ${op}`);
  };

  const primary = (): unknown => {
    const token = tokens[pos++];
    if (!token) throw new Error('expressão incompleta');
    if (token.op === '(') {
      const inner = or();
      expect(')');
      return inner;
    }
    if (token.op === '!') return !primary();
    if (token.op) throw new Error('expressão não suportada');
    if (!token.name) return token.lit;
    let value = readProperty(scope, token.name);
    for (;;) {
      if (eat('.')) {
        const next = tokens[pos++];
        if (!next?.name) throw new Error('caminho inválido');
        value = readProperty(value, next.name);
      } else if (eat('[')) {
        const next = tokens[pos++];
        if (typeof next?.lit !== 'string' && typeof next?.lit !== 'number') {
          throw new Error('índice inválido');
        }
        expect(']');
        value = readProperty(value, next.lit);
      } else return value;
    }
  };

  const comparison = (): unknown => {
    const left = primary();
    const op = peek();
    if (!op || !has(COMPARATORS, op)) return left;
    pos++;
    return COMPARATORS[op](left, primary());
  };
  const and = (): unknown => {
    let value = comparison();
    while (eat('&&')) {
      const right = comparison();
      value = value && right;
    }
    return value;
  };
  function or(): unknown {
    let value = and();
    while (eat('||')) {
      const right = and();
      value = value || right;
    }
    return value;
  }

  const result = or();
  if (pos !== tokens.length) throw new Error('expressão não suportada');
  return result;
}

/** Nó transform: `.` devolve a entrada; `.a.b[0]` lê o caminho. */
export function readPath(path: string, input: unknown): unknown {
  const trimmed = path.trim();
  if (trimmed === '.' || trimmed === '') return input;
  const rest = trimmed.startsWith('.') ? trimmed.slice(1) : trimmed;
  const prefix = rest.startsWith('[') ? 'input' : 'input.';
  return evaluateExpression(prefix + rest, { input });
}
