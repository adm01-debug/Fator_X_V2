/**
 * pingTarget ? sonda HTTP de um alvo de saude. Extraida do index para ser testavel
 * sem subir o `Deno.serve` (o index le env no import e registra o listener).
 */

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

export async function pingTarget(target: string): Promise<{
  success: boolean;
  latency_ms: number;
  status_code: number | null;
  error: string | null;
}> {
  const start = performance.now();
  try {
    let url: string;
    let init: RequestInit = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${SERVICE_ROLE}`,
        apikey: SERVICE_ROLE,
        'x-synthetic-probe': '1',
      },
      signal: AbortSignal.timeout(15_000),
    };

    if (target === 'health') {
      url = `${SUPABASE_URL}/rest/v1/`;
      init = {
        method: 'GET',
        headers: { apikey: SERVICE_ROLE },
        signal: AbortSignal.timeout(15_000),
      };
    } else if (target === 'llm-gateway') {
      url = `${SUPABASE_URL}/functions/v1/llm-gateway`;
      init.body = JSON.stringify({
        synthetic: true,
        messages: [{ role: 'user', content: 'ping' }],
        model: 'google/gemini-2.5-flash-lite',
      });
    } else if (target === 'agent-workflow-runner') {
      url = `${SUPABASE_URL}/functions/v1/agent-workflow-runner`;
      init.body = JSON.stringify({ synthetic: true });
    } else {
      return {
        success: false,
        latency_ms: 0,
        status_code: null,
        error: `unknown target: ${target}`,
      };
    }

    const resp = await fetch(url, init);
    const latency_ms = Math.round(performance.now() - start);
    // Synthetic probes accept 2xx OR 4xx (auth/validation = service alive); only 5xx + network = down.
    // Excecao: 401/403 significa que a sonda NAO passou pela identidade e portanto NAO mediu o
    // alvo. Contar como sucesso deixava o painel verde mesmo com a porta inacessivel (medido em
    // 31/12/2026: llm-gateway exige token de usuario e a sonda sai com service_role -> 401 sempre).
    // O resultado continua gravado (nao e queda), mas marcado para o painel mostrar "nao mediu".
    const mediu = resp.status !== 401 && resp.status !== 403;
    const success = resp.status < 500 && mediu;
    return {
      success,
      latency_ms,
      status_code: resp.status,
      error: mediu ? (success ? null : `HTTP ${resp.status}`) : `HTTP ${resp.status}: sonda nao autenticada (nao mediu o alvo)`,
    };
  } catch (e) {
    return {
      success: false,
      latency_ms: Math.round(performance.now() - start),
      status_code: null,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

