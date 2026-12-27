/**
 * `webhook-receiver` — autenticação por lista branca, não por casos conhecidos.
 *
 * Etapa 111 do `docs/qa/04-PLANO.md` (WH-PUB-01).
 *
 * Medido em produção em 04/12/2026 (`public.webhook_endpoints`):
 * `total = 0`, `is_public = true = 0`, `auth_type` fora de
 * (`hmac_sha256`,`bearer`,`api_key`) = 0. Ou seja: a porta estava fechada
 * **por falta de linha**, não por defesa. A correção é preventiva.
 *
 * O defeito: a cadeia terminava em `else` que só olhava `is_public`. A CHECK da
 * coluna permite `'none'`, `'header'` e `'basic'` — os três caíam nesse `else` e
 * passavam sem credencial quando a linha era pública. `'basic'` em particular
 * parecia autenticado e não era verificado em lugar nenhum.
 *
 * Este guard trava a regra, não o layout: qualquer `auth_type` que não seja os
 * três verificados é negado com 401, e `is_public` não abre exceção.
 */
import { beforeAll, beforeEach, describe, it, expect, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  carregarEdge,
  estado,
  gravado,
  limparEstado,
  pedido,
  type Handler,
} from './lote2-e2-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e2-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e2-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e2-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', async () => (await import('./lote2-e2-suporte')).modBase64); // prettier-ignore
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', async () => ({
  timingSafeEqual: (await import('node:crypto')).timingSafeEqual,
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e2-suporte')).modTelemetria); // prettier-ignore

const fonte = readFileSync(
  resolve(process.cwd(), 'supabase/functions/webhook-receiver/index.ts'),
  'utf-8',
);
const semComentario = fonte.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const compacto = semComentario.replace(/\s+/g, ' ');

