/**
 * Contrato de RPC: todo nome passado a `.rpc(...)` no código deve existir no
 * schema do banco.
 *
 * Motivação (bug real, encontrado três vezes): uma função é renomeada ou nunca
 * chega a ser criada, mas as chamadas permanecem. O PostgREST responde 404/42883
 * — e como quase toda chamada dessas é um *guard* de permissão avaliado com
 * fail-closed, o sintoma que chega ao usuário é "acesso negado", não "função
 * inexistente". Painéis inteiros ficaram quebrados por meses assim, porque o
 * erro se disfarçava de comportamento correto.
 *
 * `src/integrations/supabase/types.ts` é gerado a partir do banco real, então
 * suas chaves em `Functions` são a lista autoritativa do que existe. Comparar o
 * código contra ele transforma um erro silencioso de runtime em falha de CI.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOTS = ['src', 'supabase/functions'];
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git']);
/**
 * Este arquivo cita `.rpc('nome')` e `.from('tabela')` na própria documentação
 * e não deve se auto-analisar. Derivado de import.meta.url em vez de literal:
 * a versão anterior era um literal com o nome antigo e passou a se analisar
 * silenciosamente assim que o arquivo foi renomeado.
 */
const SELF = basename(fileURLToPath(import.meta.url));

/**
 * Exceções conscientes. Cada entrada precisa de justificativa: a lista existe
 * para documentar dívida conhecida, não para silenciar o teste.
 */
const KNOWN_ABSENT: Record<string, string> = {
  // Convenção opcional de projetos EXTERNOS conectados ao DataHub, nunca do
  // banco local. A ausência é tratada com degradação graciosa no chamador
  // (`list_rls_policies` reporta a conexão como indisponível, sem lançar).
  exec_sql: 'RPC de projeto externo; ausência já tratada com fallback em datahub-query',
};

function walk(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out; // diretório opcional (ex.: supabase/functions ausente)
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith(SELF)) out.push(full);
  }
  return out;
}

/** Nomes literais em `.rpc('nome'` — chamadas dinâmicas são ignoradas de propósito. */
function extractRpcNames(source: string): string[] {
  const matches = source.matchAll(/\.rpc\(\s*['"`]([A-Za-z0-9_]+)['"`]/g);
  return [...matches].map((m) => m[1]);
}

/**
 * Nomes literais em `.from('tabela'`. O casamento tolera um `as never`/`as any`
 * depois da string, porque esse cast é justamente o disfarce mais comum de uma
 * tabela inexistente: sem a tabela no schema, os tipos gerados não a conhecem,
 * alguém silencia o erro com um cast e o bug vira runtime.
 */
function extractTableNames(source: string): string[] {
  const matches = source.matchAll(/\.from\(\s*['"`]([A-Za-z0-9_]+)['"`]/g);
  return [...matches].map((m) => m[1]);
}

/**
 * Início do bloco do schema `public` em `types.ts`. O arquivo traz um bloco por
 * schema (`graphql_public` primeiro); o gerador emite `public` **depois**, com
 * a mesma indentação, então `indexOf` pegaria o schema errado — o último é o
 * público. Aceita 4 espaços (gerador v3+) e 6 (formato antigo).
 */
function publicBlockStart(types: string, block: string): number {
  const re = new RegExp(`^ {4,6}${block}: \\{$`, 'gm');
  let start = -1;
  for (const m of types.matchAll(re)) start = m.index ?? start;
  return start;
}

/** Extrai as chaves de um bloco de `types.ts` delimitado por dois marcadores. */
function declaredKeys(startMarker: string, endMarker: string): Set<string> {
  const types = readFileSync('src/integrations/supabase/types.ts', 'utf8');
  const start = publicBlockStart(types, startMarker.replace(/: \{$/, ''));  expect(start, `bloco ${startMarker} não encontrado em types.ts`).toBeGreaterThan(-1);
  const endRe = new RegExp(`^ {4,6}${endMarker}: \\{$`, 'gm');
  endRe.lastIndex = start;
  const end = endRe.exec(types)?.index ?? -1;
  expect(end, `fim do bloco ${startMarker} não encontrado`).toBeGreaterThan(start);
  // As chaves ficam indentadas em 6 espaços no formato antigo do gerador e em
  // 4 a partir da v3. Sobrecargas de função não abrem `{` — emitem uma união na
  // linha seguinte —, então casar apenas `nome: {` perderia justamente as
  // funções sobrecarregadas. Ancorar no mínimo de 4 impede casar campo aninhado.
  return new Set(
    [...types.slice(start, end).matchAll(/^ {4,6}([a-z0-9_]+):/gm)].map((m) => m[1]),
  );
}

const declaredFunctions = () => declaredKeys('Functions', 'Enums');
/** Views entram junto: `.from()` aceita view, e a distinção não importa aqui. */
const declaredRelations = () =>
  new Set([...declaredKeys('Tables', 'Views'), ...declaredKeys('Views', 'Functions')]);

describe('contrato de schema entre código e banco', () => {
  const files = ROOTS.flatMap((root) => walk(root));

  it('encontra arquivos para analisar', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('todo .rpc() referencia uma função existente no schema', () => {
    const known = declaredFunctions();
    expect(known.size).toBeGreaterThan(50);

    const offenders: string[] = [];
    for (const file of files) {
      for (const name of extractRpcNames(readFileSync(file, 'utf8'))) {
        if (known.has(name) || name in KNOWN_ABSENT) continue;
        offenders.push(`${file}: .rpc('${name}') não existe no schema`);
      }
    }

    expect(offenders, offenders.join('\n')).toEqual([]);
  });

  it('todo .from() referencia uma tabela ou view existente no schema', () => {
    const known = declaredRelations();
    expect(known.size).toBeGreaterThan(100);

    const offenders: string[] = [];
    for (const file of files) {
      for (const name of extractTableNames(readFileSync(file, 'utf8'))) {
        if (known.has(name) || name in KNOWN_ABSENT) continue;
        offenders.push(`${file}: .from('${name}') não existe no schema`);
      }
    }

    expect(offenders, offenders.join('\n')).toEqual([]);
  });

  it('não acumula exceções sem justificativa', () => {
    for (const [name, reason] of Object.entries(KNOWN_ABSENT)) {
      expect(reason.length, `exceção '${name}' precisa de justificativa`).toBeGreaterThan(20);
    }
  });
});
