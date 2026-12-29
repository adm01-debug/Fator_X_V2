/**
 * `validateApiKey` (`supabase/functions/_shared/auth.ts`) recusa chave vencida.
 * Só as dependências remotas do módulo Deno são trocadas; a função testada é a real.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const banco = vi.hoisted(() => ({ linha: null as Record<string, unknown> | null }));

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', () => ({
  createClient: () => {
    const consulta = {
      select: () => consulta,
      eq: () => consulta,
      maybeSingle: async () => ({ data: banco.linha, error: null }),
    };
    return { from: () => consulta };
  },
}));
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.every((byte, i) => byte === b[i]),
}));

// Caminho em variável: o `tsc` do front não deve seguir o import para dentro do módulo Deno.
const MODULO = '../../supabase/functions/_shared/auth';
let validateApiKey: (req: Request) => Promise<unknown>;

const CHAVE = 'nxs_teste';
let hash = '';

beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: () => 'valor-de-teste' } });
  ({ validateApiKey } = await import(/* @vite-ignore */ MODULO));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(CHAVE));
  hash = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
});
afterAll(() => vi.unstubAllGlobals());

const validar = (expiresAt: string | null) => {
  banco.linha = { workspace_id: 'w1', agent_id: null, key_hash: hash, expires_at: expiresAt };
  return validateApiKey(new Request('https://x.test', { headers: { 'x-api-key': CHAVE } }));
};

describe('validateApiKey: validade', () => {
  it('aceita chave sem data de expiração', async () => {
    await expect(validar(null)).resolves.toMatchObject({ valid: true, workspaceId: 'w1' });
  });

  it('aceita chave com expiração futura', async () => {
    const amanha = new Date(Date.now() + 86_400_000).toISOString();
    await expect(validar(amanha)).resolves.toMatchObject({ valid: true });
  });

  it.each([new Date(Date.now() - 1000).toISOString(), 'data-ilegivel'])(
    'recusa chave com expires_at %s',
    async (expiresAt) => {
      await expect(validar(expiresAt)).resolves.toEqual({
        valid: false,
        workspaceId: null,
        agentId: null,
      });
    },
  );
});
