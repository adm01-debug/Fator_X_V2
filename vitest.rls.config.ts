/**
 * Vitest config dedicated to RLS persona tests.
 * Runs in Node environment against a real Supabase project.
 * Opt-in: requires SUPABASE_SERVICE_ROLE_KEY in env.
 */
import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/rls/**/*.test.ts'],
    // `setup.ts` carrega a exigencia de credencial (ele lanca quando o ambiente
    // exige RLS e nao tem como rodar). Como setupFiles, isso vale para TODO
    // arquivo de tests/rls/, inclusive um novo que esqueca de importar o modulo
    // — sem isso o guard protege so quem se lembra dele.
    setupFiles: ['tests/rls/setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
});
