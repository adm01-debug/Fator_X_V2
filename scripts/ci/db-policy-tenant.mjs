#!/usr/bin/env node
/**
 * db-policy-tenant.mjs — Etapa 071 do docs/qa/04-PLANO.md
 *
 * Invariante 4 do `scripts/db-drift-check.mjs`: a RLS pode estar ligada em 100% das
 * tabelas e mesmo assim uma policy devolver o inquilino errado. O caso real (INT-01)
 * passaria nas três invariantes antigas: RLS ligada, escrita só para `authenticated`,
 * zero grants para `anon` — e a policy lia dado de outro cliente.
 *
 * Regra: em `public`, nenhuma policy PERMISSIVA de SELECT/ALL pode ter predicado que
 * não mencione o dono da linha (`workspace_id`, `user_id`, `owner_id`, `agent_id`,
 * `created_by`) nem `auth.uid()`.
 *
 * Por que só SELECT/ALL: `WITH CHECK` de INSERT com `(true)` é o padrão das 210 tabelas
 * deste repositório e é contido pelo `SELECT` (que já separa inquilino) — a linha é
 * gravada e não é lida por ninguém de fora. O que expõe dado é o predicado de leitura.
 *
 * Duas listas de exceção, ambas explícitas e por linha:
 *  - `deny`: a policy NEGA tudo (`false`). Não expõe nada.
 *  - `public`: leitura aberta por desenho do produto (help center publicado, rate limit…).
 *    Toda entrada precisa de motivo escrito.
 *
 * Ratchet (mesmo desenho de `adr006-baseline.json`): o baseline grava todas as policies
 * atuais. Uma policy NOVA sem separação de inquilino reprova; remover uma do baseline
 * também reprova, para o arquivo não virar depósito de exceções mortas. As permissivas
 * de leitura que JÁ existem não estão liberadas: entram em `legado`, que é impresso como
 * inventário — o que falta corrigir.
 *
 * Uso:
 *   node scripts/ci/db-policy-tenant.mjs --rows <arquivo.json> [--baseline <arquivo>]
 * onde <arquivo.json> é `[{ "tbl", "polname", "polcmd", "expr" }]` vindo da consulta
 * `COLETA_SQL` (o db-drift-check já a roda; este módulo não fala com o banco).
 *
 * Códigos de saída: 0 conforme · 1 violação · 2 baseline ausente/ilegível.
 */
import { readFileSync, writeFileSync } from 'node:fs';

export const COLETA_SQL = `SELECT c.relname AS tbl, p.polname, p.polcmd::text AS polcmd,
       coalesce(pg_get_expr(p.polqual, p.polrelid), '(true)') AS expr,
       (p.polroles = ARRAY[(SELECT oid FROM pg_roles WHERE rolname = 'service_role')]::oid[]) AS so_service_role
FROM pg_policy p
JOIN pg_class c ON c.oid = p.polrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND p.polpermissive
ORDER BY 1, 2`;

/**
 * Predicado de leitura que separa inquilino: a coluna de dono OU `auth.uid()` ligado a uma
 * coluna/relação. `auth.uid() IS NOT NULL` sozinho NÃO separa — é o achado INT-01: diz
 * "estou logado", não "esta linha é minha". Por isso a comparação é exigida explicitamente,
 * e com a coluna ou o `auth.uid()` EM UM DOS LADOS dela: o `pg_get_expr` devolve o predicado
 * inteiro numa linha, então procurar um `=` solto antes do `auth.uid()` aprovava
 * `((is_published = true) AND (auth.uid() IS NOT NULL))`, e `IN` sem borda casava o fim de
 * `admin(`/`domain`. Coluna só citada (`created_by IS NOT NULL`) também não separa.
 */
const DONO = '(?:workspace_id|user_id|owner_id|agent_id|created_by)';
const COMPARADOR = '(?:=|<>|!=|\\bIN\\b)';
const FECHA = '(?:\\)|::\\w+)*';
const COLUNA_COMPARADA = new RegExp(
  `\\b${DONO}\\b${FECHA}\\s*${COMPARADOR}|${COMPARADOR}\\s*(?:ANY\\s*)?[\\s(]*(?:\\w+\\.)*${DONO}\\b`,
  'i',
);
const UID_COMPARADO = new RegExp(
  `auth\\.uid\\(\\)(?:\\s+AS\\s+\\w+)?${FECHA}\\s*${COMPARADOR}|${COMPARADOR}[\\s(]*(?:SELECT\\s+)?auth\\.uid\\(\\)`,
  'i',
);
/**
 * `is_workspace_admin(auth.uid(), workspace_id)`: a função recebe a coluna de dono da linha e
 * compara lá dentro. A forma de UM argumento (`is_workspace_admin(auth.uid())`) só confere o
 * papel do usuário, não o inquilino da linha — essa não entra aqui.
 */
const DONO_NO_AUTORIZADOR = new RegExp(
  `\\bis_workspace_\\w+\\((?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*?\\b${DONO}\\b`,
  'i',
);
const SINAL_DE_DONO = {
  test: (expr) => COLUNA_COMPARADA.test(expr) || UID_COMPARADO.test(expr) || DONO_NO_AUTORIZADOR.test(expr),
};
/** Predicado que nega tudo (texto como o `pg_get_expr` devolve). */
const NEGA_TUDO = /^(\(?\s*(false|'f'|'false')\s*\)?)$/i;
/** Comandos cujo predicado libera leitura de linha. `w` é update e `d` delete. */
const LEITURA = new Set(['r', '*']);
/**
 * `service_role` ignora RLS: uma policy `TO service_role` não libera nada que a chave de
 * serviço já não pudesse fazer. Tratá-la como exposição seria falso positivo garantido.
 */
