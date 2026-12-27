/**
 * Catraca das leituras diretas de VITE_SUPABASE_* em src/: roda o guard de scripts/ci contra o
 * baseline, para que leitura nova reprove no job de testes.
 */
import { execFileSync } from 'node:child_process';
import { describe, it, expect } from 'vitest';

describe('leituras diretas de VITE_SUPABASE_* em src/', () => {
  it('não passam do baseline registrado', () => {
    const saida = execFileSync(
      process.execPath,
      ['scripts/ci/check-supabase-url-import-meta.mjs'],
      { encoding: 'utf8', stdio: 'pipe' },
    );
    expect(saida).toMatch(/^OK/);
  });
});
