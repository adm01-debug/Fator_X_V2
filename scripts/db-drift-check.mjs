#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════
 * db-drift-check.mjs — Detecção de drift banco × repositório
 * ═══════════════════════════════════════════════════════════════════
 * Motivação (auditoria 2026-09-05): migrations eram REGISTRADAS em
 * supabase_migrations.schema_migrations sem que o SQL fosse EXECUTADO,
 * criando divergência silenciosa entre repo e produção (39/215 tabelas
 * com RLS, cron vazio, funções declaradas e inexistentes).
 *
 * Este script consulta o banco de producao por psql direto (SUPABASE_DB_URL)
 * ou, se nao houver URL, via MCP (URL em DB_MCP_URL) - o MCP de bancos desta
 * stack nao existe mais em workers.dev, entao psql e o caminho primario.
 *   2. RLS cobertura = 100% das tabelas public;
 *   3. Zero grants de escrita (INSERT/UPDATE/DELETE/TRUNCATE) para anon;
 *   4. (etapa 071) Nenhuma policy de leitura em public sem separação de inquilino
 *      — as três de cima passavam verdes no caso INT-01, em que a RLS estava ligada
 *      e a policy lia linha de outro cliente. A lógica está em scripts/ci/db-policy-tenant.mjs.
 *   5. Crons, publicação `supabase_realtime`, índices e CHECKs que as migrations declaram
 *      existem no banco (e não há cron sem migration). A dívida já medida está em
 *      scripts/ci/db-objetos-baseline.json; só divergência nova reprova.
 *
 * Exit 1 com relatório se qualquer invariante quebrar.
 *
 * Códigos de saída (etapa 064 do docs/qa/04-PLANO.md) — "não consegui medir" e
 * "medi e está tudo bem" não podem compartilhar o mesmo código:
 *   0  mediu e está tudo certo
 *   1  invariante de drift violada (problema real do banco)
 *   2  secret DB_MCP_URL ausente ou vazio (problema de configuração)
 *   3  não foi possível medir: banco/MCP inacessível, resposta ilegível ou erro do próprio script
 * O uso local sem secret é o que o AGENTS.md lista como comando normal; no CI a
 * ausência do secret reprova, e pular exige escrever `--allow-skip` no job.
 * (Medido com MCP falso local: sem secret no CI → 2; MCP fora do ar → 3; banco
 * com RLS 8/10 e migration faltando → 1, com o relatório completo.)
 * Fora do CI, sem o secret, sai 0 com aviso: o executor roda o script sem
 * credencial de produção. No CI isso é falha, salvo `--allow-skip` explícito.
 * ═══════════════════════════════════════════════════════════════════
 */
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COLETA_SQL, avaliar } from './ci/db-policy-tenant.mjs';
import { OBJETOS_SQL, compararObjetos, objetosDeclarados } from './ci/db-objetos-declarados.mjs';

const DB_URL = process.env.SUPABASE_DB_URL;
const MCP_URL = process.env.DB_MCP_URL;
const MIGRATIONS_DIR = join(process.cwd(), 'supabase', 'migrations');

const ALLOW_SKIP = process.argv.includes('--allow-skip') || process.env.DB_DRIFT_ALLOW_SKIP === '1';
const NOT_CI = process.env.GITHUB_ACTIONS !== 'true';

if (!DB_URL && !MCP_URL) {
  const msg = 'SUPABASE_DB_URL e DB_MCP_URL ausentes - db-drift-check nao verificou nada.';
  if (!NOT_CI && !ALLOW_SKIP) {
    // Sem o secret no CI, o check obrigatório ficaria verde sem medir.
    console.error(`::error::${msg} Configure o secret ou passe --allow-skip conscientemente.`);
    process.exit(2);
  }
  console.log(NOT_CI ? `::warning::${msg} (pulado em ambiente local).` : `::warning::${msg} (--allow-skip).`);
  process.exit(0);
}

// Um erro ao falar com o banco (psql ou MCP) nunca pode sair como 1 (invariante violada):
// o veredito é "não consegui medir", não "o banco está errado".
class McpIndisponivel extends Error {}

/** Tira a senha do texto, crua ou percent-encoded: o log da CI deste repositório é público. */
function semSenha(texto) {
  let limpo = String(texto).replace(/(postgres(?:ql)?:\/\/[^:@\s/]+):[^@\s]*@/g, '$1:***@');
  for (const senha of [DB_URL?.trim(), CONEXAO?.senha, CONEXAO && encodeURIComponent(CONEXAO.senha)]) {
    if (senha && senha.length > 3) limpo = limpo.split(senha).join('***');
  }
  return limpo;
}

