/**
 * Guard: o boot avisa quando falta `VITE_*` obrigatória — e não derruba o app.
 *
 * O estado anterior, medido em 17/12/2026: `src/config/env.ts` rodava `validateEnv()` no
 * load do módulo e **lançava**. Por isso nenhum arquivo o importava (inalcançável a partir
 * de `src/main.tsx`) e, na prática, nada validava ambiente: `client.ts:5` cai em
 * `https://placeholder.supabase.co` em silêncio, então uma `VITE_SUPABASE_URL` errada no
 * Vercel virava app em branco sem uma linha de log.
 *
 * Este guard trava os dois jeitos de perder isso: o módulo voltar a lançar no load, e o
 * `main.tsx` deixar de chamar o relatório.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const RAIZ = resolve(__dirname, '../..');
const MAIN = readFileSync(resolve(RAIZ, 'src/main.tsx'), 'utf8');

vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('env — relatório no boot', () => {
  it('main.tsx chama reportEnvStatus antes de renderizar', () => {
    expect(MAIN).toMatch(/import\s*\{\s*reportEnvStatus\s*\}\s*from\s*["']\.\/config\/env["']/);
    expect(MAIN).toContain('reportEnvStatus();');
    expect(MAIN.indexOf('reportEnvStatus();')).toBeLessThan(MAIN.indexOf('createRoot('));
  });

  it('importar o módulo não lança, mesmo sem nenhuma env var', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '');
    const mod = await import('@/config/env');
    expect(mod.isEnvValid).toBe(false);
    expect(mod.missingEnvVars()).toEqual(['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY']);
  });

  it('reportEnvStatus devolve o que falta e registra no log, sem lançar', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'chave');
    const mod = await import('@/config/env');
    const { logger } = await import('@/lib/logger');
    expect(mod.reportEnvStatus()).toEqual(['VITE_SUPABASE_URL']);
    expect(logger.error).toHaveBeenCalled();
  });

  it('com as duas presentes não registra nada e isEnvValid é true', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://exemplo.supabase.co');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'chave');
    const mod = await import('@/config/env');
    const { logger } = await import('@/lib/logger');
    vi.mocked(logger.error).mockClear();
    expect(mod.isEnvValid).toBe(true);
    expect(mod.reportEnvStatus()).toEqual([]);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('o projeto oficial é o default do PROJECT_ID', async () => {
    vi.stubEnv('VITE_SUPABASE_PROJECT_ID', '');
    const mod = await import('@/config/env');
    expect(mod.env.SUPABASE_PROJECT_ID).toBe('qdlnzopxrlsoljcrcmzv');
  });
});
