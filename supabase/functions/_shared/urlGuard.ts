// Guarda para fetch server-side de URL informada pelo usuario (anti-SSRF).
// Roda no Deno (edge function) e e importado por teste Vitest: nada de `Deno` no
// momento do import e nenhum import externo.
//
// Limite conhecido: o `fetch` resolve o DNS de novo depois da checagem, entao um
// DNS que troca a resposta entre as duas consultas (rebinding) nao e coberto.

export type UrlGuardCode = 'invalid_url' | 'blocked' | 'dns' | 'redirect' | 'timeout' | 'too_large';

export class UrlGuardError extends Error {
  readonly code: UrlGuardCode;

  constructor(code: UrlGuardCode, message: string) {
    super(message);
    this.name = 'UrlGuardError';
    this.code = code;
  }
}

export interface FetchPublicOptions {
  /** Prazo total: DNS, todos os redirects e a leitura do corpo. Padrao 10 s. */
  timeoutMs?: number;
  /** Teto do corpo da resposta, ja descomprimido. Padrao 5 MiB. */
  maxBytes?: number;
  init?: RequestInit;
}

type ResolveDns = (hostname: string, recordType: 'A' | 'AAAA') => Promise<string[]>;

const MAX_REDIRECTS = 5;
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);
const NULL_BODY_STATUS = new Set([204, 205, 304]);
/** Unicos headers do chamador que seguem num redirect para outra origem. */
const CROSS_ORIGIN_HEADERS = new Set(['accept', 'accept-language', 'content-type', 'user-agent']);
const BLOCKED_SUFFIXES = ['.localhost', '.local', '.localdomain', '.internal', '.home.arpa'];

const BLOCKED_V4: ReadonlyArray<readonly [string, number]> = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // CGNAT (inclui o metadata 100.100.100.200)
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local e metadata de nuvem
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reservado e broadcast
  ['168.63.129.16', 32], // metadata/wireserver da Azure (endereco "publico")
];

function parseIPv4(text: string): number | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  if (!match) return null;
  const parts = match.slice(1).map(Number);
  if (parts.some((part) => part > 255)) return null;
  return parts.reduce((acc, part) => acc * 256 + part, 0);
}

