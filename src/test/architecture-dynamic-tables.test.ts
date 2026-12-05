/**
 * Guard arquitetural: `fromTable()` só para tabela que EXISTE.
 *
 * Contexto (por que este arquivo existe):
 * O ADR-004 autorizava, por escrito, escrever service contra tabela que não
 * existe — um cast de tipo sobre o client, para "tables planned but not yet
 * created" — e a própria seção Consequences admitia que esses services falhariam
 * em runtime. O efeito medido: `agentCardService` acessou `agent_configs` em 4
 * pontos, com entrada na UI, por meses; a tabela nunca existiu em migration
 * nenhuma. As telas pareciam funcionar e estavam mortas (SRV-DEAD-01).
 *
 * O defeito não estava só no código: estava no documento. Enquanto o ADR-004
 * estivesse `Accepted`, qualquer revisão daquele service encontrava justificativa
 * para deixar como estava. A etapa 163 do `docs/qa/04-PLANO.md` revoga o ADR e
 * pede este guard, para a regra passar a valer no CI em vez de na boa vontade.
 *
 * `fromTable()`/`rpcCall()` existem só para RELAXAR A TIPAGEM gerada, para tabela
 * ou view que já existe no banco e ainda não entrou no `types.ts`. Escolha de
 * banco é assunto do ADR-006.
 *
 * Guard estático, no modelo de `src/test/architecture-dual-client.test.ts`: falha
 * no CI, não em produção.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const RAIZ = process.cwd();

/**
 * Todo literal de tabela passado a `fromTable` ou a `supabaseExternal.from` em
 * `src/`, fora de teste.
 *
 * A varredura olha os dois acessos de propósito: a etapa 169/170 migrou os
 * services de `fromTable()` para o client externo tipado e, se o guard só
 * enxergasse `fromTable`, a regra passaria a valer para 7 tabelas em vez das
 * centenas que o código realmente toca — guard que não vê o código é decoração.
 */
function literaisDeFromTable(): string[] {
  // `git grep` é o que o repositório tem à mão e não depende de walk manual.
  // `:(exclude)` tira os arquivos de teste da varredura: um guard não deve se
  // varrer, e o guard de schema deste repositório já acusou um literal que
  // estava num comentário deste próprio arquivo.
  const saida = execFileSync(
    'git',
    [
      'grep',
      '-hoE',
      "fromTable\\(\\s*'[a-z0-9_]+'|supabaseExternal\\s*\\.\\s*from\\(\\s*'[a-z0-9_]+'",
      '--',
      'src/',
      ':(exclude)src/test/',
      ':(exclude)src/tests/',
    ],
    { cwd: RAIZ, encoding: 'utf-8' },
  );
  const nomes = new Set<string>();
  for (const linha of saida.split('\n')) {
    const m = linha.match(/'([a-z0-9_]+)'/);
    if (m) nomes.add(m[1]);
  }
  return [...nomes].sort();
}

/** Texto de todas as migrations, concatenado uma vez. */
function textoDasMigrations(): string {
  const dir = resolve(RAIZ, 'supabase/migrations');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .map((f) => readFileSync(resolve(dir, f), 'utf-8'))
    .join('\n');
}

/**
 * Literais de tabela em `.from(...)` de QUALQUER client — etapa 207.
 *
 * O guard original cobria `fromTable()` e `supabaseExternal.from(`. Essa forma
 * cobre a maioria, mas não toda: `.from(` aparece em `looseClient`, em cadeia
 * com cast e em código que a etapa 204 ainda não tinha migrado. Aqui a
 * varredura é pelo padrão genérico, então a regra vale para o código todo e
 * não só para as duas formas que já foram auditadas.
 */
function literaisDeFromGenerico(): string[] {
  const rastreaveis = new Set(
    execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src/'], {
      cwd: RAIZ,
      encoding: 'utf-8',
    })
      .split('\n')
      .filter((f) => /\.(ts|tsx)$/.test(f))
      .filter((f) => !f.startsWith('src/test/') && !f.startsWith('src/tests/')),
  );

  const nomes = new Set<string>();
  for (const rel of rastreaveis) {
    let conteudo: string;
    try {
      conteudo = readFileSync(resolve(RAIZ, rel), 'utf-8');
    } catch {
      continue;
    }
    for (const m of conteudo.matchAll(/\.from\(\s*'([a-z0-9_]+)'/g)) nomes.add(m[1]);
  }
  return [...nomes].sort();
}

