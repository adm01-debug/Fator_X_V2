/**
 * Etapa NOVO-09 — `audit_trigger_fn` existia e não auditava nada: nenhum trigger
 * a chamava e a função gravava na trilha legada `audit_log`, fora das políticas.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(
  resolve(
    __dirname,
    '../../supabase/migrations/20261215030000_auditoria_de_tabela_sensivel_na_trilha.sql',
  ),
  'utf8',
);

describe('auditoria genérica de tabela', () => {
  it('grava na trilha particionada viva, não na legada', () => {
    expect(sql).toContain('INSERT INTO public.audit_log_v2');
    expect(sql).not.toMatch(/INSERT INTO public\.audit_log\s/);
  });

  it('cria o trigger em cada tabela sensível e tolera tabela ausente', () => {
    for (const tabela of [
      'agents',
      'workspace_secrets',
      'budgets',
      'guardrail_policies',
      'deploy_connections',
    ]) {
      expect(sql).toContain(`'${tabela}'`);
    }
    expect(sql).toContain('to_regclass');
    expect(sql).toContain('CREATE TRIGGER trg_audit_%s AFTER INSERT OR UPDATE OR DELETE');
  });

  it('não inventa autor quando não há sessão', () => {
    expect(sql).toContain('IF auth.uid() IS NULL THEN');
  });

  it('mantém search_path fixo e fecha a execução para o cliente', () => {
    expect(sql).toContain('SET search_path = public, pg_catalog');
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.audit_trigger_fn() FROM PUBLIC, anon, authenticated;',
    );
  });
});