function parseIPv6(text: string): number[] | null {
  let source = text.toLowerCase().split('%')[0];
  const dotted = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(source);
  if (dotted) {
    const v4 = parseIPv4(dotted[2]);
    if (v4 === null) return null;
    source = `${dotted[1]}${Math.floor(v4 / 65536).toString(16)}:${(v4 % 65536).toString(16)}`;
  }
  const halves = source.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...head, ...new Array<string>(missing).fill('0'), ...tail];
  if (!groups.every((group) => /^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.map((group) => parseInt(group, 16));
}

function isBlockedV4(ip: number): boolean {
  return BLOCKED_V4.some(([base, bits]) => {
    const size = 2 ** (32 - bits);
    return Math.floor(ip / size) === Math.floor((parseIPv4(base) as number) / size);
  });
}

function isBlockedV6(g: number[]): boolean {
  const embedded = (hi: number, lo: number) => isBlockedV4(hi * 65536 + lo);
  const zeros = (from: number, to: number) => g.slice(from, to).every((group) => group === 0);
  // IPv4-mapped (::ffff:0:0/96) e NAT64 (64:ff9b::/96): vale o IPv4 embutido.
  if (zeros(0, 5) && g[5] === 0xffff) return embedded(g[6], g[7]);
  if (g[0] === 0x64 && g[1] === 0xff9b && zeros(2, 6)) return embedded(g[6], g[7]);
  // Fora do unicast global 2000::/3 ficam ::, ::1, ULA, link-local e multicast.
  if ((g[0] & 0xe000) !== 0x2000) return true;
  if (g[0] === 0x2002) return embedded(g[1], g[2]); // 6to4
  if (g[0] === 0x2001 && (g[1] < 0x0200 || g[1] === 0x0db8)) return true; // Teredo, documentacao
  return g[0] === 0x3fff && g[1] < 0x1000;
}

/** Endereco que nao se consegue interpretar conta como bloqueado. */
function isBlockedAddress(address: string): boolean {
  const v4 = parseIPv4(address);
  if (v4 !== null) return isBlockedV4(v4);
  const v6 = parseIPv6(address);
  return v6 === null || isBlockedV6(v6);
}

const hostNormalizado = (hostname: string): string =>
  hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');

/**
 * Host que se sabe interno sem consultar o DNS: endereco privado ou reservado, ou nome que so existe
 * em rede interna. `scheduleTarget.ts` usa a mesma regra onde a conferencia precisa ser sincrona.
 */
export function isBlockedHost(hostname: string): boolean {
  const host = hostNormalizado(hostname);
  if (host.includes(':') || parseIPv4(host) !== null) return isBlockedAddress(host);
  // Nome sem ponto (`localhost`, `metadata`, `kong`) so existe em rede interna.
  return !host.includes('.') || BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

/** Runtime que nao oferece ou nao permite a consulta (nao e falha do host). */
function isDnsUnsupported(error: Error): boolean {
  return (
    ['NotSupported', 'NotCapable', 'PermissionDenied'].includes(error?.name) ||
    /not (implemented|supported)|blocklisted|disabled/i.test(String(error?.message))
  );
}

/** `null` quando o runtime nao permite resolver DNS. */
async function resolveAll(hostname: string): Promise<string[] | null> {
  const deno = (globalThis as { Deno?: { resolveDns?: ResolveDns } }).Deno;
  if (typeof deno?.resolveDns !== 'function') return null;
  const results = await Promise.allSettled(
    (['A', 'AAAA'] as const).map(async (type) => await deno.resolveDns!(hostname, type)),
  );
  const addresses = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  const errors = results.flatMap((r) => (r.status === 'rejected' ? [r.reason as Error] : []));
  if (addresses.length === 0 && errors.some(isDnsUnsupported)) return null;
  // `NotFound` = sem registro daquele tipo. Qualquer outra falha fecha a porta.
  if (
    addresses.length === 0 ||
    errors.some((e) => e?.name !== 'NotFound' && !isDnsUnsupported(e))
  ) {
    throw new UrlGuardError('dns', `nao foi possivel resolver o host ${hostname}`);
  }
  return addresses;
}

function parseUrl(url: string | URL, base?: URL): URL {
  try {
    return new URL(url, base);
  } catch {
    throw new UrlGuardError('invalid_url', 'URL malformada');
  }
}

/**
 * Devolve a URL interpretada quando o destino e publico; senao lanca
 * `UrlGuardError`. O parser WHATWG ja converte IPv4 decimal, hexadecimal, octal
 * ou abreviado para a forma `a.b.c.d` antes da checagem.
 */
export async function assertPublicUrl(url: string | URL): Promise<URL> {
  const parsed = parseUrl(url);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new UrlGuardError('invalid_url', 'somente URLs http ou https');
  }
  if (parsed.username || parsed.password) {
    throw new UrlGuardError('invalid_url', 'URL nao pode carregar credencial');
  }
  const host = hostNormalizado(parsed.hostname);
  const blocked = () => new UrlGuardError('blocked', `destino nao permitido: ${host}`);

  if (isBlockedHost(host)) throw blocked();
  if (host.includes(':') || parseIPv4(host) !== null) return parsed;
  const addresses = await resolveAll(host);
  if (addresses?.some(isBlockedAddress)) throw blocked();
  return parsed;
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

async function bufferResponse(
  res: Response,
  finalUrl: URL,
  maxBytes: number,
  signal: AbortSignal,
): Promise<Response> {
  const tooLarge = () => new UrlGuardError('too_large', `resposta maior que ${maxBytes} bytes`);
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = res.body?.getReader();
  if (reader) {
    try {
      if (Number(res.headers.get('content-length')) > maxBytes) throw tooLarge();
      for (;;) {
        const { done, value } = await abortable(reader.read(), signal);
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) throw tooLarge();
        chunks.push(value);
      }
    } catch (error) {
      void reader.cancel().catch(() => {});
      throw error;
    }
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const headers = new Headers(res.headers);
  if (reader) {
    // O corpo entregue ja esta descomprimido e inteiro.
    headers.delete('content-encoding');
    headers.delete('content-length');
  }
  const out = new Response(!reader || NULL_BODY_STATUS.has(res.status) ? null : body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
  Object.defineProperty(out, 'url', { value: finalUrl.href });
  return out;
}

/**
 * `fetch` so para destino publico. Cada redirect e revalidado e o corpo e lido
 * aqui, com teto de tamanho: a resposta devolvida ja esta em memoria (nao serve
 * para streaming). `init.redirect` `manual` e `error` sao respeitados.
 */
export async function fetchPublic(
  url: string | URL,
  options: FetchPublicOptions = {},
): Promise<Response> {
  const { timeoutMs = 10_000, maxBytes = 5 * 1024 * 1024, init = {} } = options;
  const controller = new AbortController();
  const { signal } = controller;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const forwardAbort = () => controller.abort();
  if (init.signal?.aborted) forwardAbort();
  else init.signal?.addEventListener('abort', forwardAbort, { once: true });

  try {
    let target = await abortable(assertPublicUrl(url), signal);
    let method = (init.method ?? 'GET').toUpperCase();
    let body = init.body;
    const headers = new Headers(init.headers);

    for (let hop = 0; ; hop++) {
      signal.throwIfAborted();
      const res = await abortable(
        fetch(target.href, {
          ...init,
          method,
          body,
          headers: new Headers(headers),
          redirect: 'manual',
          signal,
        }),
        signal,
      );
      const location = REDIRECT_STATUS.has(res.status) ? res.headers.get('location') : null;
      if (!location || init.redirect === 'manual') {
        return await bufferResponse(res, target, maxBytes, signal);
      }
      void res.body?.cancel().catch(() => {});
      if (init.redirect === 'error') {
        throw new UrlGuardError('redirect', 'redirect nao permitido');
      }
      if (hop >= MAX_REDIRECTS) {
        throw new UrlGuardError('redirect', 'redirects demais');
      }
      const next = await abortable(assertPublicUrl(parseUrl(location, target)), signal);

      const becomesGet =
        (res.status === 303 && method !== 'HEAD') ||
        ((res.status === 301 || res.status === 302) && method === 'POST');
      if (becomesGet) {
        method = 'GET';
        body = undefined;
        headers.delete('content-type');
        headers.delete('content-length');
      } else if (typeof ReadableStream !== 'undefined' && body instanceof ReadableStream) {
        throw new UrlGuardError('redirect', 'corpo em stream nao pode ser reenviado no redirect');
      }
      if (next.origin !== target.origin) {
        // Credencial (Authorization, cookie, api key) nao vai para outra origem.
        for (const name of [...headerNames(headers)]) {
          if (!CROSS_ORIGIN_HEADERS.has(name)) headers.delete(name);
        }
      }
      target = next;
    }
  } catch (error) {
    if (timedOut) throw new UrlGuardError('timeout', `tempo esgotado (${timeoutMs} ms)`);
    throw error;
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener('abort', forwardAbort);
  }
}

function headerNames(headers: Headers): string[] {
  const names: string[] = [];
  headers.forEach((_value, name) => names.push(name));
  return names;
}
