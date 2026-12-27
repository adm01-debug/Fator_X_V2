/**
 * Notificações: reenvio com contador (N2, A3-201), política de tentativas aplicada (NS-h), instância
 * exigida (NS-c) e webhook assinado só para destino público (NS-d, I49).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregarEdge,
  estado,
  gravado,
  interceptarFetch,
  json,
  limparEstado,
  pedido,
  type Linha,
} from './lote2-e2-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e2-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e2-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e2-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', async () => (await import('./lote2-e2-suporte')).modBase64); // prettier-ignore
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e2-suporte')).modTelemetria); // prettier-ignore
// Cota por minuto não é o assunto destes testes.
vi.mock('../../supabase/functions/_shared/rate-limiter.ts', async (original) => ({
  ...(await original<object>()),
  checkRateLimit: () => ({ allowed: true, remaining: 1, resetMs: 0 }),
}));

const WS = '22222222-2222-4222-8222-222222222222';
const EU = '44444444-4444-4444-8444-444444444444';
const eu = `Bearer usuario:${EU}`;
const FALHA = '55555555-5555-4555-8555-555555555555';

const enviar = async (corpo: Linha, segredos: Record<string, string> = {}) => {
  const edge = await carregarEdge('notification-sender', segredos);
  const r = await edge(pedido(corpo, eu));
  return { status: r.status, corpo: (await r.json()) as Linha };
};
const RESEND = { RESEND_API_KEY: 're' };
const email = { channel: 'email', recipient: `${EU}@x.br`, message: 'oi' };
/** Sem espera entre tentativas. */
const semDemora = () => vi.spyOn(Math, 'random').mockReturnValue(0);

beforeEach(() => {
  limparEstado();
  vi.restoreAllMocks();
  estado.tabelas = {
    workspace_members: [{ id: 'm1', user_id: EU, workspace_id: WS, email: `${EU}@x.br` }],
  };
});

describe('reenvio de notificação que falhou', () => {
  const linha = (resto: Linha = {}) => {
    estado.tabelas.notifications = [
      {
        id: FALHA,
        workspace_id: WS,
        user_id: EU,
        channel: 'email',
        recipient_address: `${EU}@x.br`,
        subject: 'Assunto',
        body: 'texto gravado',
        status: 'failed',
        max_retries: 3,
        retry_count: 1,
        ...resto,
      },
    ];
  };
  const reenviar = (corpo: Linha = {}) => enviar({ ...email, retry_of: FALHA, ...corpo }, RESEND);

  it('manda o texto gravado, atualiza a mesma linha e soma um ao contador', async () => {
    linha();
    const chamadas = interceptarFetch(() => json({ id: 'e1' }));
    expect((await reenviar({ message: 'texto trocado' })).status).toBe(200);
    expect(chamadas[0].corpo).toMatchObject({ text: 'texto gravado', subject: 'Assunto' });
    expect(gravado('notifications')).toHaveLength(0);
    expect(estado.tabelas.notifications[0]).toMatchObject({ status: 'sent', retry_count: 2 });
  });

  it.each([
    ['já no limite', { retry_count: 3 }, 422],
    ['já enviada', { status: 'sent' }, 409],
    ['de outro workspace', { workspace_id: EU }, 404],
  ])('%s não é reenviada', async (_caso, resto, status) => {
    linha(resto);
    const chamadas = interceptarFetch(() => json({}));
    expect((await reenviar()).status).toBe(status);
    expect(chamadas).toHaveLength(0);
  });

  it('destino que saiu do cadastro devolve a notificação para "falhou"', async () => {
    linha({ recipient_address: 'saiu@x.br' });
    interceptarFetch(() => json({}));
    expect((await reenviar()).status).toBe(403);
    expect(estado.tabelas.notifications[0]).toMatchObject({ status: 'failed', retry_count: 1 });
  });
});

describe('política de tentativas', () => {
  it.each([
    [0, 0, 1],
    [3, 1, 3],
  ])('max_retries %i com retry_count %i faz %i tentativa(s)', async (max, feitas, total) => {
    semDemora();
    const chamadas = interceptarFetch(() => json({}, 503));
    await enviar({ ...email, max_retries: max, retry_count: feitas }, RESEND);
    expect(chamadas).toHaveLength(total);
    const chaves = chamadas.map((c) => new Headers(c.init.headers).get('Idempotency-Key'));
    expect(new Set(chaves).size).toBe(1);
  });
});

describe('canais', () => {
  it('WhatsApp sem a instância configurada não chama uma URL com "undefined"', async () => {
    estado.tabelas.crm_contacts = [
      { id: 'c1', workspace_id: WS, phone: '+5511', deleted_at: null },
    ];
    const chamadas = interceptarFetch(() => json({}));
    const r = await enviar(
      { channel: 'whatsapp', recipient: '+5511', message: 'oi' },
      { WHATSAPP_API_URL: 'https://evo.exemplo.com', WHATSAPP_API_KEY: 'k' },
    );
    expect(r.corpo.success).toBe(false);
    expect(chamadas).toHaveLength(0);
  });

  const webhook = (recipient: string) => enviar({ channel: 'webhook', recipient, message: 'oi' });

  it('webhook sai assinado com o segredo do workspace', async () => {
    estado.rpc.workspace_secret_value = () => ({ data: 'segredo', error: null });
    const chamadas = interceptarFetch(() => json({}));
    expect((await webhook('https://cliente.exemplo.com/gancho')).corpo.success).toBe(true);
    expect(new Headers(chamadas[0].init.headers).get('X-Hub-Signature-256')).toMatch(/^sha256=/);
    expect(chamadas[0].init.redirect).toBe('manual');
    // Quem já recebia lê a mensagem no topo do corpo.
    expect(chamadas[0].corpo).toMatchObject({ message: 'oi', event: 'notification' });
  });

  it('webhook para rede interna é recusado, mesmo com nome público', async () => {
    const chamadas = interceptarFetch(() => json({}));
    estado.rpc.workspace_secret_value = () => ({ data: 'segredo', error: null });
    vi.stubGlobal('Deno', {
      ...(globalThis as { Deno?: object }).Deno,
      resolveDns: async () => ['10.0.0.5'],
    });
    const edge = await carregarEdgeSemTrocarDeno();
    const r = await edge(pedido({ channel: 'webhook', recipient: 'https://parece.publico.com/x', message: 'oi' }, eu)); // prettier-ignore
    expect(((await r.json()) as Linha).error).toMatch(/recusado/);
    expect(chamadas).toHaveLength(0);
  });
});

/** `carregarEdge` refaz o `Deno` simulado; aqui o DNS do teste precisa ficar. */
async function carregarEdgeSemTrocarDeno() {
  const comDns = (globalThis as { Deno?: unknown }).Deno;
  const edge = await carregarEdge('notification-sender');
  vi.stubGlobal('Deno', comDns);
  return edge;
}