describe('webhook-receiver — lista branca de auth_type', () => {
  it('verifica exatamente os três auth_type com segredo', () => {
    for (const tipo of ['hmac_sha256', 'bearer', 'api_key']) {
      expect(compacto, `auth_type '${tipo}' deixou de ser verificado`).toContain(
        `webhook.auth_type === '${tipo}'`,
      );
    }
  });

  it('o ramo final nega sempre, sem consultar is_public', () => {
    // Se `is_public` voltar a aparecer depois do último `else if`, um webhook
    // público volta a aceitar payload sem assinatura.
    const aposUltimoIf = compacto.slice(compacto.lastIndexOf("webhook.auth_type === 'api_key'"));
    expect(aposUltimoIf, 'is_public abrindo exceção outra vez').not.toContain('is_public');
  });

  it('o ramo final devolve 401 e diz qual auth_type recusou', () => {
    const aposUltimoIf = compacto.slice(compacto.lastIndexOf("webhook.auth_type === 'api_key'"));
    expect(aposUltimoIf).toMatch(/rejected', 401/);
    expect(aposUltimoIf, 'sem dizer o motivo, o dono do webhook não sabe o que corrigir').toMatch(
      /Unsupported auth_type/,
    );
    expect(aposUltimoIf, 'o erro precisa citar o valor recebido').toMatch(
      /auth_type: \$\{String\(webhook\.auth_type\)\}/,
    );
  });

  it('a recusa acontece antes do dedupe/gravacao do evento', () => {
    const idxRecusa = compacto.indexOf('Unsupported auth_type');
    const idxDedupe = compacto.indexOf('webhook_events');
    expect(idxRecusa).toBeGreaterThan(-1);
    expect(idxDedupe).toBeGreaterThan(-1);
    expect(idxRecusa, 'payload não autenticado não pode chegar ao processamento').toBeLessThan(
      idxDedupe,
    );
  });
});

/** O handler real, com banco em memória: a posição no texto não prova quem entra e quem não entra. */
describe('webhook-receiver — quem entra e quem não entra', () => {
  const SEGREDO = 'segredo-do-endpoint';
  const CORPO = JSON.stringify({ event_type: 'pedido.criado', payload: { n: 1 } });
  const assinar = (chave: string) =>
    `sha256=${createHmac('sha256', chave).update(CORPO).digest('hex')}`;
  let receiver: Handler;

  beforeAll(async () => {
    receiver = await carregarEdge('webhook-receiver');
  });
  beforeEach(() => limparEstado());

  async function entregar(
    endpoint: Record<string, unknown>,
    cabecalhos: Record<string, string> = {},
    busca = '?path=pedidos',
  ) {
    estado.tabelas.webhook_endpoints = [
      {
        id: 'wh1',
        path: 'pedidos',
        status: 'active',
        methods: ['POST'],
        workspace_id: 'ws-1',
        secret: SEGREDO,
        ...endpoint,
      },
    ];
    const { authorization = null, ...resto } = cabecalhos;
    const res = await receiver(pedido(CORPO, authorization, resto, busca));
    return { status: res.status, eventos: gravado('webhook_events') };
  }

  const TODAS_AS_CREDENCIAIS = {
    authorization: `Bearer ${SEGREDO}`,
    'x-api-key': SEGREDO,
    'x-hub-signature-256': assinar(SEGREDO),
  };

  it.each(
    ['none', 'header', 'basic', 'oauth2', '', null].flatMap((auth_type) =>
      [true, false].map((is_public) => ({ auth_type, is_public })),
    ),
  )('auth_type $auth_type com is_public $is_public é recusado', async (endpoint) => {
    // Nem com todas as credenciais certas: o tipo não tem verificação implementada.
    const { status, eventos } = await entregar(endpoint, TODAS_AS_CREDENCIAIS);
    expect(status).toBe(401);
    expect(eventos).toEqual([expect.objectContaining({ status: 'rejected', response_code: 401 })]);
  });

  it.each([
    ['hmac_sha256', { 'x-hub-signature-256': assinar(SEGREDO) }, { 'x-hub-signature-256': assinar('outra') }],
    ['bearer', { authorization: `Bearer ${SEGREDO}` }, { authorization: 'Bearer outra' }],
    ['api_key', { 'x-api-key': SEGREDO }, { 'x-api-key': 'outra' }],
  ])('%s: só a credencial certa entra, público ou não', async (auth_type, certa, errada) => {
    for (const is_public of [true, false]) {
      limparEstado();
      const boa = await entregar({ auth_type, is_public }, certa);
      expect(boa.status).toBe(200);
      expect(boa.eventos).toEqual([expect.objectContaining({ status: 'received' })]);

      for (const cabecalhos of [errada, {}]) {
        limparEstado();
        const ruim = await entregar({ auth_type, is_public }, cabecalhos as Record<string, string>);
        expect(ruim.status).toBe(401);
        expect(ruim.eventos).toEqual([expect.objectContaining({ status: 'rejected' })]);
      }
    }
  });

  it.each(['hmac_sha256', 'bearer', 'api_key'])(
    '%s sem segredo cadastrado recusa tudo, inclusive credencial vazia',
    async (auth_type) => {
      const vazias = { authorization: 'Bearer ', 'x-api-key': '', 'x-hub-signature-256': assinar('') };
      for (const secret of [null, '']) {
        limparEstado();
        expect((await entregar({ auth_type, secret }, vazias)).status).toBe(401);
      }
    },
  );
});

describe('webhook-receiver — o status do evento vem do alvo', () => {
  it('nasce como recebido e só muda com a resposta do alvo', () => {
    const fonte = readFileSync(
      resolve(process.cwd(), 'supabase/functions/webhook-receiver/index.ts'),
      'utf8',
    );

    expect(fonte).not.toContain("status: 'processed'");
    expect(fonte).toContain("status: 'received'");
    expect(fonte).toMatch(/status: r\.status,/);
    // Sem alvo configurado, a resposta diz que nada foi disparado.
    expect(fonte).toContain('dispatched: temAlvo(webhook)');
  });
});
