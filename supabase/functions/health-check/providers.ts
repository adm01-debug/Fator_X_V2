/**
 * Sonda dos provedores de IA: uma listagem autenticada e gratuita por provedor.
 * Pura (chave e `fetch` chegam por parâmetro) para rodar também nos testes do front.
 */
export interface ProviderCheck {
  status: 'healthy' | 'degraded' | 'unknown';
  latency_ms?: number;
  error?: string;
}

export async function checkProvider(
  url: string,
  apiKey: string | undefined,
  fetchImpl: (
    url: string,
    init: { headers: Record<string, string> },
  ) => Promise<{ ok: boolean; status: number }>,
): Promise<ProviderCheck> {
  if (!apiKey) return { status: 'unknown', error: 'não configurado' };
  const start = Date.now();
  try {
    const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${apiKey}` } });
    return {
      status: res.ok ? 'healthy' : 'degraded',
      latency_ms: Date.now() - start,
      ...(res.ok ? {} : { error: `HTTP ${res.status}` }),
    };
  } catch {
    return { status: 'degraded', latency_ms: Date.now() - start, error: 'sem resposta' };
  }
}

/** Provedor sem chave (`unknown`) não derruba o estado geral; só o banco leva a `down`. */
export function overallStatus(
  checks: Record<string, { status: string }>,
): 'healthy' | 'degraded' | 'down' {
  const statuses = Object.values(checks).map((c) => c.status);
  if (statuses.includes('down')) return 'down';
  return statuses.every((s) => s === 'healthy' || s === 'unknown') ? 'healthy' : 'degraded';
}
