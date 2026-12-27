import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import {
  checkRateLimit,
  checkRateLimitFromRequest,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
} from '../../supabase/functions/_shared/rate-limiter';

// O limitador que as edges usam. O contador mora no módulo: cada caso usa um identificador seu.
const JANELA = { windowMs: 60_000, maxRequests: 3, name: 'teste' };
const pedido = (headers: Record<string, string>) => new Request('https://x.test/', { headers });

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-27T12:00:00Z') }));
afterEach(() => vi.useRealTimers());

describe('Rate Limiter Logic', () => {
  it('allows requests within limit', () => {
    for (const restantes of [2, 1, 0]) {
      expect(checkRateLimit('dentro', JANELA)).toMatchObject({
        allowed: true,
        remaining: restantes,
        limit: 3,
        retryAfterMs: 0,
      });
    }
  });

  it('blocks requests exceeding limit', () => {
    for (let i = 0; i < 3; i++) checkRateLimit('acima', JANELA);
    vi.advanceTimersByTime(20_000);
    const recusada = checkRateLimit('acima', JANELA);
    expect(recusada).toMatchObject({ allowed: false, remaining: 0, limit: 3 });
    // Volta quando a mais antiga sair da janela, não uma janela inteira depois.
    expect(recusada.retryAfterMs).toBe(40_000);
    // Quem insiste enquanto está bloqueado não empurra a liberação para a frente.
    vi.advanceTimersByTime(39_999);
    expect(checkRateLimit('acima', JANELA).allowed).toBe(false);
    vi.advanceTimersByTime(1);
    expect(checkRateLimit('acima', JANELA).allowed).toBe(true);
  });

  it('cleans expired timestamps', () => {
    // Janela deslizante: só o que ainda está dentro dela conta.
    checkRateLimit('desliza', JANELA);
    vi.advanceTimersByTime(30_000);
    checkRateLimit('desliza', JANELA);
    checkRateLimit('desliza', JANELA);
    expect(checkRateLimit('desliza', JANELA).allowed).toBe(false);
    vi.advanceTimersByTime(30_000); // a primeira expira
    expect(checkRateLimit('desliza', JANELA)).toMatchObject({ allowed: true, remaining: 0 });
    expect(checkRateLimit('desliza', JANELA).allowed).toBe(false);
  });

  it('um identificador não gasta a cota do outro', () => {
    for (let i = 0; i < 4; i++) checkRateLimit('usuario-a', JANELA);
    expect(checkRateLimit('usuario-a', JANELA).allowed).toBe(false);
    expect(checkRateLimit('usuario-b', JANELA).allowed).toBe(true);
  });
});

describe('getRateLimitIdentifier', () => {
  it('usa o usuário, depois a chave de API, depois o IP', () => {
    const tudo = { 'x-api-key': 'k'.repeat(40), 'x-forwarded-for': '10.0.0.1, 10.0.0.2' };
    expect(getRateLimitIdentifier(pedido(tudo), 'u1')).toBe('user:u1');
    expect(getRateLimitIdentifier(pedido(tudo))).toBe(`key:${'k'.repeat(16)}`);
    expect(getRateLimitIdentifier(pedido({ 'x-forwarded-for': '10.0.0.1, 10.0.0.2' }))).toBe('ip:10.0.0.1');
    expect(getRateLimitIdentifier(pedido({ 'x-real-ip': '10.0.0.3' }))).toBe('ip:10.0.0.3');
    expect(getRateLimitIdentifier(pedido({}))).toBe('ip:unknown');
  });

  it('a chave pública do projeto (`apikey`) não vira um contador único para todos', () => {
    const a = pedido({ apikey: 'anon-do-projeto', 'x-forwarded-for': '10.0.1.1' });
    const b = pedido({ apikey: 'anon-do-projeto', 'x-forwarded-for': '10.0.1.2' });
    expect(getRateLimitIdentifier(a)).not.toBe(getRateLimitIdentifier(b));
  });
});

describe('uso pelas edges', () => {
  it('checkRateLimitFromRequest aplica o preset ao chamador da requisição', () => {
    const req = pedido({ 'x-forwarded-for': '10.0.2.1' });
    const { maxRequests } = RATE_LIMITS.oracle;
    for (let i = 0; i < maxRequests; i++) {
      expect(checkRateLimitFromRequest(req, { preset: 'oracle' }).allowed).toBe(true);
    }
    expect(checkRateLimitFromRequest(req, { preset: 'oracle' }).allowed).toBe(false);
  });

  it('a recusa vira 429 com Retry-After em segundos e os cabeçalhos de CORS', async () => {
    for (let i = 0; i < 3; i++) checkRateLimit('resposta', JANELA);
    vi.advanceTimersByTime(500);
    const res = createRateLimitResponse(checkRateLimit('resposta', JANELA), {
      'Access-Control-Allow-Origin': 'https://app.test',
    });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('60');
    expect(res.headers.get('X-RateLimit-Limit')).toBe('3');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://app.test');
    expect(await res.json()).toMatchObject({ remaining: 0, retryAfterSeconds: 60 });
  });
});
