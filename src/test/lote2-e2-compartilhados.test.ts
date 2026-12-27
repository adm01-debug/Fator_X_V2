/**
 * Módulos de `_shared`: cota por pessoa (A0684), dono da telemetria (A0683, A0713), espera do
 * webhook (A0714) e chave do cliente lida pela via certa (A0715).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregar,
  CHAVE_DE_SERVICO,
  estado,
  gravado,
  limparEstado,
  modSupabase,
  simularDeno,
} from './lote2-e2-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e2-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e2-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e2-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));

const WS = '22222222-2222-4222-8222-222222222222';
const req = (cabecalhos: Record<string, string>) => new Request('https://edge.local/f', { headers: cabecalhos }); // prettier-ignore

beforeAll(() => simularDeno());
beforeEach(() => limparEstado());

describe('rate limit', () => {
  it('a chave pública do projeto não identifica ninguém: vale o IP', async () => {
    const { getRateLimitIdentifier } = await carregar('_shared/rate-limiter.ts');
    const apikey = 'eyJhbGciOiJIUzI1NiJ9.chave-publica-igual-para-todos';
    const a = getRateLimitIdentifier(req({ apikey, 'x-forwarded-for': '10.0.0.1' }));
    const b = getRateLimitIdentifier(req({ apikey, 'x-forwarded-for': '10.0.0.2' }));
    expect(a).not.toBe(b);
    expect(getRateLimitIdentifier(req({ apikey }), 'u1')).toBe('user:u1');
  });
});

describe('telemetria com dono', () => {
  const jwt = (claims: object) => `x.${btoa(JSON.stringify(claims))}.y`;

  it('edge_invocations leva o usuário e o workspace que o handler autenticou', async () => {
    const { handlerComTelemetria } = await carregar('_shared/edgeTelemetry.ts');
    const { registrarIdentidade } = await carregar('_shared/requestIdentity.ts');
    const h = handlerComTelemetria('f', async (r: Request) => {
      registrarIdentidade(r, { userId: 'u1', workspaceId: WS });
      return new Response('ok');
    });
    await h(req({}));
    expect(gravado('edge_invocations')).toEqual([
      expect.objectContaining({ function_name: 'f', user_id: 'u1', workspace_id: WS }),
    ]);
  });

  it('não acredita no `sub` de um token que o Auth não confirma', async () => {
    const { handlerComTelemetria } = await carregar('_shared/edgeTelemetry.ts');
    const h = handlerComTelemetria('f', async () => new Response('ok'));
    await h(req({ Authorization: `Bearer ${jwt({ sub: 'vitima', role: 'authenticated' })}` }));
    expect(gravado('edge_invocations')[0]).toMatchObject({ user_id: null, workspace_id: null });
  });

  it('traces e spans saem com user_id e workspace_id', async () => {
    const { startEdgeTrace } = await carregar('_shared/otel.ts');
    const { registrarIdentidade } = await carregar('_shared/requestIdentity.ts');
    const r = req({});
    const trace = startEdgeTrace(r, { rootName: 'gateway' });
    trace.startSpan('s', 'server');
    registrarIdentidade(r, { userId: 'u1', workspaceId: WS });
    trace.end('ok');
    await vi.waitFor(() => expect(gravado('spans')).toHaveLength(1));
    const dono = { user_id: 'u1', workspace_id: WS };
    expect(gravado('traces')[0]).toMatchObject(dono);
    expect(gravado('spans')[0]).toMatchObject(dono);
  });
});

describe('espera pedida pelo destino do webhook', () => {
  it.each([
    ['3600', 60_000],
    ['2', 2_000],
    ['Wed, 21 Oct 2015 07:28:00 GMT', 0],
    ['lixo', 4_000],
    [null, 4_000],
  ])('Retry-After %s vira %i ms', async (valor, esperado) => {
    const { esperaDoRetryAfter } = await carregar('_shared/webhookSender.ts');
    expect(esperaDoRetryAfter(valor, 2)).toBe(esperado);
  });
});

describe('segredo do workspace', () => {
  const lerComo = async (usuario: string) => {
    const { workspaceSecret } = await carregar('_shared/workspaceSecrets.ts');
    const cliente = modSupabase.createClient('u', 'chave-publica', {
      global: { headers: { Authorization: `Bearer usuario:${usuario}` } },
    });
    return workspaceSecret(cliente, WS, 'openai_api_key');
  };

  beforeEach(() => {
    // Como em produção: só a service_role executa a função.
    estado.rpc.workspace_secret_value = (_args, chave) =>
      chave === CHAVE_DE_SERVICO
        ? { data: 'chave-do-cliente', error: null }
        : { data: null, error: { code: '42501', message: 'permission denied' } };
  });

  it('chega para quem é do workspace, mesmo com o cliente do usuário', async () => {
    estado.tabelas.workspace_members = [{ workspace_id: WS, user_id: 'u1' }];
    expect(await lerComo('u1')).toBe('chave-do-cliente');
  });

  it('não sai para quem não enxerga o workspace', async () => {
    expect(await lerComo('de-fora')).toBeNull();
  });
});
