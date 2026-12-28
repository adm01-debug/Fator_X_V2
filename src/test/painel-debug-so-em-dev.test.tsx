/**
 * Etapa 290 do `docs/qa/04-PLANO.md` (DEBUG-01).
 *
 * O painel de cache de signed URLs era montado sempre, e se autoprotegia em runtime por
 * `?debugSignedUrls=1` ou localStorage -- ou seja, qualquer visitante, inclusive
 * deslogado em `/auth` (ele monta antes do BrowserRouter), podia abrir a telemetria e
 * clicar em "limpar cache". Protecao em runtime dentro do bundle e opt-in, nao protecao:
 * a condicao passou para a montagem, que o Vite elimina no build de producao.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const APP = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
const PAINEL = fs.readFileSync(
  path.join(ROOT, 'src/components/debug/SignedUrlCacheDebugPanel.tsx'),
  'utf8',
);

describe('painel de debug não vai para produção (etapa 290)', () => {
  it('a montagem está condicionada a import.meta.env.DEV', () => {
    expect(APP).toContain('{import.meta.env.DEV && <SignedUrlCacheDebugPanel />}');
    // Sem condição, o painel voltaria a ser montado para todo visitante.
    expect(APP).not.toMatch(/^\s*<SignedUrlCacheDebugPanel \/>\s*$/m);
  });

  it('a autoproteção em runtime continua intacta (DEV e Playwright dependem dela)', () => {
    expect(PAINEL).toContain('navigator.webdriver');
    expect(PAINEL).toMatch(/if \(!enabled\) return null;/);
  });

  it('o cache de verdade não foi alterado: clear/reset seguem exportados', () => {
    const cache = fs.readFileSync(path.join(ROOT, 'src/lib/signedUrlCache.ts'), 'utf8');
    expect(cache).toContain('export function clearSignedUrlCache');
    expect(cache).toContain('resetSignedUrlCacheStats');
  });
});