function sairSemMedir(erro) {
  console.error(`::error::db-drift-check NÃO verificou o banco: ${semSenha(erro.message)}`);
  console.error('Isto é falha de conectividade/configuração, não drift de banco.');
  process.exit(3);
}

// Preenchida abaixo; declarada aqui porque `semSenha` a lê também quando a montagem falha.
let CONEXAO = null;

// ── Cliente MCP mínimo (Streamable HTTP: initialize → initialized → call) ──
let sessionId = null;

async function rpc(method, params, isNotification = false) {
  const headers = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  };
  if (sessionId) headers['mcp-session-id'] = sessionId;
  let res;
  try {
    res = await fetch(MCP_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: isNotification ? undefined : Date.now(), method, params }),
    });
  } catch (e) {
    throw new McpIndisponivel(`MCP inacessível (${MCP_URL}): ${e.message}`);
  }
  const newSession = res.headers.get('mcp-session-id');
  if (newSession) sessionId = newSession;
  if (isNotification) return null;
  if (!res.ok) throw new McpIndisponivel(`MCP HTTP ${res.status}: ${await res.text().catch(() => '')}`);
  const raw = await res.text();
  // Streamable HTTP pode responder SSE (event-stream) ou JSON direto.
  const payload = raw.startsWith('{')
    ? JSON.parse(raw)
    : JSON.parse((raw.split('\n').find((l) => l.startsWith('data:')) || 'data:{}').slice(5));
  if (payload.error) throw new McpIndisponivel(`MCP error: ${JSON.stringify(payload.error)}`);
  return payload.result;
}

const VIA_PSQL = Boolean(DB_URL);

