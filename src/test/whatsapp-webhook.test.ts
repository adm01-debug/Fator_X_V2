import type { DbRow } from '@/types/dbRow';
/**
 * WhatsApp webhook routing tests.
 *
 * Migrado do `makeQB()` local para o mock compartilhado, validado por
 * `supabase-mock-simulation.test.ts`. O `makeQB` anterior resolvia sempre
 * `{data: [], error: null}`, o que tornava impossível testar o caminho de erro
 * — e é justamente ele que importa aqui: roteamento de WhatsApp que falha em
 * silêncio significa mensagem de cliente perdida sem rastro.
 */
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', async () => {
  const { timingSafeEqual } = await import('node:crypto');
  return { timingSafeEqual };
});

vi.mock('@/lib/supabaseExtended', async () => {
  const m = await import('./utils/supabaseMock');
  const mock = m.getSharedSupabaseMock('whatsapp-webhook');
  return {
    asJson: (v: unknown) => v,
    fromTable: (t: string) => (mock.client.from as (x: string) => unknown)(t),
    rpcCall: vi.fn().mockResolvedValue({ data: null, error: null }),
  };
});

vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('whatsapp-webhook').client };
});
vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('whatsapp-webhook').client };
});

vi.mock('@/lib/agentService', () => ({
  getWorkspaceId: vi.fn().mockResolvedValue('ws-123'),
  listAgents: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import {
  WHATSAPP_EVENT_TYPES,
  WHATSAPP_PROVIDERS,
  listWhatsAppRoutes,
  upsertWhatsAppRoute,
  deleteWhatsAppRoute,
  toggleWhatsAppRoute,
  listRecentWhatsAppEvents,
  getWhatsAppWebhookUrl,
} from '@/services/whatsappWebhookService';

// Caminho em variável: os módulos são Deno e não entram no typecheck do front.
const daEdge = (nome: string) => resolve(process.cwd(), 'supabase/functions/_shared', nome);
const { constantTimeEqual } = await import(/* @vite-ignore */ daEdge('security.ts'));
const { verifyHmac } = await import(/* @vite-ignore */ daEdge('webhookSignature.ts'));

const db = getSharedSupabaseMock('whatsapp-webhook');

describe('whatsappWebhookService — catálogo', () => {
  it('exposes documented event types', () => {
    expect(WHATSAPP_EVENT_TYPES.length).toBeGreaterThanOrEqual(8);
    const ids = WHATSAPP_EVENT_TYPES.map((e) => e.id);
    expect(ids).toContain('message.text');
    expect(ids).toContain('message.image');
    expect(ids).toContain('message.audio');
    expect(ids).toContain('message.document');
    expect(ids).toContain('status.delivered');
    expect(ids).toContain('status.read');
  });

  it('exposes 4 supported providers', () => {
    const ids = WHATSAPP_PROVIDERS.map((p) => p.id);
    expect(ids).toEqual(['twilio', 'meta', 'zapi', 'evolution']);
  });

  it('every provider has tokenEnv', () => {
    for (const p of WHATSAPP_PROVIDERS) {
      expect(p.tokenEnv).toMatch(/^WHATSAPP_/);
      expect(p.label.length).toBeGreaterThan(0);
    }
  });

  it('every event type has label and description', () => {
    for (const e of WHATSAPP_EVENT_TYPES) {
      expect(e.label.length).toBeGreaterThan(0);
      expect(e.description.length).toBeGreaterThan(0);
    }
  });

  it('não há ids de evento duplicados (chave do upsert onConflict)', () => {
    const ids = WHATSAPP_EVENT_TYPES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('whatsappWebhookService — CRUD de rotas', () => {
  beforeEach(() => {
    db.reset();
    db.setResult({ data: [], error: null });
  });

  it('listWhatsAppRoutes isola por workspace E por source=whatsapp', async () => {
    db.setTableResult('agent_routing_config', {
      data: [{ id: 'r1', event_type: 'message.text' }],
      error: null,
    });
    const routes = await listWhatsAppRoutes();

    expect(routes).toHaveLength(1);
    expect(db.calls.from).toHaveBeenCalledWith('agent_routing_config');
    // Sem o segundo eq, rotas de Bitrix/Slack vazariam para o painel do WhatsApp.
    expect(db.calls.eq).toHaveBeenCalledWith('workspace_id', 'ws-123');
    expect(db.calls.eq).toHaveBeenCalledWith('source', 'whatsapp');
    expect(db.calls.order).toHaveBeenCalledWith('event_type', { ascending: true });
  });

  it('listWhatsAppRoutes propaga erro em vez de devolver lista vazia', async () => {
    db.setTableResult('agent_routing_config', { data: null, error: { message: 'rls denied' } });
    await expect(listWhatsAppRoutes()).rejects.toMatchObject({ message: 'rls denied' });
  });

  it('upsertWhatsAppRoute usa a chave de conflito correta (idempotência da rota)', async () => {
    await upsertWhatsAppRoute('message.text', 'agent-uuid-here', true);

    expect(db.calls.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        workspace_id: 'ws-123',
        source: 'whatsapp',
        event_type: 'message.text',
        agent_id: 'agent-uuid-here',
        is_enabled: true,
      }),
      { onConflict: 'workspace_id,source,event_type' },
    );
  });

  it('upsertWhatsAppRoute propaga erro do banco', async () => {
    db.setTableResult('agent_routing_config', { data: null, error: { message: 'conflito' } });
    await expect(upsertWhatsAppRoute('message.image', 'a1')).rejects.toMatchObject({
      message: 'conflito',
    });
  });

  it('deleteWhatsAppRoute remove exatamente o id informado', async () => {
    await deleteWhatsAppRoute('route-9');
    expect(db.calls.delete).toHaveBeenCalled();
    expect(db.calls.eq).toHaveBeenCalledWith('id', 'route-9');
  });

  it.each([[true], [false]])('toggleWhatsAppRoute grava is_enabled=%s', async (enabled) => {
    await toggleWhatsAppRoute('route-1', enabled);
    expect(db.calls.update).toHaveBeenCalledWith({ is_enabled: enabled });
    expect(db.calls.eq).toHaveBeenCalledWith('id', 'route-1');
  });

  it('listRecentWhatsAppEvents ordena do mais recente e respeita o limite', async () => {
    db.setTableResult('whatsapp_webhook_events', { data: [{ id: 'e1' }], error: null });
    const events = await listRecentWhatsAppEvents(10);

    expect(events).toHaveLength(1);
    expect(db.calls.from).toHaveBeenCalledWith('whatsapp_webhook_events');
    expect(db.calls.eq).toHaveBeenCalledWith('workspace_id', 'ws-123');
    expect(db.calls.order).toHaveBeenCalledWith('received_at', { ascending: false });
    expect(db.calls.limit).toHaveBeenCalledWith(10);
  });

  it('listRecentWhatsAppEvents usa limite padrão de 50', async () => {
    await listRecentWhatsAppEvents();
    expect(db.calls.limit).toHaveBeenCalledWith(50);
  });

  it('getWhatsAppWebhookUrl returns a URL string', () => {
    const url = getWhatsAppWebhookUrl();
    expect(typeof url).toBe('string');
    expect(url).toContain('/functions/v1/whatsapp-webhook');
  });
});

// ════════════════════════════════════════════════════════════════
// Funções da Edge Function (detecção do provedor, formulário do Twilio, assinatura).
// O index.ts não é importável aqui (roda em Deno e sobe o servidor ao carregar), então
// as declarações saem do PRÓPRIO arquivo e rodam transpiladas: mudou lá, muda aqui.
// O handler inteiro é provado em supabase/functions/whatsapp-webhook/index.test.ts.
// ════════════════════════════════════════════════════════════════

type Provider = 'twilio' | 'meta' | 'zapi' | 'evolution' | 'unknown';
interface FuncoesDaEdge {
  _parseFormBody: (body: string) => Record<string, string>;
  detectProvider: (headers: Headers, parsed: unknown) => Provider;
  validateSignature: (p: Provider, corpo: string, h: Headers, url: string) => Promise<boolean>;
}

const segredos: Record<string, string> = {};

function carregarFuncoes(nomes: (keyof FuncoesDaEdge)[]): FuncoesDaEdge {
  const caminho = resolve(process.cwd(), 'supabase/functions/whatsapp-webhook/index.ts');
  const fonte = ts.createSourceFile(caminho, readFileSync(caminho, 'utf8'), ts.ScriptTarget.ES2022, true);
  const trechos = nomes.map((nome) => {
    const f = fonte.statements.find((n) => ts.isFunctionDeclaration(n) && n.name?.text === nome);
    if (!f) throw new Error(`${nome} não existe mais em whatsapp-webhook/index.ts`);
    return f.getText(fonte);
  });
  const { outputText } = ts.transpileModule(trechos.join('\n'), {
    compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2022 },
  });
  return new Function(
    'Deno',
    'verifyHmac',
    'constantTimeEqual',
    `${outputText}\nreturn { ${nomes.join(', ')} };`,
  )({ env: { get: (k: string) => segredos[k] } }, verifyHmac, constantTimeEqual) as FuncoesDaEdge;
}

const {
  _parseFormBody: parseFormBody,
  detectProvider: detectar,
  validateSignature,
} = carregarFuncoes(['_parseFormBody', 'detectProvider', 'validateSignature']);

const detectProvider = (headers: Record<string, string>, parsed: DbRow) =>
  detectar(new Headers(headers), parsed);

describe('whatsapp-webhook — parseFormBody helper (Twilio)', () => {
  it('parses Twilio inbound message form fields', () => {
    const body = [
      'MessageSid=SM123abc',
      'From=whatsapp%3A%2B5511999998888',
      'To=whatsapp%3A%2B5511777776666',
      'Body=Olá%20mundo',
      'NumMedia=0',
    ].join('&');
    const result = parseFormBody(body);
    expect(result.MessageSid).toBe('SM123abc');
    expect(result.From).toBe('whatsapp:+5511999998888');
    expect(result.Body).toBe('Olá mundo');
    expect(result.NumMedia).toBe('0');
  });

  it('parses media-bearing Twilio payload', () => {
    const body = 'MessageSid=SM456&NumMedia=1&MediaContentType0=image%2Fjpeg';
    const result = parseFormBody(body);
    expect(result.NumMedia).toBe('1');
    expect(result.MediaContentType0).toBe('image/jpeg');
  });
});

describe('whatsapp-webhook — detectProvider', () => {
  it('detects Twilio via X-Twilio-Signature header', () => {
    expect(detectProvider({ 'x-twilio-signature': 'sig123' }, {})).toBe('twilio');
  });

  it('detects Meta via X-Hub-Signature-256 header', () => {
    expect(detectProvider({ 'x-hub-signature-256': 'sha256=abc' }, {})).toBe('meta');
  });

  it('detects Meta via business account body shape', () => {
    expect(detectProvider({}, { object: 'whatsapp_business_account', entry: [] })).toBe('meta');
  });

  it('detects Z-API via instanceId or phone in body', () => {
    expect(detectProvider({}, { instanceId: 'inst-1', messageId: 'm1' })).toBe('zapi');
    expect(detectProvider({}, { phone: '5511999' })).toBe('zapi');
  });

  it('detects Evolution via event+instance keys', () => {
    expect(detectProvider({}, { event: 'messages.upsert', instance: 'main' })).toBe('evolution');
  });

  it('returns unknown when no signal matches', () => {
    expect(detectProvider({}, { random: 'data' })).toBe('unknown');
  });
});

describe('whatsapp-webhook — assinatura do provedor', () => {
  const URL_DA_EDGE = 'https://exemplo.supabase.co/functions/v1/whatsapp-webhook';
  const CORPO = '{"object":"whatsapp_business_account","entry":[]}';
  const hmac = (alg: 'sha1' | 'sha256', chave: string, texto: string, saida: 'hex' | 'base64') =>
    createHmac(alg, chave).update(texto).digest(saida);

  beforeEach(() => {
    for (const k of Object.keys(segredos)) delete segredos[k];
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('matches identical signatures', async () => {
    segredos.WHATSAPP_META_APP_SECRET = 'segredo-meta';
    const assinatura = `sha256=${hmac('sha256', 'segredo-meta', CORPO, 'hex')}`;
    const h = new Headers({ 'x-hub-signature-256': assinatura });
    expect(await validateSignature('meta', CORPO, h, URL_DA_EDGE)).toBe(true);
  });

  it('detects mismatched signatures', async () => {
    segredos.WHATSAPP_META_APP_SECRET = 'segredo-meta';
    const certa = `sha256=${hmac('sha256', 'segredo-meta', CORPO, 'hex')}`;
    const h = new Headers({ 'x-hub-signature-256': certa });
    // Mesmo tamanho, corpo trocado: só a conta feita sobre o corpo recebido pega.
    expect(await validateSignature('meta', CORPO.replace('[]', '[1]'), h, URL_DA_EDGE)).toBe(false);
    const deOutraChave = `sha256=${hmac('sha256', 'outra-chave', CORPO, 'hex')}`;
    const falsa = new Headers({ 'x-hub-signature-256': deOutraChave });
    expect(await validateSignature('meta', CORPO, falsa, URL_DA_EDGE)).toBe(false);
  });

  it('length mismatch is treated as failure', async () => {
    segredos.WHATSAPP_META_APP_SECRET = 'segredo-meta';
    const curta = hmac('sha256', 'segredo-meta', CORPO, 'hex').slice(0, 10);
    const h = new Headers({ 'x-hub-signature-256': `sha256=${curta}` });
    expect(await validateSignature('meta', CORPO, h, URL_DA_EDGE)).toBe(false);
  });

  it('sem segredo configurado, nenhuma assinatura passa', async () => {
    const h = new Headers({
      'x-hub-signature-256': `sha256=${hmac('sha256', '', CORPO, 'hex')}`,
      'x-twilio-signature': hmac('sha1', '', URL_DA_EDGE, 'base64'),
      authorization: 'Bearer ',
    });
    for (const p of ['meta', 'twilio', 'zapi', 'evolution', 'unknown'] as const) {
      expect(await validateSignature(p, CORPO, h, URL_DA_EDGE), p).toBe(false);
    }
  });

  it('Twilio: assina a URL mais os campos em ordem alfabética', async () => {
    segredos.WHATSAPP_TWILIO_AUTH_TOKEN = 'token-twilio';
    const formulario = 'To=whatsapp%3A%2B55&Body=oi&From=whatsapp%3A%2B11';
    const canonico = `${URL_DA_EDGE}BodyoiFromwhatsapp:+11Towhatsapp:+55`;
    const h = new Headers({ 'x-twilio-signature': hmac('sha1', 'token-twilio', canonico, 'base64') });
    expect(await validateSignature('twilio', formulario, h, URL_DA_EDGE)).toBe(true);
    expect(await validateSignature('twilio', formulario.replace('oi', 'ola'), h, URL_DA_EDGE)).toBe(false);
  });

  it('Z-API e Evolution: só o token configurado abre', async () => {
    segredos.WHATSAPP_EVOLUTION_TOKEN = 'token-evo';
    const com = (authorization: string) => new Headers({ authorization });
    expect(await validateSignature('evolution', '{}', com('Bearer token-evo'), URL_DA_EDGE)).toBe(true);
    expect(await validateSignature('evolution', '{}', com('Bearer token-ev0'), URL_DA_EDGE)).toBe(false);
    expect(await validateSignature('evolution', '{}', new Headers(), URL_DA_EDGE)).toBe(false);
  });
});
