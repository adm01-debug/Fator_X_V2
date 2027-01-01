/**
 * Arquivamento do bloqueio vencido (20270101100000): a limpeza diaria guarda em vez de apagar.
 * Le a migration e a volta, entao o texto SQL e o que vai a producao.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const raiz = join(__dirname, '..', '..', 'supabase');
const migracao = readFileSync(
  join(raiz, 'migrations', '20270101100000_arquivar_lockout_vencido.sql'),
  'utf8',
);
const volta = readFileSync(
  join(raiz, 'voltas', 'volta-20270101100000-arquivar_lockout_vencido.sql'),
  'utf8',
);

describe('migration de arquivamento de lockout vencido', () => {
  it('cria as colunas de arquivamento e o indice de historico', () => {
    expect(migracao).toMatch(/ADD COLUMN IF NOT EXISTS archived_at timestamptz/);
    expect(migracao).toMatch(/ADD COLUMN IF NOT EXISTS archive_reason text/);
    expect(migracao).toMatch(/CREATE INDEX IF NOT EXISTS idx_lockouts_archived_at/);
  });

  it('a rotina de limpeza marca o vencido em vez de apagar account_lockouts', () => {
    const rotina = migracao.slice(
      migracao.indexOf('FUNCTION public.cleanup_auth_attempts'),
      migracao.indexOf('COMMENT ON FUNCTION public.cleanup_auth_attempts'),
    );
    expect(rotina).toMatch(/UPDATE public\.account_lockouts\s+SET archived_at = coalesce\(archived_at, now\(\)\)/);
    expect(rotina).not.toMatch(/DELETE FROM public\.account_lockouts/);
    expect(rotina).toMatch(/DELETE FROM public\.ip_rate_limits/);
  });

  it('a tela de ativos filtra o arquivado e existe o historico', () => {
    expect(migracao).toMatch(/l\.archived_at IS NULL/);
    expect(migracao).toMatch(/FUNCTION public\.admin_list_account_lockouts_archived/);
    expect(migracao).toMatch(/FUNCTION public\.restore_account_lockout/);
  });

  it('a volta devolve o DELETE e remove as funcoes novas', () => {
    expect(volta).toMatch(/DELETE FROM public\.account_lockouts/);
    // A volta so apaga o vencido NAO arquivado: o historico arquivado nunca e apagado.
    expect(volta).toMatch(/DELETE FROM public\.account_lockouts\s+WHERE[^;]*archived_at IS NULL/);
    expect(volta).toMatch(/DROP FUNCTION IF EXISTS public\.restore_account_lockout\(uuid\)/);
    expect(volta).toMatch(/DROP FUNCTION IF EXISTS public\.admin_list_account_lockouts_archived\(uuid\)/);
  });
});
