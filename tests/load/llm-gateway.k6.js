/**
 * ═══════════════════════════════════════════════════════════════
 * k6 load test — llm-gateway edge function (critical path)
 * ═══════════════════════════════════════════════════════════════
 *
 * Modes:
 *   Smoke (default if --vus/--duration set): 1 VU, 30s — sanity check
 *   Load  (default scenario): ramp 0→20 VUs in 1m, sustain 3m, ramp-down 30s
 *
 * Required env:
 *   SUPABASE_URL, SUPABASE_ANON_KEY
 *
 * Nunca envia a service_role: o gateway exige usuário (auth.getUser) e responde 401
 * tanto para ela quanto para a chave anon, então a chave privilegiada não media nada a mais.
 *
 * Run:
 *   k6 run tests/load/llm-gateway.k6.js                   # full load
 *   k6 run --vus 1 --duration 30s tests/load/llm-gateway.k6.js  # smoke
 *
 * Thresholds violated => exit code != 0 (fails CI).
 */
import http from "k6/http";
import { check, sleep, fail } from "k6";
import { Trend, Rate } from "k6/metrics";

const SUPABASE_URL = __ENV.SUPABASE_URL || __ENV.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = __ENV.SUPABASE_ANON_KEY || __ENV.VITE_SUPABASE_PUBLISHABLE_KEY;

// Pular só de propósito: LOAD_TEST_SKIP=1, ou PR do Dependabot, que não recebe os secrets. Fora
// disso, sem URL ou chave o teste falha — antes cada VU dormia e o job fechava verde sem requisição.
const PULADO = __ENV.LOAD_TEST_SKIP === "1" || __ENV.GITHUB_ACTOR === "dependabot[bot]";
if (PULADO) {
  console.warn("⚠️  SKIP — teste de carga pulado de propósito; nenhuma requisição será feita.");
} else if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error(
    "SUPABASE_URL / SUPABASE_ANON_KEY não definidas: nada seria medido. Defina as duas, ou LOAD_TEST_SKIP=1.",
  );
}

// O teste é "auth-only": mede o caminho até a recusa de quem não é usuário. Valem 200 e o 401 que a
// PRÓPRIA edge devolve. 401 do gateway da plataforma, 404 (edge fora do ar) e qualquer outro 4xx
// são falha: são respostas instantâneas, e contá-las como sucesso deixava a carga verde sem que uma
// chamada tivesse chegado ao gateway de LLM.
http.setResponseCallback(http.expectedStatuses(200, 401));

/** 200 com corpo, ou o 401 da edge: envelope `{ error }`; a plataforma responde `{ code, message }`. */
function respondidoPelaEdge(res) {
  if (res.status !== 200 && res.status !== 401) return false;
  try {
    const corpo = res.json();
    return res.status === 200 ? corpo !== null : typeof corpo.error === "string";
  } catch {
    return false;
  }
}

const llmLatency = new Trend("llm_gateway_latency_ms", true);
const llmSuccess = new Rate("llm_gateway_success");

export const options = {
  scenarios: {
    load: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "1m", target: 20 },
        { duration: "3m", target: 20 },
        { duration: "30s", target: 0 },
      ],
      gracefulRampDown: "10s",
    },
  },
  thresholds: PULADO ? {} : {
    // Zero requisições não é aprovação.
    http_reqs: ["count>0"],
    http_req_duration: ["p(95)<2000", "p(99)<5000"],
    http_req_failed: ["rate<0.01"],
    checks: ["rate>0.95"],
    llm_gateway_latency_ms: ["p(95)<2000"],
    llm_gateway_success: ["rate>0.95"],
  },
  // Honors CLI --vus/--duration override (smoke mode disables ramping)
  discardResponseBodies: false,
};

const ENDPOINT = `${SUPABASE_URL}/functions/v1/llm-gateway`;

export default function () {
  if (PULADO) {
    sleep(1);
    return;
  }

  const payload = JSON.stringify({
    model: "google/gemini-2.5-flash-lite",
    messages: [
      { role: "user", content: "Reply with exactly: OK" },
    ],
    max_tokens: 10,
    temperature: 0,
  });

  const params = {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      apikey: SUPABASE_ANON_KEY,
    },
    timeout: "30s",
    tags: { endpoint: "llm-gateway" },
  };

  const res = http.post(ENDPOINT, payload, params);

  llmLatency.add(res.timings.duration);
  const ok = check(res, {
    "respondido pela edge (200 ou o 401 dela)": respondidoPelaEdge,
    "response under 5s": (r) => r.timings.duration < 5000,
    "has body": (r) => r.body && r.body.length > 0,
  });
  llmSuccess.add(ok);

  sleep(Math.random() * 2 + 1); // 1–3s between requests per VU
}

export function handleSummary(data) {
  return {
    "summary.json": JSON.stringify(data, null, 2),
    stdout: textSummary(data),
  };
}

function textSummary(data) {
  const m = data.metrics;
  const fmt = (n) => (typeof n === "number" ? n.toFixed(2) : "n/a");
  return `
═══════════════════════════════════════════════════════════════
  k6 Load Test — llm-gateway
═══════════════════════════════════════════════════════════════
  Total requests:    ${m.http_reqs?.values?.count ?? 0}
  Failed requests:   ${fmt(m.http_req_failed?.values?.rate * 100)}%
  Latency p(50):     ${fmt(m.http_req_duration?.values?.["p(50)"])} ms
  Latency p(95):     ${fmt(m.http_req_duration?.values?.["p(95)"])} ms
  Latency p(99):     ${fmt(m.http_req_duration?.values?.["p(99)"])} ms
  Checks passed:     ${fmt(m.checks?.values?.rate * 100)}%
═══════════════════════════════════════════════════════════════
`;
}
