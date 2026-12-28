import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATIONS = join(process.cwd(), 'supabase', 'migrations');

function todasAsMigrations(): string {
  return readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .map((f) => readFileSync(join(MIGRATIONS, f), 'utf8'))
    .join('\n');
}

describe('colunas usadas por funcoes SQL existem em alguma migration', () => {
  // A etapa 172 le `documents.workspace_id`. A coluna existe em producao (esta
  // em types.ts), mas a reconciliacao de 20261126234500 a omitiu: um replay
  // limpo quebrava com SQLSTATE 42703 e o Supabase Preview ficava vermelho.
  it('documents.workspace_id e criada por migration', () => {
    const sql = todasAsMigrations();
    const criada = /public\.documents\s+ADD COLUMN IF NOT EXISTS workspace_id/i.test(sql);
    expect(criada).toBe(true);
  });

  it('a migration corretiva e aditiva e nao apaga dado', () => {
    const arquivo = '20261207020000_documents_workspace_id_reconciliacao.sql';
    const sql = readFileSync(join(MIGRATIONS, arquivo), 'utf8');
    expect(sql).toMatch(/ALTER TABLE IF EXISTS public\.documents/i);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS workspace_id/i);
    expect(sql).not.toMatch(/\bDROP\s+COLUMN\b/i);
    expect(sql).not.toMatch(/\bDELETE\s+FROM\b/i);
  });
});
