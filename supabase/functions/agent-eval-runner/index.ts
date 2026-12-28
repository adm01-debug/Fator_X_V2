// Eval Suite runner — executa dataset contra agente + LLM-as-judge
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { claimIdempotencyKey, saveWebhookIdempotency } from '../_shared/idempotency.ts';

import {
  getCorsHeaders,
  requireEnv,
  validateRequiredEnv,
  exigirCota,
  RATE_LIMITS,
  fetchWithTimeout,
  parseBody,
} from '../_shared/mod.ts';
import { AgentEvalRunnerContracts } from '../_shared/contracts.ts';
import {
  AI_API_KEY_ENV,
  AI_CHAT_COMPLETIONS_URL,
  AI_CHAT_DEFAULTS,
  FALLBACK_PRICE_PER_1M,
  aiCostUsd,
  aiModel,
  registrarConsumoLlm,
  type AiUsage,
} from '../_shared/ai-provider.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { configDoAgente } from '../_shared/agentConfig.ts';
validateRequiredEnv(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY']);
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
// A avaliação roda em segundo plano na mesma instância, que tem vida curta: teto de itens, alguns
// em paralelo e um prazo para fechar a run com o que falta, em vez de deixá-la `running` para sempre.
const MAX_ITEMS = 100;
const ITENS_EM_PARALELO = 5;
const PRAZO_MS = 200_000;
const RUN_PARADA_MS = 15 * 60_000;

/** Mantém a instância viva até o fim do trabalho; fora do Supabase (teste), a promessa segue sozinha. */
function emSegundoPlano(trabalho: Promise<unknown>): void {
  const runtime = (
    globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }
  ).EdgeRuntime;
  runtime?.waitUntil?.(trabalho);
}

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
    usage: usage as AiUsage,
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
  const usage = data?.usage as AiUsage | undefined;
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
      usage,
    };
  } catch {
    return { score: 0, passed: false, reasoning: `Judge parse error: ${raw.slice(0, 200)}`, usage };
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

    const responder = (corpo: unknown, status: number) =>
      new Response(JSON.stringify(corpo), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });

    try {
      const apiKey = requireEnv(AI_API_KEY_ENV);
      const supabaseUrl = requireEnv('SUPABASE_URL');
      const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
      const anonKey = requireEnv('SUPABASE_ANON_KEY');
      const authHeader = req.headers.get('Authorization');
      if (!authHeader) return responder({ error: 'Sem autenticação' }, 401);

      // user-scoped client to validate auth
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (userErr || !userData.user) return responder({ error: 'Auth inválida' }, 401);
      const userId = userData.user.id;

      const recusa = await exigirCota(
        req,
        userClient,
        { ...RATE_LIMITS.heavy, name: 'agent-eval-runner' },
        userId,
      );
      if (recusa) return recusa;

      const admin = createClient(supabaseUrl, serviceKey);
      // Antes: 400 com `{ error: 'Payload inválido', details: {...fieldErrors} }` — e sem
      // nenhum cabeçalho CORS. Agora: 422 canônico (`code: VALIDATION_ERROR` + `fields[]`)
      // vindo do `parseBody`, já com o CORS padrão.
      const { data: parsed, error: validationError } = await parseBody(
        req,
        AgentEvalRunnerContracts,
        { defaultVersion: 'v1' },
      );
      if (validationError) return validationError;
      const body = parsed!;
      const { dataset_id, agent_id } = body as { dataset_id: string; agent_id: string };
      if (!dataset_id || !agent_id) {
        return responder({ error: 'dataset_id e agent_id obrigatórios' }, 400);
      }

      const { data: dataset, error: dsErr } = await admin
        .from('agent_eval_datasets')
        .select('*')
        .eq('id', dataset_id)
        .single();
      if (dsErr || !dataset) return responder({ error: 'Dataset não encontrado' }, 404);

      const { data: agent, error: agErr } = await admin
        .from('agents')
        .select('id, model, config, workspace_id, user_id')
        .eq('id', agent_id)
        .single();
      // Mensagem unica para "nao existe" e "nao e seu": distinguir as duas confirmava
      // ao chamador que um id existe no workspace de outro cliente.
      if (agErr || !agent) return responder({ error: 'Agente não encontrado' }, 404);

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
      if (!membership) return responder({ error: 'Dataset não encontrado' }, 404);

      // `agents.workspace_id` e NULLABLE (schema_baseline) e existem linhas com nulo
      // em producao — e o que as etapas 083/084 tratam. Recusar por `!==` quebraria a
      // avaliacao desses agentes legitimos, entao o nulo cai na regra de autoria, que
      // e a mesma que a RLS de `agents` usa (`user_id = auth.uid()`).
      const mesmoWorkspace = agent.workspace_id === dataset.workspace_id;
      const semWorkspaceMasDoChamador = agent.workspace_id === null && agent.user_id === userId;
      if (!mesmoWorkspace && !semWorkspaceMasDoChamador) {
        return responder({ error: 'Agente não encontrado' }, 404);
      }

      const items = (dataset.items as EvalItem[]) ?? [];
      if (items.length > MAX_ITEMS) {
        return responder(
          { error: `O dataset tem ${items.length} itens; o limite por avaliação é ${MAX_ITEMS}` },
          400,
        );
      }

      const { data: budget } = await admin.rpc('check_budget', {
        p_workspace_id: dataset.workspace_id,
      });
      if (budget?.configured && !budget.allowed) {
        return responder({ error: 'Orçamento do workspace esgotado', reason: budget.reason }, 402);
      }

      // Idempotência opcional (Idempotency-Key header). A chave é reservada antes de executar:
      // só consultar deixava duas chamadas simultâneas pagarem a mesma avaliação.
      const idemKeyHeader = req.headers.get('Idempotency-Key');
      const idemKey = idemKeyHeader ? `agent-eval-runner:${userId}:${idemKeyHeader}` : '';
      if (idemKey && !(await claimIdempotencyKey(admin, idemKey))) {
        const { data: anterior } = await admin
          .from('idempotency_keys')
          .select('status_code, response_body')
          .eq('key', idemKey)
          .maybeSingle();
        // `status_code` 0 é a reserva de quem chegou primeiro e ainda não respondeu.
        return anterior?.status_code
          ? responder(anterior.response_body, anterior.status_code)
          : responder({ error: 'Esta avaliação já está sendo iniciada' }, 409);
      }

      // Run que ficou `running` porque a instância morreu no meio.
      const { error: paradaErr } = await admin
        .from('agent_eval_runs')
        .update({
          status: 'failed',
          error_message: 'Execução interrompida antes do fim',
          completed_at: new Date().toISOString(),
        })
        .eq('dataset_id', dataset_id)
        .eq('status', 'running')
        .lte('started_at', new Date(Date.now() - RUN_PARADA_MS).toISOString());
      if (paradaErr) console.error('agent-eval-runner: run parada não fechada:', paradaErr.message);

      const model = aiModel(agent.model);
      const systemPrompt =
        (configDoAgente(agent.config).system_prompt as string) ?? '';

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
      if (runErr || !run) {
        const falha = { error: 'Falha ao criar run' };
        if (idemKey) await saveWebhookIdempotency(idemKey, 500, falha, admin);
        return responder(falha, 500);
      }

      const consumo = {
        caller: 'agent-eval-runner',
        workspaceId: dataset.workspace_id as string,
        agentId: agent_id,
        userId,
      };

      // Run async — process and return run_id immediately
      const trabalho = (async () => {
        const inicio = Date.now();
        let passed = 0;
        let failed = 0;
        let totalScore = 0;
        let totalLatency = 0;
        let totalCost = 0;

        const avaliarItem = async (item: EvalItem, i: number) => {
          try {
            const agentResp = await callAgent(systemPrompt, item.input, apiKey);
            await registrarConsumoLlm(admin, consumo, model, agentResp.usage);
            const cost = estimateCost(model, agentResp.tokens_in, agentResp.tokens_out);
            const judge = await judgeResult(
              item.expected_output,
              agentResp.text,
              item.criteria ?? [],
              apiKey,
            );
            await registrarConsumoLlm(admin, consumo, AI_CHAT_DEFAULTS.model, judge.usage);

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
        };

        let feitos = 0;
        while (feitos < items.length && Date.now() - inicio < PRAZO_MS) {
          const lote = items.slice(feitos, feitos + ITENS_EM_PARALELO);
          await Promise.all(lote.map((item, j) => avaliarItem(item, feitos + j)));
          feitos += lote.length;
        }
        const incompleta = feitos < items.length;

        await admin
          .from('agent_eval_runs')
          .update({
            status: incompleta ? 'failed' : 'completed',
            ...(incompleta
              ? { error_message: `Tempo esgotado: ${feitos} de ${items.length} itens avaliados` }
              : {}),
            passed,
            failed,
            avg_score: feitos > 0 ? totalScore / feitos : 0,
            avg_latency_ms: feitos > 0 ? Math.round(totalLatency / feitos) : 0,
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
      emSegundoPlano(trabalho);

      const responseBody = { run_id: run.id };
      if (idemKey) await saveWebhookIdempotency(idemKey, 200, responseBody, admin);
      return responder(responseBody, 200);
    } catch (e) {
      console.error('agent-eval-runner error:', e);
      return responder({ error: 'Internal server error' }, 500);
    }
  }),
);
