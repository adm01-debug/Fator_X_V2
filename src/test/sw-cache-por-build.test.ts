/** O build precisa trocar o nome do cache do sw.js, senão o cache do deploy anterior fica. */
import { describe, it, expect, vi } from 'vitest';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { swCacheVersion } from '../../vite.config';

// Traz esbuild, que não carrega em jsdom, e não participa do que se testa aqui.
vi.mock('lovable-tagger', () => ({ componentTagger: () => null }));

type Gancho = (this: unknown, arg?: unknown) => void;

describe('sw-cache-version', () => {
  it('não roda no build que falhou, para não esconder o erro real', () => {
    expect(swCacheVersion().closeBundle).toBeUndefined();
  });

  it('grava o identificador do build em CACHE_VERSION', () => {
    const outDir = mkdtempSync(path.join(tmpdir(), 'sw-'));
    try {
      copyFileSync('public/sw.js', path.join(outDir, 'sw.js'));
      const plugin = swCacheVersion('abc123');
      (plugin.configResolved as unknown as Gancho)({ root: outDir, build: { outDir: '.' } });
      (plugin.writeBundle as unknown as Gancho)();

      expect(readFileSync(path.join(outDir, 'sw.js'), 'utf8')).toContain(
        "const CACHE_VERSION = 'fator-x-abc123';",
      );
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});
