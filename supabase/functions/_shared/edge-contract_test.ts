// Contract tests para Edge Functions críticas.
//
// Objetivo:
//   1. Preflight OPTIONS retorna CORS válido (Allow-Origin = origem ou "*").
//   2. Payload inválido é rejeitado com 4xx (Zod ativo) e o corpo é JSON com { error }.
//   3. Respostas de erro preservam CORS.
//   4. Origem maliciosa não é refletida com o Origin exato.
//   5. Respostas de erro 422 seguem o contrato { error, code, fields }.
//   6. Versionamento via x-api-version é honrado ou rejeitado com 400.
//
// ESTE ARQUIVO CHAMA AS EDGES PUBLICADAS. Por isso:
//   - só roda contra a rede na CI (que injeta VITE_SUPABASE_URL) ou com
//     EDGE_CONTRACT_LIVE=1 e a URL dita por quem rodou. Não há URL de produção de reserva:
//     um `deno test` na pasta `_shared` batia em produção sem ninguém pedir;
//   - só faz chamada que a edge recusa ANTES de gravar dado. O corpo sem assinatura no
//     `whatsapp-webhook` deixava uma linha em `whatsapp_webhook_events` por chamada (2.379 em
//     27/12/2026); a recusa por assinatura é provada offline em `whatsapp-webhook/index.test.ts`.
//     Sobra a métrica `edge_invocations`, que toda invocação de edge grava.
//
// Local:  EDGE_CONTRACT_LIVE=1 VITE_SUPABASE_URL=… VITE_SUPABASE_PUBLISHABLE_KEY=… \
//           deno test --allow-net --allow-env --allow-read supabase/functions/_shared/edge-contract_test.ts
// CI:     job "edge-contracts" em .github/workflows/ci.yml.
//
// Nota sobre timeouts em CI: funções a frio (cold-start) em ambientes de CI
// podem demorar até 10–15 s na primeira invocação. Considere aumentar o
// timeout padrão do Deno se o runner for lento.

import { assert } from 'https://deno.land/std@0.224.0/assert/mod.ts';

// Testes de contrato OFFLINE (sem rede): registram-se pelo import. O job
// "Edge Function Contract Tests" do ci.yml roda APENAS o caminho deste arquivo,
// então é o import que os coloca no CI. Eles são o que de fato prova o 422 —
// os casos [422 shape] daqui dependem do deploy e, medido em 25/12/2026, nenhum
// chega a exercitar validação (401/404/405 vêm antes do Zod).
import './contract-schemas_test.ts';

// Só VITE_SUPABASE_URL diz o alvo. SUPABASE_URL não serve de reserva: `contract-schemas_test.ts`,
// importado acima, a preenche com a URL de produção para montar respostas offline.
const SUPABASE_URL = Deno.env.get('VITE_SUPABASE_URL') || '';
// Use || (not ??) so empty-string secrets from CI fall through to the fallback.
const ANON =
  Deno.env.get('VITE_SUPABASE_PUBLISHABLE_KEY') ||
  Deno.env.get('SUPABASE_ANON_KEY') ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFkbG56b3B4cmxzb2xqY3JjbXp2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg0MDAwMDAsImV4cCI6MjA5Mzk3NjAwMH0.placeholder';

const AO_VIVO = Deno.env.get('EDGE_CONTRACT_LIVE') === '1' || Deno.env.get('GITHUB_ACTIONS') === 'true';
if (AO_VIVO && !SUPABASE_URL) {
  throw new Error('Teste vivo das edges pedido sem VITE_SUPABASE_URL: diga contra qual projeto rodar.');
}
if (!AO_VIVO) {
  console.warn('[edge-contract] casos vivos ignorados: EDGE_CONTRACT_LIVE=1 os liga contra a URL informada.');
}

/** `Deno.test` dos casos que saem para a rede. Fora da CI e sem pedido explícito, não rodam. */
function testeVivo(name: string, fn: () => Promise<void>) {
  Deno.test({ name, fn, ignore: !AO_VIVO });
}

const ORIGIN = 'https://app.promobrindes.com.br';

type Target = {
  name: string;
  /** Corpo garantidamente inválido para o schema desta função. */
  invalidBody: Record<string, unknown>;
  /** Se true, apenas testa CORS (schema aceita qualquer objeto). */
  corsOnly?: boolean;
  /** `x-api-version` a mandar, quando só ela faz o contrato recusar antes de a edge gravar. */
  apiVersion?: string;
};

