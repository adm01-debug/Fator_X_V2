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
  // Etapa 194: a migration 20261202240000_suspender_e_reativar_fornecedor.sql
  // está na PR #360 e ainda não foi aplicada em produção (medido: nenhuma das
  // duas funções existe em pg_proc). Sair daqui quando ela subir.
  suspend_vendor: 'migration 20261202240000 não aplicada em produção (etapa 194)',
  // Tabela criada em 20261213120000_telemetria_ferramentas_e_edges.sql e já em
  // produção (REST responde 200 com function_name/ok/status_code/latency_ms).
  // Falta só a tipagem em `src/integrations/supabase/types.ts`, que exige o token
  // da Management API — regenerar os tipos e apagar esta linha.
  edge_invocations: 'existe em produção desde 20261213120000; falta regenerar types.ts',
  reactivate_vendor: 'migration 20261202240000 não aplicada em produção (etapa 194)',
  // Criadas na propria 20261213120000_telemetria_ferramentas_e_edges.sql (junto
  // da tabela edge_invocations) e ainda nao tipadas em types.ts, que exige o
  // token da Management API. Sair daqui ao regenerar os tipos.
  get_tool_failure_summary: 'existe em producao desde 20261213120000; falta regenerar types.ts',
  get_edge_slo_summary: 'existe em producao desde 20261213120000; falta regenerar types.ts',
  // Consumo de credito de IA: a tabela e as RPCs vivem no projeto do gateway de
  // IA, nao neste — a edge chama o banco de outro sistema.
  ia_credito_portao: 'RPC do projeto de creditos de IA (banco externo ao gateway)',
  ia_creditos_consumir: 'RPC do projeto de creditos de IA (banco externo ao gateway)',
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

/** Extrai as chaves de um bloco de `types.ts` delimitado por dois marcadores. */
function declaredKeys(startMarker: string, endMarker: string): Set<string> {
  const types = readFileSync('src/integrations/supabase/types.ts', 'utf8');
  const start = types.indexOf(startMarker);
  expect(start, `bloco ${startMarker} não encontrado em types.ts`).toBeGreaterThan(-1);
  const end = types.indexOf(endMarker, start);
  expect(end, `fim do bloco ${startMarker} não encontrado`).toBeGreaterThan(start);
  // As chaves ficam indentadas em 6 espaços. Sobrecargas de função não abrem
  // `{` — emitem uma união na linha seguinte —, então casar apenas `nome: {`
  // perderia justamente as funções sobrecarregadas.
  return new Set([...types.slice(start, end).matchAll(/^ {6}([a-z0-9_]+):/gm)].map((m) => m[1]));
}

const declaredFunctions = () => declaredKeys('Functions: {', '\n    Enums: {');
/** Views entram junto: `.from()` aceita view, e a distinção não importa aqui. */
const declaredRelations = () =>
  new Set([
    ...declaredKeys('    Tables: {', '\n    Views: {'),
    ...declaredKeys('    Views: {', '\n    Functions: {'),
  ]);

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