// O secret SUPABASE_DB_URL desta stack guarda SO A SENHA do banco (hex de 64), nao
// a URL de conexao - descoberto em 2026-12-24 ao tentar conectar por pooler: o
// projeto esta em us-west-2 e a senha funciona, mas o que esta no secret e ela.
// Para nao depender de alguem reescrever o secret, se o valor nao for uma URL nos
// montamos a do pooler IPv4, que e o unico host que conecta de fora do Supabase.
const REGIAO = process.env.SUPABASE_DB_REGION || 'us-west-2';
function urlDeConexao() {
  if (/^postgres(ql)?:\/\//.test(DB_URL)) return DB_URL;
  const ref = process.env.SUPABASE_PROJECT_REF;
  if (!ref) {
    sairSemMedir(new Error('SUPABASE_DB_URL tem a senha mas nao a URL, e SUPABASE_PROJECT_REF nao esta definido para montar a do pooler'));
  }
  const senha = encodeURIComponent(DB_URL.trim());
  return `postgresql://postgres.${ref}:${senha}@aws-1-${REGIAO}.pooler.supabase.com:5432/postgres`;
}
// A senha sai da URL e vai por PGPASSWORD: no argv ela aparecia em `ps` e o Node a repete
// inteira na mensagem do execFileSync, que ia para o log público da CI. O mascaramento do
// GitHub não a cobria: o valor na URL é o percent-encoded, não o do secret.
function separarSenha(conexao) {
  // Regex e não `new URL`: senha com caractere não escapado ainda conecta pelo psql.
  const m = /^(postgres(?:ql)?:\/\/[^:/@]+)(?::(.*))?@([^@]+)$/s.exec(conexao.trim());
  if (!m) throw new McpIndisponivel('SUPABASE_DB_URL não é uma URL de conexão válida');
  let senha = m[2] ?? '';
  try {
    senha = decodeURIComponent(senha);
  } catch {
    // `%` solto: a senha já está crua.
  }
  return { alvo: `${m[1]}@${m[3]}`, host: m[3].replace(/\?.*$/, ''), senha };
}
if (VIA_PSQL) {
  try {
    CONEXAO = separarSenha(urlDeConexao());
  } catch (e) {
    sairSemMedir(e);
  }
}

// psql direto: e o caminho primario. O MCP de banco desta stack foi removido do
// workers.dev (HTTP 404 em qualquer host candidato), entao depender dele deixava
// o check obrigatorio vermelho em toda PR sem medir nada.
function psqlAtivo() {
  try {
    execFileSync('psql', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}
if (VIA_PSQL && !psqlAtivo()) {
  sairSemMedir(new Error('psql nao esta instalado no runner e DB_MCP_URL nao serve de reserva'));
}

function sqlViaPsql(query) {
  // -tA: sem cabecalho/rodape e com UMA linha so, senao o JSON quebra em varias
  // linhas e o JSON.parse estoura com "Unexpected non-whitespace character".
  let out;
  try {
    out = execFileSync(
      'psql',
      [CONEXAO.alvo, '-tA', '-q', '-v', 'ON_ERROR_STOP=1', '-c',
        `BEGIN READ ONLY; SET LOCAL statement_timeout='120s'; ${query}; COMMIT;`],
      {
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PGPASSWORD: CONEXAO.senha },
      },
    );
  } catch (e) {
    // Mensagem própria, só com o que o psql disse: a do Node traz a linha de comando.
    throw new McpIndisponivel(`psql falhou (saída ${e.status ?? e.code}): ${String(e.stderr ?? '').trim() || 'sem mensagem'}`);
  }
  try {
    return JSON.parse(out.trim());
  } catch {
    throw new McpIndisponivel(`psql devolveu resposta que não é JSON: ${out.trim().slice(0, 200) || '(vazia)'}`);
  }
}

/** Consulta de contagem: uma linha é a resposta mínima; sem ela, nada foi medido. */
async function umaLinha(query) {
  const [linha] = await sql(query);
  if (!linha) throw new McpIndisponivel('consulta de contagem voltou sem linha nenhuma');
  return linha;
}

async function sql(query) {
  if (VIA_PSQL) {
    let wrapped = `SELECT COALESCE(json_agg(q), '[]'::json) FROM (${query}) q`;
    try {
      return sqlViaPsql(wrapped);
    } catch (e) {
      // Subconsulta sem FROM (ex.: SELECT now()) nao passa pelo json_agg assim;
      // cai para o caminho sem agregacao antes de desistir.
      if (!/syntax error|missing FROM/i.test(String(e.message))) throw e;
      wrapped = `SELECT COALESCE(json_agg(q), '[]'::json) FROM (SELECT * FROM (${query}) z) q`;
      return sqlViaPsql(wrapped);
    }
  }
  const result = await rpc('tools/call', {
    name: 'supabase_db_query',
    arguments: { query, read_only: true },
  });
  const text = result?.content?.[0]?.text;
  if (text === undefined) throw new McpIndisponivel(`Resposta MCP inesperada: ${JSON.stringify(result).slice(0, 400)}`);
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new McpIndisponivel(`MCP devolveu resposta que não é JSON: ${String(text).slice(0, 200)}`);
  }
  return parsed.results?.[0]?.rows ?? parsed.rows ?? [];
}

try {
  // ── Handshake MCP (Streamable HTTP exige initialize + initialized) ──
  if (!VIA_PSQL) {
    const init = await rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'ci-db-drift-check', version: '1.0.0' },
    });
    console.log(`MCP conectado: ${init?.serverInfo?.name ?? 'desconhecido'} ${init?.serverInfo?.version ?? ''}`.trim());
    await rpc('notifications/initialized', {}, true);
  } else {
    // Nao imprimir a URL: ela carrega a senha. So o host, para diagnostico.
    console.log(`Banco acessado por psql direto (${CONEXAO.host}).`);
  }

  // ── Invariantes ─────────────────────────────────────────────────────
  const failures = [];
  const report = [];

  // Migrations que ESTA pull request adiciona: o merge é quem as aplica, então
  // cobrá-las do banco antes do merge bloquearia todo PR com migration nova.
  // Sem GITHUB_BASE_REF (push em main, workflow_dispatch) o conjunto é vazio e
  // a invariante volta a cobrar o repositório inteiro — é o que pega drift real.
  function migrationsDaPullRequest() {
    const base = process.env.GITHUB_BASE_REF;
    if (!base) return new Set();
    try {
      const out = execFileSync('git', ['diff', '--name-only', `origin/${base}...HEAD`, '--', 'supabase/migrations'], {
        encoding: 'utf8',
      });
      return new Set(
        out
          .split('\n')
          .filter((f) => f.endsWith('.sql'))
          .map((f) => f.split('/').pop().slice(0, 14)),
      );
    } catch {
      // clone raso/sem ref da base: cai no comportamento estrito original
      return new Set();
    }
  }

  // 1. Migrations: repo × schema_migrations
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .map((f) => f.slice(0, 14));
  const novasNaPR = migrationsDaPullRequest();
  const dbVersions = new Set((await sql('SELECT version FROM supabase_migrations.schema_migrations')).map((r) => r.version));
  const repoSet = new Set(files);
  const missingInDb = [...repoSet].filter((v) => !dbVersions.has(v) && !novasNaPR.has(v)).sort();
  const pendentesNaPR = [...repoSet].filter((v) => !dbVersions.has(v) && novasNaPR.has(v)).sort();
  const missingInRepo = [...dbVersions].filter((v) => !repoSet.has(v)).sort();
  report.push(`Migrations: repo=${repoSet.size} banco=${dbVersions.size} | faltam no banco=${missingInDb.length} faltam no repo=${missingInRepo.length}`);
  report.push(`Migrations novas nesta PR (aplicar no merge): ${pendentesNaPR.length ? pendentesNaPR.join(', ') : 'nenhuma'}`);
  if (missingInDb.length) {
    failures.push(`Migrations presentes no repo mas NÃO registradas no banco (aplicar ou remover): ${missingInDb.slice(0, 20).join(', ')}${missingInDb.length > 20 ? ' …' : ''}`);
  }
  if (missingInRepo.length) {
    failures.push(`Migrations registradas no banco mas INEXISTENTES no repo: ${missingInRepo.slice(0, 20).join(', ')}`);
  }

  // 2. RLS 100% em public
  const { total, com_rls } = await umaLinha(
    `SELECT count(*) AS total, count(*) FILTER (WHERE c.relrowsecurity) AS com_rls FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r'`,
  );
  report.push(`RLS: ${com_rls}/${total} tabelas com RLS`);
  if (Number(com_rls) !== Number(total)) {
    failures.push(`RLS incompleto: ${total - com_rls} tabela(s) sem RLS (esperado 100% — ver migration 20260905120000)`);
  }

  // 3. Zero grants de escrita para anon
  const anon = await umaLinha(
    `SELECT count(*) AS n FROM information_schema.role_table_grants WHERE grantee='anon' AND table_schema='public' AND privilege_type IN ('INSERT','UPDATE','DELETE','TRUNCATE')`,
  );
  const anonWrites = Number(anon.n);
  report.push(`Grants de escrita para anon: ${anonWrites}`);
  if (anonWrites > 0) {
    failures.push(`${anonWrites} grant(s) de escrita para anon detectado(s) — escalação de privilégio (ver Onda 1 da auditoria)`);
  }

  // 4. Policies de leitura com separação de inquilino (etapa 071)
  const policyRows = await sql(COLETA_SQL);
  let policyBaseline;
  try {
    policyBaseline = JSON.parse(
      readFileSync(join(process.cwd(), 'scripts', 'ci', 'policy-tenant-baseline.json'), 'utf8'),
    );
  } catch (e) {
    failures.push(`baseline de policies ilegível (scripts/ci/policy-tenant-baseline.json): ${e.message}`);
    policyBaseline = { legado: [], public: {}, deny: [] };
  }
  const polic = avaliar(policyRows, policyBaseline);
  report.push(polic.resumo);
  for (const k of polic.classes.legado) report.push(`  policy de leitura herdada sem dono: ${k}`);
  failures.push(...polic.falhas);

  // 5. Objetos declarados nas migrations que o registro de versão não prova
  const migrations = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((nome) => ({ nome, sql: readFileSync(join(MIGRATIONS_DIR, nome), 'utf8') }));
  let objetosBaseline;
  try {
    objetosBaseline = JSON.parse(
      readFileSync(join(process.cwd(), 'scripts', 'ci', 'db-objetos-baseline.json'), 'utf8'),
    );
  } catch (e) {
    failures.push(`baseline de objetos ilegível (scripts/ci/db-objetos-baseline.json): ${e.message}`);
    objetosBaseline = { faltando: {}, cronsSemMigration: [] };
  }
  const objetos = compararObjetos({
    exigidos: objetosDeclarados(migrations.filter((m) => !novasNaPR.has(m.nome.slice(0, 14)))),
    doRepo: objetosDeclarados(migrations),
    banco: await sql(OBJETOS_SQL),
    baseline: objetosBaseline,
  });
  report.push(...objetos.resumo);
  if (objetos.resolvidos.length) {
    report.push(`  já resolvidos, remover da baseline de objetos: ${objetos.resolvidos.join(', ')}`);
  }
  failures.push(...objetos.falhas);

  console.log('── db-drift-check ──');
  for (const line of report) console.log(`  ${line}`);

  if (failures.length) {
    console.error(`\n❌ ${failures.length} invariante(s) de drift violada(s):`);
    for (const f of failures) console.error(`  — ${f}`);
    process.exit(1);
  }
  console.log(
    '\n✅ Sem drift novo (migrations, RLS 100%, zero escrita anon, toda policy de leitura separa inquilino, crons/realtime/índices/CHECKs fora da dívida conhecida presentes).',
  );
} catch (e) {
  // Qualquer erro que chegue aqui interrompeu a medição: 1 é reservado para invariante violada.
  sairSemMedir(e);
}
