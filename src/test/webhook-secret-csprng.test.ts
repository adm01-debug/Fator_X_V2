/**
 * Etapa 069 do `docs/qa/04-PLANO.md` — segredo e path de webhook com gerador
 * criptográfico.
 *
 * As duas funções usavam `Math.random()`. O gerador do V8 tem estado recuperável a
 * partir de algumas saídas, e os caracteres saem em sequência do mesmo estado: quem
 * observa um valor deriva os seguintes. O segredo é o que autentica o webhook por HMAC
 * e o path é o endereço público dele.
 *
 * O teste verifica o que dá para verificar sem estatística frágil: a fonte usada, o
 * formato, e que não há enviesamento por resto de módulo.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { __testing } from '@/services/webhookTriggerService';

const { randomFromAlphabet, generateWebhookPath, generateWebhookSecret } = __testing;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('geração de segredo e path de webhook', () => {
  it('usa crypto.getRandomValues, não Math.random', () => {
    const getRandomValues = vi.spyOn(crypto, 'getRandomValues');
    const mathRandom = vi.spyOn(Math, 'random');

    generateWebhookSecret();
    generateWebhookPath();

    expect(getRandomValues).toHaveBeenCalled();
    expect(mathRandom).not.toHaveBeenCalled();
  });

  it('descarta o byte que enviesaria a distribuição (rejeição de módulo)', () => {
    // Alfabeto de 10 → max = 250. O byte 255 tem de ser descartado; se fosse usado com
    // `% 10` daria '5' e os primeiros caracteres ficariam mais prováveis.
    const alphabet = '0123456789';
    let call = 0;
    vi.spyOn(crypto, 'getRandomValues').mockImplementation(
      <T extends ArrayBufferView | null>(array: T): T => {
        (array as unknown as Uint8Array).fill(call === 0 ? 255 : 7);
        call += 1;
        return array;
      },
    );

    // Primeira rodada é toda de bytes 255 (descartados); a segunda, de 7.
    expect(randomFromAlphabet(4, alphabet)).toBe('7777');
  });

  it('mantém o formato que o resto do sistema espera', () => {
    expect(generateWebhookSecret()).toMatch(/^whsec_[A-Za-z0-9]{32}$/);
    expect(generateWebhookPath()).toMatch(/^\/webhooks\/[a-z0-9]{8}-[a-z0-9]{4}-[a-z0-9]{4}$/);
  });

  it('não repete valor entre chamadas', () => {
    const segredos = new Set(Array.from({ length: 50 }, () => generateWebhookSecret()));
    const paths = new Set(Array.from({ length: 50 }, () => generateWebhookPath()));
    expect(segredos.size).toBe(50);
    expect(paths.size).toBe(50);
  });

  it('respeita o comprimento pedido', () => {
    expect(randomFromAlphabet(1, 'ab')).toHaveLength(1);
    expect(randomFromAlphabet(64, 'abcdef')).toHaveLength(64);
  });
});
