import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(process.cwd(), 'supabase', 'migrations');
const migrations = readdirSync(DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((nome) => ({ nome, sql: readFileSync(join(DIR, nome), 'utf8') }));
const todas = migrations.map((m) => m.sql).join('\n');

describe('correcoes de banco que nao podem regredir', () => {
  it('chunks.search_vector volta a existir depois da recuperacao do trigger', () => {
    const depois = migrations.filter((m) => m.nome > '20261126230000');
    expect(depois.map((m) => m.sql).join('\n')).toMatch(
      /ALTER TABLE public\.chunks ADD COLUMN IF NOT EXISTS search_vector/i,
    );
  });

  it('set_role_permission e revogada de PUBLIC, nao so de anon', () => {
    expect(todas).toMatch(
      /REVOKE EXECUTE ON FUNCTION public\.set_role_permission\([^)]*\) FROM PUBLIC/i,
    );
  });

  it('compute_experiment_stats libera authenticated so com checagem de membro', () => {
    const ultima = migrations
      .filter((m) => /CREATE OR REPLACE FUNCTION public\.compute_experiment_stats\(/i.test(m.sql))
      .at(-1)!.sql;
    expect(ultima).toMatch(/public\.workspace_members[\s\S]+?user_id = auth\.uid\(\)/);
    expect(ultima).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.compute_experiment_stats\(uuid\) TO authenticated/i,
    );
  });

  it('webhook_events aceita o evento externo do openclaw, sem webhook_id', () => {
    expect(todas).toMatch(
      /ALTER TABLE public\.webhook_events ALTER COLUMN webhook_id DROP NOT NULL/i,
    );
    expect(todas).toMatch(/ON public\.webhook_events \(workspace_id, source, external_event_id\)/i);
  });

  it('banco novo tem as colunas de escopo antes das policies de 20261223181000', () => {
    const antes = migrations
      .filter((m) => m.nome < '20261223181000')
      .map((m) => m.sql)
      .join('\n');
    for (const tabela of ['roles', 'role_permissions']) {
      expect(antes).toMatch(
        new RegExp(
          `ALTER TABLE public\\.${tabela}\\s[^;]*ADD COLUMN IF NOT EXISTS workspace_id`,
          'i',
        ),
      );
    }
  });
});
