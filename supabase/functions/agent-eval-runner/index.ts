// Eval Suite runner — executa dataset contra agente + LLM-as-judge
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { z } from '../_shared/mod.ts';
import { checkIdempotency, saveIdempotency } from '../_shared/idempotency.ts';

import {
  getCorsHeaders,
  requireEnv,
  validateRequiredEnv,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  fetchWithTimeout,
} from '../_shared/mod.ts';
import {
  AI_API_KEY_ENV,
  AI_CHAT_COMPLETIONS_URL,
  AI_CHAT_DEFAULTS,
  FALLBACK_PRICE_PER_1M,
  aiCostUsd,
  aiModel,
} from '../_shared/ai-provider.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
validateRequiredEnv(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY']);
const EvalRunnerBodySchema = z
  .object({
    agent_id: z.string().uuid().optional(),
    workspace_id: z.string().uuid().optional(),
    eval_set_id: z.string().uuid().optional(),
    test_cases: z.array(z.record(z.string(), z.unknown())).max(200).optional(),
  })
  .passthrough();

interface EvalItem {
  input: string;
  expected_output: string;
  criteria?: string[];
}

const LOVABLE_AI_URL = AI_CHAT_COMPLETIONS_URL;
// Tempo-limite por chamada à IA (cada item roda agente + juiz). Estourou → o item é gravado
// como erro com mensagem clara e o run segue para o próximo item.
const AGENT_TIMEOUT_MS = 60_000;
const JUDGE_TIMEOUT_MS = 30_000;

function timeoutMessage(e: unknown, what: string, ms: number): unknown {
  if (e instanceof DOMException && e.name === 'TimeoutError') {
    console.error(`agent-eval-runner: ${what} não respondeu em ${ms / 1000}s`);
    return new Error(`${what} não respondeu em ${ms / 1000}s (tempo-limite)`);
  }
  return e;
}

async function callAgent(systemPrompt: string, userInput: string, apiKey: string) {
  const t0 = Date.now();
  const onError = (e: unknown) => {
    throw timeoutMessage(e, 'Agente', AGENT_TIMEOUT_MS);
  };
  const resp = await fetchWithTimeout(LOVABLE_AI_URL, {
    timeoutMs: AGENT_TIMEOUT_MS,
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...AI_CHAT_DEFAULTS,
      messages: [
        ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
        { role: 'user', content: userInput },
      ],
    }),
  }).catch(onError);
  const data = await resp.json().catch(onError);
  if (!resp.ok) throw new Error(data?.error?.message || `Agent call failed (${resp.status})`);
  const text = data?.choices?.[0]?.message?.content ?? '';
  const usage = data?.usage ?? {};
  return {
    text: String(text),
    latency_ms: Date.now() - t0,
    tokens_in: usage.prompt_tokens ?? 0,
    tokens_out: usage.completion_tokens ?? 0,
  };
}

async function judgeResult(expected: string, actual: string, criteria: string[], apiKey: string) {
  const judgePrompt = `Você é um avaliador rigoroso. Compare a resposta REAL com a ESPERADA.

ESPERADA:
${expected}

REAL:
${actual}

${criteria.length > 0 ? `CRITÉRIOS:\n${criteria.map((c, i) => `${i + 1}. ${c}`).join('\n')}` : ''}

Responda APENAS um JSON válido (sem markdown, sem \`\`\`):
{"score": 0.0-1.0, "passed": true|false, "reasoning": "explicação curta em português"}

Use score >= 0.7 para passed=true.`;

  const onError = (e: unknown) => {
    throw timeoutMessage(e, 'Juiz (LLM-as-judge)', JUDGE_TIMEOUT_MS);
  };
  const resp = await fetchWithTimeout(LOVABLE_AI_URL, {
    timeoutMs: JUDGE_TIMEOUT_MS,
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...AI_CHAT_DEFAULTS,
      messages: [{ role: 'user', content: judgePrompt }],
    }),
  }).catch(onError);
  const data = await resp.json().catch(onError);
  if (!resp.ok) throw new Error(data?.error?.message || 'Judge failed');
  let raw = String(data?.choices?.[0]?.message?.content ?? '{}').trim();
  raw = raw
    .replace(/^```json\s*/i, '')
    .replace(/```$/, '')
    .trim();
  try {
    const parsed = JSON.parse(raw);
    return {
      score: Number(parsed.score ?? 0),
      passed: Boolean(parsed.passed),
      reasoning: String(parsed.reasoning ?? ''),
    };
  } catch {
    return { score: 0, passed: false, reasoning: `Judge parse error: ${raw.slice(0, 200)}` };
  }
}