const TARGETS: Target[] = [
  // ── Targets originais ────────────────────────────────────────────────────
  { name: 'semantic-search', invalidBody: {} },
  { name: 'global-search', invalidBody: { limit: -1 }, corsOnly: true },
  { name: 'kb-analyze-gaps', invalidBody: { knowledge_base_id: 'not-a-uuid' } },
  { name: 'kb-translate-article', invalidBody: { article_id: 'x' } },
  { name: 'voice-transcribe', invalidBody: {} },
  { name: 'voice-synthesize', invalidBody: {} },
  { name: 'graph-execute', invalidBody: { graph_id: 'not-a-uuid' } },
  { name: 'incident-orchestrator', invalidBody: { playbook_id: 'nope' } },
  { name: 'notification-sender', invalidBody: { channel: 'carrier-pigeon' } },
  { name: 'widget-proxy', invalidBody: { message: '' } },
  { name: 'quick-agent-test', invalidBody: {} },

  // ── Novos targets ─────────────────────────────────────────────────────────
  // event_type: "" viola min(1) no WebhookReceiverContracts.v1
  { name: 'webhook-receiver', invalidBody: { event_type: '' } },
  // entry deve ser array segundo WhatsAppWebhookContracts.v2. Sem a versão a edge usa a v1,
  // que aceita qualquer objeto: o corpo passava, caía na assinatura e virava linha gravada.
  { name: 'whatsapp-webhook', invalidBody: { entry: 'not-an-array' }, apiVersion: 'v2' },
  // v1 usa passthrough; qualquer objeto é válido → apenas CORS
  { name: 'bitrix24-webhook', invalidBody: {}, corsOnly: true },
  // type: "" viola z.string() em OpenclawWebhookContracts.v1 (string vazia é inválida no v2 min(1))
  { name: 'openclaw-webhook', invalidBody: { type: '' } },
  // "unknown_type" não pertence ao enum ['url_verification','event_callback']
  { name: 'slack-events-webhook', invalidBody: { type: 'unknown_type' } },
  // messages: [] viola .min(1) em LLMGatewayContracts.v1
  { name: 'llm-gateway', invalidBody: { model: 'x', messages: [] } },
  // geo-code: sem address viola o schema (action geocode exige address)
  { name: 'geo-code', invalidBody: { action: 'geocode' } },
  // voice-session: action fora de ['start','end'] viola o enum
  { name: 'voice-session', invalidBody: { action: 'append' } },
];

const fnUrl = (name: string) => `${SUPABASE_URL}/functions/v1/${name}`;

// Classificacao do pulo por ambiente: 5xx + marcador de env/secret ausente.
Deno.test('[resiliencia] classifica 5xx de env ausente sem afrouxar outros 5xx', () => {
  assert(faltaAmbienteNoDeploy(500, '[ENV-MISSING] Required environment variable "X" is not set.'));
  assert(faltaAmbienteNoDeploy(503, '{"error":"secret_not_configured"}'));
  assert(faltaAmbienteNoDeploy(500, 'provider_not_configured: hermes'));
  assert(!faltaAmbienteNoDeploy(500, 'Internal Server Error'));
  assert(!faltaAmbienteNoDeploy(404, '[ENV-MISSING] Required environment variable "X"'));
  assert(!faltaAmbienteNoDeploy(422, 'secret_not_configured'));
});

// Alvos cujo boot no deploy falhou por env/secret ausente (nao por contrato):
// o preflight devolve 5xx com `[ENV-MISSING]` ou `*_not_configured`. Falhar aqui
// acusaria configuracao de ambiente, nao regressao de contrato - avisamos e pulamos
// as assercoes do alvo. Com o ambiente completo o teste segue estrito.
const semAmbienteNoDeploy = new Set<string>();

function faltaAmbienteNoDeploy(status: number, corpo: string): boolean {
  if (status < 500) return false;
  return (
    corpo.includes('[ENV-MISSING]') ||
    corpo.includes('secret_not_configured') ||
    corpo.includes('provider_not_configured')
  );
}

function assertValidCors(headers: Headers, ctx: string) {
  const allow = headers.get('access-control-allow-origin');
  assert(allow, `${ctx}: Access-Control-Allow-Origin ausente`);
  assert(allow === ORIGIN || allow === '*', `${ctx}: Allow-Origin inesperado (${allow})`);
}

