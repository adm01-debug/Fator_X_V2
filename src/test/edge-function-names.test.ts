/**
 * O cron-executor só dispara para nomes de `EDGE_FUNCTION_NAMES`, que vai no pacote da edge.
 * Function criada ou removida sem atualizar a lista quebra aqui.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { EDGE_FUNCTION_NAMES } from '../../supabase/functions/_shared/edgeFunctionNames';
import { loadKnownFunctions } from '../../supabase/functions/_shared/scheduleTarget';

describe('EDGE_FUNCTION_NAMES', () => {
  it('é igual aos diretórios de supabase/functions', async () => {
    const root = resolve(process.cwd(), 'supabase/functions');
    const dirs = readdirSync(root).filter(
      (d) => d !== '_shared' && existsSync(resolve(root, d, 'index.ts')),
    );
    expect([...EDGE_FUNCTION_NAMES].sort()).toEqual(dirs.sort());
    await expect(loadKnownFunctions()).resolves.toEqual(new Set(dirs));
  });
});
