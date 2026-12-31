/**
 * Travas das migrations 202612271601xx.
 *
 * O comportamento foi provado num Postgres descartável com a estrutura de produção; aqui fica o que o CI
 * consegue conferir sem banco: que uma migration posterior não reabra o que estas fecharam.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const PASTA = join(process.cwd(), 'supabase', 'migrations');
const arquivos = readdirSync(PASTA)
  .filter((f) => f.endsWith('.sql'))
  .sort();
const ler = (f: string) => readFileSync(join(PASTA, f), 'utf8');
const doLote = arquivos.filter((f) => f >= '202612271601' && f < '202612271611');
/** Teste que só existe depois que a migration de versão `v` entrou. */
const seTem = (v: string) => it.runIf(arquivos.some((f) => f.startsWith(v)));
const semComentario = (sql: string) => sql.replace(/^\s*--.*$/gm, '');

/** Corpo da última definição da função entre todas as migrations (a que vale no banco). */
function ultimaDefinicao(nome: string, trechoDosParametros = ''): string {
  const re = new RegExp(
    `CREATE\\s+(?:OR\\s+REPLACE\\s+)?FUNCTION\\s+${nome.replace('.', '\\.')}\\s*\\(([\\s\\S]*?)AS\\s+\\$(\\w*)\\$([\\s\\S]*?)\\$\\2\\$`,
    'gi',
  );
  let achado = '';
  for (const arquivo of arquivos) {
    for (const m of ler(arquivo).matchAll(re)) {
      if (m[1].includes(trechoDosParametros)) achado = m[0];
    }
  }
  return achado;
}

/** Último GRANT ou REVOKE de EXECUTE que cita a função e `authenticated`. */
function ultimoAcessoDoLogado(funcao: string): 'liberado' | 'fechado' | 'nenhum' {
  let estado: 'liberado' | 'fechado' | 'nenhum' = 'nenhum';
  const re = new RegExp(
    `(GRANT|REVOKE)\\s+(?:ALL|EXECUTE)\\s+ON\\s+FUNCTION\\s+[^;]*public\\.${funcao}\\s*\\([^;]*;`,
    'gi',
  );
  for (const arquivo of arquivos) {
    for (const m of semComentario(ler(arquivo)).matchAll(re)) {
      if (/\bauthenticated\b/i.test(m[0])) {
        estado = m[1].toUpperCase() === 'GRANT' ? 'liberado' : 'fechado';
      }
    }
  }
  return estado;
}

describe('banco, lote 01', () => {
  it('nenhuma migration dos lotes apaga dado, tabela ou coluna, nem agenda limpeza', () => {
    for (const arquivo of doLote) {
      const sql = semComentario(ler(arquivo));
      const foraDasFuncoes = sql.replace(/AS\s+\$(\w*)\$[\s\S]*?\$\1\$/gi, '');
      expect(foraDasFuncoes, arquivo).not.toMatch(
        /\b(DELETE\s+FROM|TRUNCATE\s+(TABLE\s+)?public|DROP\s+TABLE)\b/i,
      );
      expect(sql, arquivo).not.toMatch(/\bDROP\s+COLUMN\b/i);
      expect(sql, arquivo).not.toMatch(
        /cron\.schedule\([^)]*(prune|purge|retention|cleanup|drop_old)/i,
      );
    }
  });

  it('toda função SECURITY DEFINER dos lotes fixa o search_path', () => {
    for (const arquivo of doLote) {
      for (const m of ler(arquivo).matchAll(/CREATE (?:OR REPLACE )?FUNCTION[\s\S]*?AS \$\w*\$/g)) {
        if (/SECURITY DEFINER/.test(m[0])) expect(m[0], arquivo).toMatch(/SET search_path/);
      }
    }
  });

  seTem('20261227160101')('gravação em chunks não passa por coluna que não existe', () => {
    let ligado = false;
    for (const arquivo of arquivos) {
      const sql = semComentario(ler(arquivo));
      if (/CREATE TRIGGER trg_chunks_search_vector/i.test(sql)) ligado = true;
      else if (/DROP TRIGGER IF EXISTS trg_chunks_search_vector/i.test(sql)) ligado = false;
    }
    expect(ligado).toBe(false);
    expect(ultimaDefinicao('public.hybrid_search', 'query_text text')).toContain('c.bm25_tsvector');
  });

  seTem('20261227160103')('os seis resumos de painel respondem só pelo próprio workspace', () => {
    for (const funcao of [
      'get_asset_summary',
      'get_bcp_summary',
      'get_change_summary',
      'get_ir_summary',
      'get_vendor_summary',
      'get_secrets_status_summary',
    ]) {
      const def = ultimaDefinicao(`public.${funcao}`);
      expect(def, funcao).toContain("coalesce(auth.role(), '') = 'service_role'");
      expect(def, funcao).not.toContain('request.jwt.claim.role');
    }
  });

  seTem('20261227160103')(
    'relatório de conformidade só confere sozinho o controle de catálogo',
    () => {
      expect(ultimaDefinicao('public.generate_compliance_report')).toMatch(
        /_control\.workspace_id IS NULL AND _control\.user_id IS NULL THEN\s+BEGIN\s+EXECUTE _control\.auto_check_query/,
      );
    },
  );
});