function estimateCost(model: string, tokensIn: number, tokensOut: number): number {
  // Etapa 123: preço conhecido vem da tabela única de `_shared/ai-provider.ts`. `model`
  // é o que rodou de fato (gravado na run), não o que o agente tem salvo.
  const cost = aiCostUsd(model, tokensIn, tokensOut);
  if (cost !== null) return cost;
  const [inP, outP] = FALLBACK_PRICE_PER_1M;
  return (tokensIn / 1_000_000) * inP + (tokensOut / 1_000_000) * outP;
}

Deno.serve(
  handlerComTelemetria('agent-eval-runner', async (req) => {
    const corsHeaders = getCorsHeaders(req);
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

    const identifier = getRateLimitIdentifier(req);
    const rate = await checkRateLimit(identifier, RATE_LIMITS.heavy);
    if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);

    try {
      const apiKey = requireEnv(AI_API_KEY_ENV);
      const supabaseUrl = requireEnv('SUPABASE_URL');
      const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
      const anonKey = requireEnv('SUPABASE_ANON_KEY');
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) throw new Error('Sem autenticação');

      // user-scoped client to validate auth
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (userErr || !userData.user) throw new Error('Auth inválida');
      const userId = userData.user.id;

      const admin = createClient(supabaseUrl, serviceKey);
      const rawBody = await req.json().catch(() => null);
      const parsedBody = EvalRunnerBodySchema.safeParse(rawBody);
      if (!parsedBody.success) {
        return new Response(
          JSON.stringify({
            error: 'Payload inválido',
            details: parsedBody.error.flatten().fieldErrors,
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const body = parsedBody.data;
      const { dataset_id, agent_id } = body as { dataset_id: string; agent_id: string };
      if (!dataset_id || !agent_id) throw new Error('dataset_id e agent_id obrigatórios');

      // Idempotência opcional (Idempotency-Key header)
      const idemKeyHeader = req.headers.get('Idempotency-Key');
      const idemKey = idemKeyHeader ? `agent-eval-runner:${userId}:${idemKeyHeader}` : '';
      if (idemKey) {
        const dup = await checkIdempotency(idemKey, admin);
        if (dup.isDuplicate && dup.response) return dup.response;
      }

      const { data: dataset, error: dsErr } = await admin
        .from('agent_eval_datasets')
        .select('*')
        .eq('id', dataset_id)
        .single();
      if (dsErr || !dataset) throw new Error('Dataset não encontrado');

      const { data: agent, error: agErr } = await admin
        .from('agents')
        .select('id, model, config, workspace_id, user_id')
        .eq('id', agent_id)
        .single();
      // Mensagem unica para "nao existe" e "nao e seu": distinguir as duas confirmava
      // ao chamador que um id existe no workspace de outro cliente.
      if (agErr || !agent) throw new Error('Agente não encontrado');

      // Etapa 075 do docs/qa/04-PLANO.md (TEN-03, parte 2 de 3). Dataset e agente eram
      // lidos por id com a chave de servico, sem condicao de inquilino e de forma
      // INDEPENDENTE. Duas consequencias: (1) usuario de qualquer inquilino disparava uma
      // run paga no workspace de outro cliente, porque a run nasce em
      // `dataset.workspace_id`; (2) dava para CRUZAR um dataset de um cliente com o
      // agente de outro, e o `system_prompt` do agente alheio ia para a chamada de LLM.
      //
      // Entao sao duas checagens, nao uma: o usuario tem de pertencer ao workspace do
      // dataset, e o agente tem de ser do MESMO workspace do dataset.
      const { data: membership } = await userClient
        .from('workspace_members')
        .select('workspace_id')
        .eq('user_id', userId)
        .eq('workspace_id', dataset.workspace_id)
        .maybeSingle();
      if (!membership) throw new Error('Dataset não encontrado');

      // `agents.workspace_id` e NULLABLE (schema_baseline) e existem linhas com nulo
      // em producao — e o que as etapas 083/084 tratam. Recusar por `!==` quebraria a
      // avaliacao desses agentes legitimos, entao o nulo cai na regra de autoria, que
      // e a mesma que a RLS de `agents` usa (`user_id = auth.uid()`).
      const mesmoWorkspace = agent.workspace_id === dataset.workspace_id;
      const semWorkspaceMasDoChamador = agent.workspace_id === null && agent.user_id === userId;
      if (!mesmoWorkspace && !semWorkspaceMasDoChamador) {
        throw new Error('Agente não encontrado');
      }

      const items = (dataset.items as EvalItem[]) ?? [];
      const model = aiModel(agent.model);
      const systemPrompt =
        ((agent.config as Record<string, unknown>)?.system_prompt as string) ?? '';

      const { data: run, error: runErr } = await admin
        .from('agent_eval_runs')
        .insert({
          workspace_id: dataset.workspace_id,
          dataset_id,
          agent_id,
          status: 'running',
          total_items: items.length,
          model,
          started_at: new Date().toISOString(),
          created_by: userId,
        })
        .select()
        .single();
      if (runErr || !run) throw new Error('Falha ao criar run');

      // Run async — process and return run_id immediately
      (async () => {
        let passed = 0;
        let failed = 0;
        let totalScore = 0;
        let totalLatency = 0;
        let totalCost = 0;

        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          try {
            const agentResp = await callAgent(systemPrompt, item.input, apiKey);
            const cost = estimateCost(model, agentResp.tokens_in, agentResp.tokens_out);
            const judge = await judgeResult(
              item.expected_output,
              agentResp.text,
              item.criteria ?? [],
              apiKey,
            );

            totalScore += judge.score;
            totalLatency += agentResp.latency_ms;
            totalCost += cost;
            if (judge.passed) passed++;
            else failed++;

            await admin.from('agent_eval_results').insert({
              run_id: run.id,
              workspace_id: dataset.workspace_id,
              user_id: userId,
              item_index: i,
              input: item.input,
              expected: item.expected_output,
              actual: agentResp.text,
              passed: judge.passed,
              score: judge.score,
              latency_ms: agentResp.latency_ms,
              cost_usd: cost,
              judge_reasoning: judge.reasoning,
            });
          } catch (e) {
            failed++;
            await admin.from('agent_eval_results').insert({
              run_id: run.id,
              workspace_id: dataset.workspace_id,
              user_id: userId,
              item_index: i,
              input: item.input,
              expected: item.expected_output,
              actual: null,
              passed: false,
              score: 0,
              error: e instanceof Error ? e.message : String(e),
            });
          }
        }

        await admin
          .from('agent_eval_runs')
          .update({
            status: 'completed',
            passed,
            failed,
            avg_score: items.length > 0 ? totalScore / items.length : 0,
            avg_latency_ms: items.length > 0 ? Math.round(totalLatency / items.length) : 0,
            total_cost_usd: totalCost,
            completed_at: new Date().toISOString(),
          })
          .eq('id', run.id);
      })().catch(async (e) => {
        await admin
          .from('agent_eval_runs')
          .update({
            status: 'failed',
            error_message: e instanceof Error ? e.message : String(e),
            completed_at: new Date().toISOString(),
          })
          .eq('id', run.id);
      });

      const responseBody = { run_id: run.id };
      if (idemKey) await saveIdempotency(idemKey, 200, responseBody, admin);
      return new Response(JSON.stringify(responseBody), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      });
    } catch (e) {
      return new Response(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400,
      });
    }
  }),
);
