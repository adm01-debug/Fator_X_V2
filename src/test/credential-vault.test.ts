/**
 * credentialVaultService tests
 *
 * Covers: encryptData/decryptData (crypto round-trip),
 * CREDENTIAL_TEMPLATES constant.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { encryptData, decryptData, CREDENTIAL_TEMPLATES } from '@/services/credentialVaultService';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: 'u1' } } })) },
  },
}));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { rpc: vi.fn() },
}));

// encryptData / decryptData (Supabase Vault, server-side)

describe('credentialVaultService - credenciais no Vault do servidor', () => {
  const store = new Map<string, string>();
  let rpcCalls: { name: string; args: Record<string, unknown> }[] = [];

  beforeEach(() => {
    store.clear();
    rpcCalls = [];
    vi.mocked(supabaseExternal.rpc).mockImplementation((async (
      name: string,
      args: Record<string, unknown>,
    ) => {
      rpcCalls.push({ name, args });
      if (name === 'vault_create_credential') {
        const id = crypto.randomUUID();
        store.set(id, args._plaintext as string);
        return { data: `vault:${id}`, error: null };
      }
      if (name === 'vault_read_credential') {
        const ref = args._ref as string;
        const id = ref.startsWith('vault:') ? ref.slice(6) : '';
        return { data: store.get(id) ?? null, error: null };
      }
      if (name === 'vault_update_credential') {
        const ref = args._ref as string;
        store.set(ref.slice(6), args._plaintext as string);
        return { data: ref, error: null };
      }
      return { data: null, error: { message: 'rpc desconhecida' } };
    }) as never);
  });

  it('devolve uma referencia do Vault e nao o segredo', async () => {
    const encrypted = await encryptData({ api_key: 'sk-12345', secret: 'mysecret' });
    expect(encrypted).toMatch(/^vault:[0-9a-f-]{36}$/);
    expect(encrypted).not.toContain('sk-12345');
  });

  it('faz round-trip de credencial aninhada', async () => {
    const original = {
      host: 'db.example.com',
      port: 5432,
      user: 'admin',
      password: 'p@ssw0rd!',
      ssl: true,
      empty: null,
    };
    const decrypted = await decryptData(await encryptData(original));
    expect(decrypted).toEqual(original);
  });

  it('usa a RPC do servidor em vez de cifrar no navegador', async () => {
    await encryptData({ key: 'value' });
    expect(rpcCalls.map((c) => c.name)).toContain('vault_create_credential');
    expect(rpcCalls[0].args._plaintext).toBe(JSON.stringify({ key: 'value' }));
  });

  it('cada gravacao gera uma referencia distinta', async () => {
    const a = await encryptData({ key: 'same-value' });
    const b = await encryptData({ key: 'same-value' });
    expect(a).not.toBe(b);
  });

  it('aceita credencial vazia', async () => {
    const decrypted = await decryptData(await encryptData({}));
    expect(decrypted).toEqual({});
  });

  it('preserva caracteres especiais', async () => {
    const original = {
      password: 'p@$$w0rd!#%^&*()_+-=[]{}|;:,.<>?/~`',
      unicode: 'Acao Conexao',
    };
    expect(await decryptData(await encryptData(original))).toEqual(original);
  });

  it('rejeita referencia inexistente no Vault', async () => {
    vi.mocked(supabaseExternal.rpc).mockResolvedValueOnce({ data: null, error: null } as never);
    await expect(decryptData('vault:00000000-0000-0000-0000-000000000000')).rejects.toThrow(
      /indisponivel/,
    );
  });

  it('propaga erro da RPC', async () => {
    vi.mocked(supabaseExternal.rpc).mockResolvedValueOnce({
      data: null,
      error: { message: 'sem permissao' },
    } as never);
    await expect(encryptData({ k: 'v' })).rejects.toBeTruthy();
  });
});

// ──────── CREDENTIAL_TEMPLATES ────────

describe('credentialVaultService — CREDENTIAL_TEMPLATES', () => {
  it('is a non-empty object', () => {
    expect(Object.keys(CREDENTIAL_TEMPLATES).length).toBeGreaterThan(0);
  });

  it('all templates have required fields', () => {
    for (const [_key, tmpl] of Object.entries(CREDENTIAL_TEMPLATES)) {
      expect(tmpl.label).toBeDefined();
      expect(tmpl.type).toBeDefined();
      expect(tmpl.service).toBeDefined();
      expect(tmpl.fields).toBeDefined();
      expect(Array.isArray(tmpl.fields)).toBe(true);
      expect(tmpl.fields.length).toBeGreaterThan(0);
    }
  });

  it('all template fields are strings (credential field names)', () => {
    for (const [, tmpl] of Object.entries(CREDENTIAL_TEMPLATES)) {
      for (const field of tmpl.fields) {
        expect(typeof field).toBe('string');
        expect(field.length).toBeGreaterThan(0);
      }
    }
  });
});
