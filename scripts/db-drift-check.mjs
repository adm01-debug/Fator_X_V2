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
 * Este script consulta o banco de produção direto no Postgres (SUPABASE_DB_URL,
 * via psql) ou, na falta dela, via MCP (URL em DB_MCP_URL), e valida as invariantes:
 * e valida três invariantes:
 *   1. Toda migration do repo está registrada no banco (e vice-versa);
 *   2. RLS cobertura = 100% das tabelas public;
 *   3. Zero grants de escrita (INSERT/UPDATE/DELETE/TRUNCATE) para anon;
 *   4. (etapa 071) Nenhuma policy de leitura em public sem separação de inquilino
 *      — as três de cima passavam verdes no caso INT-01, em que a RLS estava ligada
 *      e a policy lia linha de outro cliente. A lógica está em scripts/ci/db-policy-tenant.mjs.
 *
 * Exit 1 com relatório se qualquer invariante quebrar.
 *
 * Códigos de saída (etapa 064 do docs/qa/04-PLANO.md) — "não consegui medir" e
 * "medi e está tudo bem" não podem compartilhar o mesmo código:
 *   0  mediu e está tudo certo
 *   1  invariante de drift violada (problema real do banco)
 *   2  secret DB_MCP_URL ausente ou vazio (problema de configuração)
 *   3  não foi possível falar com o MCP (problema de conectividade)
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

const MCP_URL = process.env.DB_MCP_URL;
// Caminho primário: conexão Postgres direta. O Worker do MCP do banco foi removido e o
// job obrigatório do CI passou a reprovar em toda PR por falha de conectividade (HTTP 404)
// — "não consegui medir" não pode bloquear merge para sempre.
const DB_URL = process.env.SUPABASE_DB_URL;
const MIGRATIONS_DIR = join(process.cwd(), 'supabase', 'migrations');

const ALLOW_SKIP = process.argv.includes('--allow-skip') || process.env.DB_DRIFT_ALLOW_SKIP === '1';
const NOT_CI = process.env.GITHUB_ACTIONS !== 'true';

if (!DB_URL && !MCP_URL) {
  const msg = 'DB_MCP_URL não configurado — db-drift-check não verificou nada.';
  if (!NOT_CI && !ALLOW_SKIP) {
    // Sem o secret no CI, o check obrigatório ficaria verde sem medir.
    console.error(`::error::${msg} Configure o secret ou passe --allow-skip conscientemente.`);
    process.exit(2);
  }
  console.log(NOT_CI ? `::warning::${msg} (pulado em ambiente local).` : `::warning::${msg} (--allow-skip).`);
  process.exit(0);
}

// Um erro ao falar com o MCP nunca pode sair como 1 (invariante violada): o
// veredito é "não consegui medir", não "o banco está errado".
class McpIndisponivel extends Error {}

function sairSemMedir(erro) {
  console.error(`::error::db-drift-check NÃO verificou o banco: ${erro.message}`);
  console.error('Isto é falha de conectividade/configuração do MCP, não drift de banco.');
  process.exit(3);
}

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

// --- Caminho primario: psql direto no Postgres ------------------------------
// -tA (sem cabecalho/alinhamento) + json_agg devolve array de objetos, o mesmo
// contrato do caminho MCP. Toda consulta roda em transacao READ ONLY: o guard
// nunca escreve. psql ausente -> cai no MCP.
function psqlAtivo() {
  if (!DB_URL) return false;
  try {
    execFileSync('psql', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const VIA_PSQL = psqlAtivo();

function sqlViaPsql(query) {
  // -A (unaligned) + -t (sem cabecalho) deixam a saida em UMA linha. O wrap em
  // json_agg preserva o formato array de objetos que o resto do script consome.
  // O ';' final e removido para o wrap nao gerar ';;'.
  const corpo = query.trim().replace(/;\s*$/, '');
  const envolvido = `SELECT COALESCE(json_agg(q), '[]'::json) FROM (${corpo}) q;`;
  let saida;
  try {
    saida = execFileSync(
      'psql',
      [DB_URL, '-tA', '-q', '-v', 'ON_ERROR_STOP=1', '-c',
       `BEGIN READ ONLY; SET LOCAL statement_timeout = '120s'; ${envolvido} COMMIT;`],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] },
    );
  } catch (e) {
    const detalhe = (e.stderr || e.message || '').toString().trim().split('\n')[0];
    throw new McpIndisponivel(`psql falhou: ${detalhe}`);
  }
  const bruto = saida.trim();
  if (!bruto) return [];
  return JSON.parse(bruto);
}

async function sql(query) {
  if (VIA_PSQL) return sqlViaPsql(query);
  const result = await rpc('tools/call', {
    name: 'supabase_db_query',
    arguments: { query, read_only: true },
  });
  const text = result?.content?.[0]?.text;
  if (text === undefined) throw new Error(`Resposta MCP inesperada: ${JSON.stringify(result).slice(0, 400)}`);
  const parsed = JSON.parse(text);
  return parsed.results?.[0]?.rows ?? parsed.rows ?? [];
}

try {
  // ── Handshake MCP (Streamable HTTP exige initialize + initialized) ──
  const init = VIA_PSQL ? { serverInfo: { name: 'psql direto' } } : await rpc('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'ci-db-drift-check', version: '1.0.0' },
  });
  console.log(`MCP conectado: ${init?.serverInfo?.name ?? 'desconhecido'} ${init?.serverInfo?.version ?? ''}`.trim());
  if (!VIA_PSQL) await rpc('notifications/initialized', {}, true);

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
  const rlsRows = await sql(
    `SELECT count(*) AS total, count(*) FILTER (WHERE c.relrowsecurity) AS com_rls FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r'`,
  );
  const { total, com_rls } = rlsRows[0];
  report.push(`RLS: ${com_rls}/${total} tabelas com RLS`);
  if (Number(com_rls) !== Number(total)) {
    failures.push(`RLS incompleto: ${total - com_rls} tabela(s) sem RLS (esperado 100% — ver migration 20260905120000)`);
  }

  // 3. Zero grants de escrita para anon
  const anonRows = await sql(
    `SELECT count(*) AS n FROM information_schema.role_table_grants WHERE grantee='anon' AND table_schema='public' AND privilege_type IN ('INSERT','UPDATE','DELETE','TRUNCATE')`,
  );
  const anonWrites = Number(anonRows[0].n);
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

  console.log('── db-drift-check ──');
  for (const line of report) console.log(`  ${line}`);

  if (failures.length) {
    console.error(`\n❌ ${failures.length} invariante(s) de drift violada(s):`);
    for (const f of failures) console.error(`  — ${f}`);
    process.exit(1);
  }
  console.log(
    '\n✅ Banco sincronizado com o repositório (migrations, RLS 100%, zero escrita anon, toda policy de leitura separa inquilino).',
  );
} catch (e) {
  if (e instanceof McpIndisponivel) sairSemMedir(e);
  throw e;
}
