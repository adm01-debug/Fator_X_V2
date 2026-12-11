/**
 * Etapa 020 — o `state` do OAuth do Bitrix24 é assinado (HMAC-SHA256) e expira.
 *
 * Defeito medido antes: o `state` era `btoa(JSON.stringify({ workspace_id, user_id }))`,
 * ou seja, base64 reversível e forjável — qualquer pessoa montava um state apontando para
 * outro workspace. Pior: o `callback` trocava o `code` pelo token ANTES de ler o state.
 *
 * Este teste reproduz o algoritmo do arquivo (mesmo fluxo sign → verify) para provar a
 * propriedade criptográfica, e trava a ORDEM do callback por leitura do arquivo.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SRC = readFileSync(
  resolve(__dirname, '../../supabase/functions/bitrix24-oauth/index.ts'),
  'utf8',
);

const STATE_TTL_MS = 10 * 60 * 1000;
const secret = 'segredo-do-servidor-de-teste';

// Mesma implementação de `signState`/`verifyState` do arquivo (WebCrypto disponível no node 18+).
function b64urlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function key() {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}
async function sign(payload: Record<string, unknown>): Promise<string> {
  const body = new TextEncoder().encode(JSON.stringify(payload));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await key(), body));
  return `${b64urlEncode(body)}.${b64urlEncode(sig)}`;
}
async function verify(token: string): Promise<Record<string, unknown> | null> {
  const [bodyPart, sigPart] = token.split('.');
  if (!bodyPart || !sigPart) return null;
  const bodyBytes = b64urlDecode(bodyPart);
  const valid = await crypto.subtle.verify(
    'HMAC',
    await key(),
    b64urlDecode(sigPart) as unknown as BufferSource,
    bodyBytes as unknown as BufferSource,
  );
  if (!valid) return null;
  const parsed = JSON.parse(new TextDecoder().decode(bodyBytes));
  if (!parsed?.workspace_id || typeof parsed.exp !== 'number') return null;
  if (Date.now() > parsed.exp) return null;
  return parsed;
}

const base = { workspace_id: 'ws-alvo', user_id: 'u1', nonce: 'n1' };

describe('020 — state assinado', () => {
  it('state emitido aqui é aceito', async () => {
    const t = await sign({ ...base, exp: Date.now() + STATE_TTL_MS });
    await expect(verify(t)).resolves.toMatchObject({ workspace_id: 'ws-alvo' });
  });

  it('state forjado em base64 (o defeito antigo) é recusado', async () => {
    const forged = btoa(JSON.stringify({ ...base, exp: Date.now() + STATE_TTL_MS }));
    await expect(verify(forged)).resolves.toBeNull();
  });

  it('trocar o workspace no corpo invalida a assinatura', async () => {
    const t = await sign({ ...base, exp: Date.now() + STATE_TTL_MS });
    const [, sig] = t.split('.');
    const tamperedBody = b64urlEncode(
      new TextEncoder().encode(JSON.stringify({ ...base, workspace_id: 'ws-vitima' })),
    );
    await expect(verify(`${tamperedBody}.${sig}`)).resolves.toBeNull();
  });

  it('state expirado é recusado', async () => {
    const t = await sign({ ...base, exp: Date.now() - 1000 });
    await expect(verify(t)).resolves.toBeNull();
  });

  it('assinatura de outro segredo é recusada', async () => {
    const other = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode('outro-segredo'),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const body = new TextEncoder().encode(
      JSON.stringify({ ...base, exp: Date.now() + STATE_TTL_MS }),
    );
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', other, body));
    await expect(verify(`${b64urlEncode(body)}.${b64urlEncode(sig)}`)).resolves.toBeNull();
  });
});

describe('020 — ordem do callback', () => {
  it('valida o state ANTES de trocar o código pelo token', () => {
    const verifyAt = SRC.indexOf('await verifyState(');
    const exchangeAt = SRC.indexOf("grant_type: 'authorization_code'");
    expect(verifyAt).toBeGreaterThan(0);
    expect(exchangeAt).toBeGreaterThan(0);
    expect(verifyAt).toBeLessThan(exchangeAt);
  });

  it('não sobrou leitura do state antigo em base64 puro', () => {
    expect(SRC).not.toMatch(/atob\(queryParsed\.data\.state/);
    expect(SRC).not.toMatch(/btoa\(JSON\.stringify\(\{ workspace_id/);
  });

  it('o authorize exige JWT (authenticateRequest) para emitir o state', () => {
    const authorizeAt = SRC.indexOf("if (action === 'authorize')");
    const authAt = SRC.indexOf('authenticateRequest(req, { requireWorkspace: true })');
    expect(authAt).toBeGreaterThan(authorizeAt);
  });
});