const soServiceRole = (row) => row.so_service_role === true || row.so_service_role === 't';

export function chave(row) {
  return `${row.tbl}.${row.polname}`;
}

const normaliza = (v) => String(v ?? '').trim();

/**
 * Classifica cada policy em: `separada` (tem dono), `publica` (exceção com motivo),
 * `nega` (exceção deny), `legado` (permissiva de leitura anterior ao guard — inventário)
 * ou `violacao` (nova, sem dono e sem exceção).
 */
export function classificar(rows, baseline) {
  const publicas = new Set(Object.keys(baseline.public ?? {}));
  const nega = new Set(baseline.deny ?? []);
  const legado = new Set(baseline.legado ?? []);
  const out = { separada: [], publica: [], nega: [], legado: [], violacao: [] };
  for (const row of rows) {
    const k = chave(row);
    const expr = normaliza(row.expr);
    if (NEGA_TUDO.test(expr)) {
      out.nega.push(k);
    } else if (soServiceRole(row)) {
      // só a chave de serviço alcança: nada novo exposto, e ela ignora RLS por definição.
      out.nega.push(k);
    } else if (SINAL_DE_DONO.test(expr)) {
      out.separada.push(k);
    } else if (!LEITURA.has(normaliza(row.polcmd))) {
      // INSERT/UPDATE/DELETE sem dono no predicado: contido pelo SELECT da mesma tabela.
      out.separada.push(k);
    } else if (publicas.has(k)) {
      out.publica.push(k);
    } else if (nega.has(k)) {
      out.nega.push(k);
    } else if (legado.has(k)) {
      out.legado.push(k);
    } else {
      out.violacao.push(k);
    }
  }
  return out;
}

/** Policies do baseline que sumiram do banco — exceção morta ou policy renomeada. */
export function excecoesOrfas(rows, baseline) {
  const atuais = new Set(rows.map(chave));
  const declaradas = [
    ...Object.keys(baseline.public ?? {}),
    ...(baseline.deny ?? []),
    ...(baseline.legado ?? []),
  ];
  return declaradas.filter((k) => !atuais.has(k)).sort();
}

export function avaliar(rows, baseline) {
  const classes = classificar(rows, baseline);
  const orfas = excecoesOrfas(rows, baseline);
  const falhas = [];
  if (classes.violacao.length) {
    falhas.push(
      `${classes.violacao.length} policy(s) nova(s) de leitura sem separação de inquilino: ${classes.violacao.join(', ')}`,
    );
  }
  if (orfas.length) {
    falhas.push(
      `${orfas.length} exceção(ões) do baseline que não existem mais no banco (remova a linha): ${orfas.join(', ')}`,
    );
  }
  for (const k of Object.keys(baseline.public ?? {})) {
    if (!normaliza(baseline.public[k])) falhas.push(`exceção pública ${k} sem motivo escrito`);
  }
  return {
    classes,
    orfas,
    falhas,
    resumo: `Policies: ${rows.length} total | ${classes.separada.length} com dono | ${classes.publica.length} públicas por desenho | ${classes.legado.length} permissivas de leitura herdadas | ${classes.violacao.length} novas sem dono`,
  };
}

function lerJson(caminho) {
  try {
    return JSON.parse(readFileSync(caminho, 'utf8'));
  } catch (e) {
    console.error(`❌ não consegui ler ${caminho}: ${e.message}`);
    process.exit(2);
  }
}

function arg(nome, fallback) {
  const i = process.argv.indexOf(nome);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const ehPrincipal = Boolean(process.argv[1]) && process.argv[1].replace(/\\/g, '/').endsWith('db-policy-tenant.mjs');
if (ehPrincipal) {
  const rowsPath = arg('--rows');
  const baselinePath = arg('--baseline', 'scripts/ci/policy-tenant-baseline.json');
  if (!rowsPath) {
    console.error('uso: node scripts/ci/db-policy-tenant.mjs --rows rows.json [--baseline baseline.json]');
    process.exit(2);
  }
  const rows = lerJson(rowsPath);
  const baseline = lerJson(baselinePath);
  const r = avaliar(rows, baseline);
  if (process.argv.includes('--baseline-out')) {
    writeFileSync(
      baselinePath,
      JSON.stringify(
        {
          schemaVersion: 1,
          generatedAt: new Date().toISOString().slice(0, 10),
          legado: r.classes.legado.sort(),
          public: baseline.public ?? {},
          deny: r.classes.nega.sort(),
        },
        null,
        2,
      ) + '\n',
      'utf8',
    );
    console.log(`baseline reescrito em ${baselinePath}`);
  }
  console.log('── db-policy-tenant ──');
  console.log(`  ${r.resumo}`);
  for (const [k, motivo] of Object.entries(baseline.public ?? {})) console.log(`  pública por desenho: ${k} — ${motivo}`);
  for (const k of r.classes.legado) console.log(`  herdada sem dono (inventário): ${k}`);
  if (r.falhas.length) {
    console.error(`\n❌ ${r.falhas.length} violação(ões):`);
    for (const f of r.falhas) console.error(`  — ${f}`);
    process.exit(1);
  }
  console.log('\n✅ Nenhuma policy de leitura nova sem separação de inquilino.');
}