/** Resposta ao corpo inválido, uma chamada por alvo: os dois loops abaixo leem a mesma. */
const respostas = new Map<string, Promise<{ status: number; headers: Headers; text: string }>>();
function respostaAoCorpoInvalido(target: Target) {
  let resposta = respostas.get(target.name);
  if (!resposta) {
    resposta = fetch(fnUrl(target.name), {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Authorization: `Bearer ${ANON}`,
        apikey: ANON,
        'Content-Type': 'application/json',
        ...(target.apiVersion ? { 'x-api-version': target.apiVersion } : {}),
      },
      body: JSON.stringify(target.invalidBody),
    }).then(async (res) => ({ status: res.status, headers: res.headers, text: await res.text() }));
    respostas.set(target.name, resposta);
  }
  return resposta;
}

// ── Loop principal: CORS preflight + rejeição de payload inválido ─────────

for (const target of TARGETS) {
  testeVivo(`[CORS preflight] ${target.name}`, async () => {
    const res = await fetch(fnUrl(target.name), {
      method: 'OPTIONS',
      headers: {
        Origin: ORIGIN,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization, content-type, apikey',
      },
    });
    const corpoPreflight = res.status >= 500 ? await res.text() : '';
    if (res.status < 500) await res.body?.cancel();
    if (faltaAmbienteNoDeploy(res.status, corpoPreflight)) {
      semAmbienteNoDeploy.add(target.name);
      console.warn(
        `[CORS preflight] ${target.name}: deploy sem env/secret (${res.status}) - contrato deste alvo pulado`,
      );
      return;
    }
    assert([200, 204].includes(res.status), `esperado 200/204, recebido ${res.status}`);
    assertValidCors(res.headers, `preflight ${target.name}`);
    const allowHeaders = (res.headers.get('access-control-allow-headers') ?? '').toLowerCase();
    assert(
      allowHeaders.includes('authorization') && allowHeaders.includes('content-type'),
      `${target.name}: Allow-Headers deve incluir authorization e content-type`,
    );
  });

  if (target.corsOnly) continue;

  testeVivo(`[Zod inválido] ${target.name} rejeita com 4xx + CORS`, async () => {
    if (semAmbienteNoDeploy.has(target.name)) {
      console.warn(`[Zod] ${target.name}: deploy sem env/secret - pulado`);
      return;
    }
    const res = await respostaAoCorpoInvalido(target);
    const text = res.text;
    assert(
      res.status >= 400 && res.status < 500,
      `[${target.name}] status ${res.status} não é 4xx: ${text.slice(0, 200)}`,
    );
    assertValidCors(res.headers, `error ${target.name}`);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`[${target.name}] corpo não-JSON: ${text.slice(0, 200)}`);
    }
    assert(
      parsed && typeof parsed === 'object' && 'error' in (parsed as object),
      `[${target.name}] corpo sem campo error: ${text.slice(0, 200)}`,
    );
  });
}

// ── Loop 422: verifica a forma do corpo de erro para funções com Zod ──────
//
// Para targets sem corsOnly, testa que erros 422 seguem o contrato:
//   { error: string, code: "VALIDATION_ERROR", fields: Array<{ field, message }> }
// Para outros 4xx, verifica apenas que há campo `error`.
// Se a função aceitar o payload (status não-4xx), o teste é ignorado.

for (const target of TARGETS) {
  if (target.corsOnly) continue;

  testeVivo(`[422 shape] ${target.name} → error body has { error, code, fields }`, async () => {
    if (semAmbienteNoDeploy.has(target.name)) {
      console.warn(`[422 shape] ${target.name}: deploy sem env/secret - pulado`);
      return;
    }
    const res = await respostaAoCorpoInvalido(target);
    const text = res.text;

    // Funções que aceitam corpos desconhecidos podem retornar 2xx;
    // nesse caso não há contrato de erro para verificar.
    if (res.status < 400 || res.status >= 500) {
      console.log(
        `[422 shape] ${target.name}: status ${res.status} — fora da faixa 4xx, pulando verificação de corpo`,
      );
      return;
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error(
        `[422 shape] ${target.name}: corpo não-JSON (status ${res.status}): ${text.slice(0, 200)}`,
      );
    }

    if (res.status === 422) {
      // Contrato completo: { error: string, code: "VALIDATION_ERROR", fields: Array }
      assert(
        typeof parsed.error === 'string',
        `[422 shape] ${target.name}: 'error' deve ser string, recebido: ${JSON.stringify(parsed.error)}`,
      );
      assert(
        parsed.code === 'VALIDATION_ERROR',
        `[422 shape] ${target.name}: 'code' deve ser "VALIDATION_ERROR", recebido: ${JSON.stringify(parsed.code)}`,
      );
      assert(
        Array.isArray(parsed.fields),
        `[422 shape] ${target.name}: 'fields' deve ser array, recebido: ${JSON.stringify(parsed.fields)}`,
      );
      const fields = parsed.fields as Array<Record<string, unknown>>;
      assert(fields.length > 0, `[422 shape] ${target.name}: 'fields' não pode ser vazio`);
      const first = fields[0];
      assert(
        typeof first.field === 'string',
        `[422 shape] ${target.name}: fields[0].field deve ser string, recebido: ${JSON.stringify(first.field)}`,
      );
      assert(
        typeof first.message === 'string',
        `[422 shape] ${target.name}: fields[0].message deve ser string, recebido: ${JSON.stringify(first.message)}`,
      );
    } else {
      // Qualquer outro 4xx: não é obrigatório usar Zod, mas deve ter { error }
      assert(
        typeof parsed.error === 'string' || 'error' in parsed,
        `[422 shape] ${target.name}: corpo ${res.status} sem campo 'error': ${text.slice(0, 200)}`,
      );
    }
  });
}