function existeNoSchema(sql: string, tabela: string): boolean {
  // Aceita TABLE e VIEW: `audit_log_safe`, por exemplo, é view criada em
  // `20260522143348_…sql`. Aceita `IF NOT EXISTS`, `OR REPLACE`, `public.` e
  // identificador entre aspas.
  const padrao = new RegExp(
    String.raw`create\s+(or\s+replace\s+)?(materialized\s+)?(table|view)\s+(if\s+not\s+exists\s+)?("?public"?\.)?"?${tabela}"?\b`,
    'i',
  );
  return padrao.test(sql);
}

describe('fromTable()/supabaseExternal só aponta para tabela ou view que existe no schema', () => {
  const literais = literaisDeFromTable();
  const sql = textoDasMigrations();

  it('a varredura encontrou os literais (se der zero, o guard virou decoração)', () => {
    expect(literais.length).toBeGreaterThan(50);
  });

  it('nenhum literal aponta para tabela inexistente', () => {
    const faltando = literais.filter((t) => !existeNoSchema(sql, t));
    // Mensagem nomeia o culpado: foi assim que `agent_configs` passou meses invisível.
    expect(
      faltando,
      `código aponta para objeto sem CREATE TABLE/VIEW em supabase/migrations/: ${faltando.join(', ')}`,
    ).toEqual([]);
  });

  it('`agent_configs` não voltou ao código', () => {
    expect(literais, 'a tabela fantasma do SRV-DEAD-01 voltou').not.toContain('agent_configs');
  });
});

describe('todo `.from()` literal aponta para tabela ou view que existe no schema', () => {
  const literais = literaisDeFromGenerico();
  const sql = textoDasMigrations();

  it('a varredura encontrou os literais', () => {
    expect(literais.length).toBeGreaterThan(150);
  });

  it('nenhum literal aponta para tabela inexistente', () => {
    const faltando = literais.filter((t) => !existeNoSchema(sql, t));
    expect(
      faltando,
      `código aponta para objeto sem CREATE TABLE/VIEW em supabase/migrations/: ${faltando.join(', ')}. ` +
        `Se a tabela existe em produção e não em migration, isso é drift (ESTADO-ATUAL.md §3) e a saída é ` +
        `criar a migration — não afrouxar o guard.`,
    ).toEqual([]);
  });
});

describe('ADR-004 — a regra que produziu a tabela fantasma está revogada', () => {
  const adr = readFileSync(resolve(RAIZ, 'docs/adr/004-dynamic-table-access.md'), 'utf-8');

  it('não está mais Accepted', () => {
    expect(adr, 'o ADR-004 voltou a autorizar tabela planejada').not.toMatch(
      /\*\*Status:\*\*\s*Accepted/,
    );
    expect(adr).toMatch(/\*\*Status:\*\*\s*Superseded/);
  });

  it('não autoriza mais service contra tabela inexistente', () => {
    // A verificação é na seção Decision, não no documento inteiro: a seção que
    // explica a revogação CITA a frase que autorizava o defeito, e essa citação
    // é o registro histórico que a etapa manda preservar.
    const inicio = adr.indexOf('## Decision');
    const fim = adr.indexOf('## Planned Tables');
    expect(inicio, 'seção Decision não encontrada').toBeGreaterThan(-1);
    expect(fim).toBeGreaterThan(inicio);
    const decisao = adr.slice(inicio, fim);
    expect(decisao, 'a autorização para tabela planejada voltou à Decision').not.toMatch(
      /planned but not yet created/,
    );
    expect(decisao, 'a Decision voltou a aceitar o cast dinâmico de tabela').not.toMatch(
      /supabase as any/,
    );
    // E diz, afirmativamente, qual é a regra agora.
    expect(decisao).toMatch(/existe.*no banco|existem?\s+no\s+banco/i);
    expect(decisao).toMatch(/architecture-dynamic-tables\.test\.ts/);
  });

  it('não lista mais `agent_configs` como tabela planejada', () => {
    // A linha pode seguir como registro histórico, mas não como "planejada".
    const planejadas = adr.slice(adr.indexOf('## Planned Tables'));
    expect(planejadas).toMatch(/nunca existiu/);
  });

  it('aponta para o ADR que substitui a decisão', () => {
    expect(adr).toMatch(/ADR-006/);
  });
});
