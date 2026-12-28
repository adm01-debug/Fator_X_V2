import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const createSignedUrl = vi.fn();
const from = vi.fn();
const loggerError = vi.fn();

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    storage: {
      from: (...a: unknown[]) => {
        from(...a);
        return { createSignedUrl };
      },
    },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
    }),
  },
}));
vi.mock('@/lib/logger', () => ({
  logger: { error: (...a: unknown[]) => loggerError(...a), warn: vi.fn(), info: vi.fn() },
}));

const {
  getCachedSignedUrl,
  refetchSignedUrl,
  invalidateSignedUrl,
  getSignedUrlCacheStats,
  resetSignedUrlCacheStats,
  subscribeSignedUrlCacheStats,
} = await import('@/lib/signedUrlCache');

const ok = (url: string) => ({ data: { signedUrl: url }, error: null });

beforeEach(() => {
  createSignedUrl.mockReset();
  from.mockReset();
  loggerError.mockReset();
  resetSignedUrlCacheStats();
  invalidateSignedUrl('bucket', 'a.pdf');
  invalidateSignedUrl('bucket', 'b.pdf');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('getCachedSignedUrl', () => {
  it('busca no Storage e devolve a URL na primeira chamada', async () => {
    createSignedUrl.mockResolvedValue(ok('https://s/a.pdf'));

    await expect(getCachedSignedUrl('bucket', 'a.pdf')).resolves.toBe('https://s/a.pdf');
    expect(createSignedUrl).toHaveBeenCalledWith('a.pdf', 600);
  });

  it('serve do cache na segunda chamada sem tocar o Storage', async () => {
    createSignedUrl.mockResolvedValue(ok('https://s/a.pdf'));

    await getCachedSignedUrl('bucket', 'a.pdf');
    await getCachedSignedUrl('bucket', 'a.pdf');

    expect(createSignedUrl).toHaveBeenCalledTimes(1);
    expect(getSignedUrlCacheStats()).toMatchObject({ hits: 1, misses: 1 });
  });

  it('coalesce chamadas concorrentes ao mesmo par bucket/path numa unica requisicao', async () => {
    let resolveFetch: (v: unknown) => void = () => {};
    createSignedUrl.mockReturnValue(
      new Promise((r) => {
        resolveFetch = r;
      }),
    );

    const p1 = getCachedSignedUrl('bucket', 'b.pdf');
    const p2 = getCachedSignedUrl('bucket', 'b.pdf');
    resolveFetch(ok('https://s/b.pdf'));

    await expect(Promise.all([p1, p2])).resolves.toEqual(['https://s/b.pdf', 'https://s/b.pdf']);
    expect(createSignedUrl).toHaveBeenCalledTimes(1);
    expect(getSignedUrlCacheStats().inflightCoalesced).toBe(1);
  });

  it('tenta novamente apos erro transitorio e devolve a URL', async () => {
    vi.useFakeTimers();
    createSignedUrl
      .mockResolvedValueOnce({ data: null, error: { message: 'network' } })
      .mockResolvedValueOnce(ok('https://s/a.pdf'));

    const p = getCachedSignedUrl('bucket', 'a.pdf');
    await vi.runAllTimersAsync();

    await expect(p).resolves.toBe('https://s/a.pdf');
    expect(createSignedUrl).toHaveBeenCalledTimes(2);
    expect(getSignedUrlCacheStats().retries).toBe(1);
  });

  it('devolve null e registra erro quando as 3 tentativas falham', async () => {
    vi.useFakeTimers();
    createSignedUrl.mockResolvedValue({ data: null, error: { message: 'forbidden' } });

    const p = getCachedSignedUrl('bucket', 'a.pdf');
    await vi.runAllTimersAsync();

    await expect(p).resolves.toBeNull();
    expect(createSignedUrl).toHaveBeenCalledTimes(3);
    expect(getSignedUrlCacheStats().errors).toBe(1);
    expect(loggerError).toHaveBeenCalledWith(
      'signed_url_cache.fetch_failed',
      expect.objectContaining({ bucket: 'bucket', path: 'a.pdf', attempts: 3 }),
    );
  });
});

describe('invalidateSignedUrl', () => {
  it('descarta a entrada em cache, forcando nova busca no proximo get', async () => {
    createSignedUrl.mockResolvedValue(ok('https://s/a.pdf'));
    await getCachedSignedUrl('bucket', 'a.pdf');

    invalidateSignedUrl('bucket', 'a.pdf');
    createSignedUrl.mockResolvedValue(ok('https://s/a-v2.pdf'));

    await expect(getCachedSignedUrl('bucket', 'a.pdf')).resolves.toBe('https://s/a-v2.pdf');
    expect(createSignedUrl).toHaveBeenCalledTimes(2);
  });

  it('refetchSignedUrl ignora o cache mesmo com entrada valida', async () => {
    createSignedUrl.mockResolvedValue(ok('https://s/a.pdf'));
    await getCachedSignedUrl('bucket', 'a.pdf');

    createSignedUrl.mockResolvedValue(ok('https://s/a-novo.pdf'));
    await expect(refetchSignedUrl('bucket', 'a.pdf')).resolves.toBe('https://s/a-novo.pdf');
    expect(createSignedUrl).toHaveBeenCalledTimes(2);
  });
});

describe('telemetria', () => {
  it('calcula hitRate e avgFetchMs a partir das contagens', async () => {
    createSignedUrl.mockResolvedValue(ok('https://s/a.pdf'));
    await getCachedSignedUrl('bucket', 'a.pdf');
    await getCachedSignedUrl('bucket', 'a.pdf');

    const s = getSignedUrlCacheStats();
    expect(s.hitRate).toBeCloseTo(0.5);
    expect(s.fetches).toBe(1);
    expect(s.avgFetchMs).toBeGreaterThanOrEqual(0);
    expect(s.size).toBe(1);
  });

  it('hitRate e 0 antes de qualquer acesso', () => {
    expect(getSignedUrlCacheStats().hitRate).toBe(0);
  });

  it('subscribe emite o snapshot imediato e a cada atualizacao', async () => {
    const seen: number[] = [];
    const unsub = subscribeSignedUrlCacheStats((s) => seen.push(s.misses));
    createSignedUrl.mockResolvedValue(ok('https://s/a.pdf'));
    await getCachedSignedUrl('bucket', 'a.pdf');
    unsub();

    expect(seen[0]).toBe(0);
    expect(seen.at(-1)).toBe(1);
  });
});