// O 422 aqui é obrigatório, não "qualquer 4xx": 401 significaria que o corpo passou do contrato,
// chegou à assinatura e virou linha em `whatsapp_webhook_events` de produção.
testeVivo('[422 shape] whatsapp-webhook recusa no contrato, antes de gravar', async () => {
  const alvo = TARGETS.find((t) => t.name === 'whatsapp-webhook')!;
  if (semAmbienteNoDeploy.has(alvo.name)) return;
  const res = await respostaAoCorpoInvalido(alvo);
  assert(res.status === 422, `esperado 422, recebido ${res.status}: ${res.text.slice(0, 200)}`);
});

// ── Testes de versionamento (webhook-receiver) ────────────────────────────

testeVivo(
  '[Version] webhook-receiver v1 → x-api-version: v1 header + valid v1 body returns non-401/403',
  async () => {
    // Corpo válido para WebhookReceiverContracts.v1
    const validV1Body = {
      event_type: 'test.event',
      payload: { foo: 'bar' },
    };
    const res = await fetch(fnUrl('webhook-receiver'), {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        Authorization: `Bearer ${ANON}`,
        apikey: ANON,
        'Content-Type': 'application/json',
        'x-api-version': 'v1',
      },
      body: JSON.stringify(validV1Body),
    });
    await res.body?.cancel();
    assert(
      res.status !== 401 && res.status !== 403,
      `[Version] webhook-receiver v1: esperado status não-401/403, recebido ${res.status}`,
    );
  },
);

testeVivo('[Version] webhook-receiver → unsupported version returns 400', async () => {
  const res = await fetch(fnUrl('webhook-receiver'), {
    method: 'POST',
    headers: {
      Origin: ORIGIN,
      Authorization: `Bearer ${ANON}`,
      apikey: ANON,
      'Content-Type': 'application/json',
      'x-api-version': 'v999',
    },
    body: JSON.stringify({ event_type: 'test.event' }),
  });
  const text = await res.text();
  assert(
    res.status === 400,
    `[Version] webhook-receiver v999: esperado 400, recebido ${res.status}: ${text.slice(0, 200)}`,
  );
});

// ── CORS em respostas de erro com origem desconhecida ─────────────────────

testeVivo(
  '[CORS] error responses from semantic-search do NOT reflect unknown origins',
  async () => {
    const evil = 'https://evil.example.com';
    // Payload inválido para forçar 4xx (o campo 'query' é obrigatório)
    const res = await fetch(fnUrl('semantic-search'), {
      method: 'POST',
      headers: {
        Origin: evil,
        Authorization: `Bearer ${ANON}`,
        apikey: ANON,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    await res.body?.cancel();
    const allowOrigin = res.headers.get('access-control-allow-origin');
    assert(
      allowOrigin !== evil,
      `[CORS] semantic-search refletiu a origem maliciosa "${evil}" em resposta de erro`,
    );
  },
);

// ── CORS preflight: origem não whitelistada não é refletida ───────────────

testeVivo('[CORS] origem não whitelistada não é refletida', async () => {
  const evil = 'https://evil.example.com';
  const res = await fetch(fnUrl('semantic-search'), {
    method: 'OPTIONS',
    headers: {
      Origin: evil,
      'Access-Control-Request-Method': 'POST',
    },
  });
  await res.body?.cancel();
  assert(res.headers.get('access-control-allow-origin') !== evil, 'CORS refletiu origem maliciosa');
});
