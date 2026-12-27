import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertPublicUrl, fetchPublic } from '../../supabase/functions/_shared/urlGuard.ts';

const notFound = () => Object.assign(new Error('no record'), { name: 'NotFound' });

/** Finge o `Deno.resolveDns` do runtime de edge. */
function stubDns(a: string[], aaaa: string[] = []) {
  vi.stubGlobal('Deno', {
    resolveDns: async (_host: string, type: 'A' | 'AAAA') => {
      const records = type === 'A' ? a : aaaa;
      if (records.length === 0) throw notFound();
      return records;
    },
  });
}

function redirect(location: string, status = 302) {
  return new Response(null, { status, headers: { location } });
}

afterEach(() => vi.unstubAllGlobals());

describe('assertPublicUrl', () => {
  it.each([
    'http://localhost:8000',
    'http://LOCALHOST./x',
    'http://metadata.google.internal/computeMetadata/v1/',
    'http://kong:8000',
    'http://127.0.0.1',
    'http://2130706433',
    'http://0x7f.0.0.1',
    'http://0177.0.0.1',
    'http://127.1',
    'http://0',
    'http://10.0.0.5',
    'http://172.31.255.255',
    'http://192.168.1.1',
    'http://169.254.169.254/latest/meta-data/',
    'http://100.100.100.200',
    'http://[::1]',
    'http://[::]',
    'http://[::ffff:127.0.0.1]',
    'http://[::ffff:a9fe:a9fe]',
    'http://[64:ff9b::169.254.169.254]',
    'http://[2002:7f00:1::]',
    'http://[fe80::1]',
    'http://[fd00:ec2::254]',
  ])('bloqueia %s', async (url) => {
    await expect(assertPublicUrl(url)).rejects.toMatchObject({ code: 'blocked' });
  });

  it.each(['file:///etc/passwd', 'ftp://example.com', 'data:text/plain,a', 'nao e url'])(
    'recusa %s',
    async (url) => {
      await expect(assertPublicUrl(url)).rejects.toMatchObject({ code: 'invalid_url' });
    },
  );

  it('aceita destino publico, inclusive sem Deno.resolveDns', async () => {
    await expect(assertPublicUrl('https://example.com/a')).resolves.toBeInstanceOf(URL);
    await expect(assertPublicUrl('http://93.184.215.14')).resolves.toBeInstanceOf(URL);
    await expect(assertPublicUrl('http://[2606:4700::1111]')).resolves.toBeInstanceOf(URL);
  });

  it('bloqueia quando qualquer endereco resolvido e privado', async () => {
    stubDns(['93.184.215.14'], ['fd00::1']);
    await expect(assertPublicUrl('https://rebind.example.com')).rejects.toMatchObject({
      code: 'blocked',
    });
  });

  it('fecha a porta quando o host nao resolve', async () => {
    stubDns([]);
    await expect(assertPublicUrl('https://nao-existe.example.com')).rejects.toMatchObject({
      code: 'dns',
    });
  });
});

describe('fetchPublic', () => {
  it('revalida cada redirect e nao chama o destino interno', async () => {
    const fetchMock = vi.fn().mockResolvedValue(redirect('http://169.254.169.254/'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchPublic('https://example.com')).rejects.toMatchObject({ code: 'blocked' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: 'manual' });
  });

  it('nao leva credencial para outra origem', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(redirect('https://outro.example.org/b'))
      .mockResolvedValueOnce(new Response('ok'));
    vi.stubGlobal('fetch', fetchMock);
    const res = await fetchPublic('https://example.com/a', {
      init: {
        method: 'POST',
        body: '{}',
        headers: { authorization: 'Bearer x', 'x-api-key': 'y', accept: 'text/plain' },
      },
    });
    expect(await res.text()).toBe('ok');
    expect(res.url).toBe('https://outro.example.org/b');
    const [, second] = fetchMock.mock.calls[1];
    expect(second.method).toBe('GET');
    expect(second.body).toBeUndefined();
    expect([...second.headers.keys()]).toEqual(['accept']);
  });

  it('corta o corpo que passa de maxBytes durante o streaming', async () => {
    const cancel = vi.fn();
    const endless = new ReadableStream<Uint8Array>({
      pull: (controller) => controller.enqueue(new Uint8Array(512)),
      cancel,
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(endless)));
    await expect(fetchPublic('https://example.com', { maxBytes: 1024 })).rejects.toMatchObject({
      code: 'too_large',
    });
    expect(cancel).toHaveBeenCalled();
  });

  it('aplica o prazo tambem a leitura do corpo', async () => {
    const stuck = new ReadableStream<Uint8Array>({ pull: () => new Promise<void>(() => {}) });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(stuck)));
    await expect(fetchPublic('https://example.com', { timeoutMs: 20 })).rejects.toMatchObject({
      code: 'timeout',
    });
  });

  it('para em loop de redirect', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => redirect('/de-novo'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchPublic('https://example.com')).rejects.toMatchObject({ code: 'redirect' });
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });
});
