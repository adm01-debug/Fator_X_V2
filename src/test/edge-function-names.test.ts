/**
 * O cron-executor so dispara para nomes do deployment-manifest, que vai no pacote da edge.
 * Function criada ou removida sem regenerar o manifesto quebra aqui.
 *
 * O manifesto e lido por fs (e nao por `loadKnownFunctions`, que depende de `Deno`
 * e nao roda no Vitest).
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('deployment-manifest', () => {
  it('cobre exatamente os diretorios de supabase/functions', () => {
    const root = resolve(process.cwd(), 'supabase/functions');
    const dirs = readdirSync(root)
      .filter((d) => d !== '_shared' && existsSync(resolve(root, d, 'index.ts')))
      .sort();

    const manifest = JSON.parse(
      readFileSync(resolve(process.cwd(), 'supabase/deployment-manifest.json'), 'utf8'),
    ) as { functions?: Array<{ name?: string }> };
    const nomes = (manifest.functions ?? []).map((f) => f.name ?? '').filter(Boolean).sort();

    expect(nomes).toEqual(dirs);
  });
});
