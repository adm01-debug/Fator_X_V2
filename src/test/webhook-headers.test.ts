/**
 * Etapa 061 do `docs/qa/04-PLANO.md` — `webhook_events.headers` não pode carregar
 * credencial.
 *
 * `webhook-receiver` copiava todos os cabeçalhos da requisição e gravava o objeto
 * inteiro, inclusive nos caminhos de rejeição. Entre eles vêm `authorization`,
 * `x-api-key` e as assinaturas HMAC — ou seja, a credencial de quem chama o webhook
 * ficava em texto claro numa tabela que qualquer usuário logado consulta.
 *
 * O teste é da regra de redação, não do handler: é ela que não pode errar, e é ela
 * que alguém vai mexer daqui a seis meses.
 */
import { describe, it, expect } from 'vitest';
import {
  pickSafeHeaders,
  PRESENCE_MARKER,
  DIAGNOSTIC_HEADERS,
  PRESENCE_ONLY_HEADERS,
} from '../../supabase/functions/_shared/webhookHeaders';

describe('pickSafeHeaders', () => {
  it('nunca deixa passar o valor de um cabeçalho de credencial ou assinatura', () => {
    const entrada: Record<string, string> = {
      authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.segredo',
      'x-api-key': 'sk-live-abc123',
      'x-hub-signature-256': 'sha256=deadbeef',
      'x-signature': 'abc',
      'x-slack-signature': 'v0=1234',
      'x-webhook-secret': 'segredo-do-webhook',
      cookie: 'sb-access-token=eyJ...',
    };

    const saida = pickSafeHeaders(entrada);
    const serializado = JSON.stringify(saida);

    for (const valor of Object.values(entrada)) {
      expect(serializado).not.toContain(valor);
    }
    for (const nome of Object.keys(entrada)) {
      expect(saida[nome]).toBe(PRESENCE_MARKER);
    }
  });

  it('mantém o cabeçalho diagnóstico com o valor, porque é ele que serve para depurar', () => {
    const saida = pickSafeHeaders({
      'content-type': 'application/json',
      'user-agent': 'GitHub-Hookshot/abc',
      'x-github-event': 'push',
      'x-request-id': 'req-1',
    });

    expect(saida['content-type']).toBe('application/json');
    expect(saida['user-agent']).toBe('GitHub-Hookshot/abc');
    expect(saida['x-github-event']).toBe('push');
    expect(saida['x-request-id']).toBe('req-1');
  });

  it('preserva x-forwarded-for e x-real-ip — a checagem de IP do receiver depende deles', () => {
    // O plano avisa explicitamente: sem estes dois na allowlist, a allowlist de IP
    // das linhas 84-96 do webhook-receiver para de funcionar.
    expect(DIAGNOSTIC_HEADERS).toContain('x-forwarded-for');
    expect(DIAGNOSTIC_HEADERS).toContain('x-real-ip');

    const saida = pickSafeHeaders({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' });
    expect(saida['x-forwarded-for']).toBe('203.0.113.7, 10.0.0.1');
  });

  it('descarta cabeçalho desconhecido — allowlist, não blocklist', () => {
    const saida = pickSafeHeaders({
      'x-cabecalho-novo-que-ninguem-previu': 'pode-ser-segredo',
      'content-type': 'application/json',
    });

    expect(saida).toEqual({ 'content-type': 'application/json' });
  });

  it('não inventa chave para cabeçalho ausente', () => {
    expect(pickSafeHeaders({})).toEqual({});
  });

  it('as duas listas não se sobrepõem', () => {
    // Sobreposição significaria ordem de aplicação decidindo se o valor vaza.
    const diag = new Set<string>(DIAGNOSTIC_HEADERS);
    for (const nome of PRESENCE_ONLY_HEADERS) {
      expect(diag.has(nome)).toBe(false);
    }
  });
});
