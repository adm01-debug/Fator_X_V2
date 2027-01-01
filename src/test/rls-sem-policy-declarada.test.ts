/**
 * RLS ligado sem policy é negação implícita: indistinguível de policy esquecida.
 * As nove tabelas nesse estado em produção passam a declarar a negação.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const sql = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261229500100_rls_sem_policy_declara_negacao.sql'),
  'utf8',
);

describe('policies de negação explícita', () => {
  it('cobre as nove tabelas', () => {
    for (const tabela of [
      'evento_destino',
      'evento_entrega',
      'evento_inbox',
      'evento_outbox',
      'platform_admins',
      'rate_limit_hits',
      'security_config',
      'trace_events_v2',
      'user_filter_preferences_old',
    ]) {
      expect(sql).toContain(`'${tabela}'`);
    }
  });

  it('só nega: nenhuma linha fica visível nem gravável pela API', () => {
    expect(sql).toContain('using (false) with check (false)');
    expect(sql).not.toMatch(/using \(true\)|^\s*grant\b|disable row level security/im);
  });
});
