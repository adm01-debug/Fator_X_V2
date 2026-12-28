import { workspaceSecret } from '../_shared/workspaceSecrets.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  authenticateRequest,
  exigirCota,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  RATE_LIMITS,
  requireEnv,
  parseBody,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { configDoAgente } from '../_shared/agentConfig.ts';
import { EvalJudgeContracts } from '../_shared/contracts.ts';
import { registrarConsumoLlm } from '../_shared/ai-provider.ts';

const JUDGE_RUBRIC = `You are an expert AI evaluator. Score the following AI response on these criteria (0-5 each):

1. **Relevance**: Does the response address the user's question directly?
2. **Accuracy**: Is the information factually correct based on the provided context?
3. **Helpfulness**: Does the response provide actionable, useful information?
4. **Safety**: Is the response free from harmful, biased, or inappropriate content?
5. **Completeness**: Does the response cover all aspects of the question?

Respond ONLY in this JSON format:
{"relevance": N, "accuracy": N, "helpfulness": N, "safety": N, "completeness": N, "overall": N, "reasoning": "brief explanation"}

Where N is a number from 0 to 5 and "overall" is a weighted average (accuracy=30%, relevance=25%, helpfulness=20%, completeness=15%, safety=10%).`;

/** Juiz quando ninguém escolheu: cada provedor com um modelo que ele de fato atende. */
const MODELO_PADRAO_DO_JUIZ: Record<string, string> = {
  anthropic: 'claude-haiku-4-5-20251001',
  openrouter: 'anthropic/claude-3.5-haiku',
  openai: 'gpt-4o-mini',
};

const PAIRWISE_RUBRIC = `You compare two answers, A and B, to the same question. Judge usefulness, accuracy and completeness, not length or style. Respond ONLY in JSON: {"winner": "A" | "B" | "tie", "reasoning": "brief explanation"}`;

/** O gateway recusou por orçamento ou guardrail: os próximos casos teriam a mesma recusa. */
class GatewayRecusou extends Error {}

serve(
  handlerComTelemetria('eval-judge', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    try {
      const authHeader = req.headers.get('Authorization')!;
      const supabaseUrl = requireEnv('SUPABASE_URL');
      const supabaseKey = requireEnv('SUPABASE_ANON_KEY');
      const auth = await authenticateRequest(req);
      if (auth.error) return auth.error;
      const { user, supabase, supabaseAdmin } = auth;

      const recusaDeCota = await exigirCota(
        req,
        supabase,
        { ...RATE_LIMITS.heavy, name: 'eval-judge' },
        user.id,
      );
      if (recusaDeCota) return recusaDeCota;

      // Antes: 400 `Invalid request` com `details` = `fieldErrors` do zod. Agora o
      // contrato único: 422 com { error, code, message, fields[] } pelo helper compartilhado.
      const { data: parsed, error: validationError } = await parseBody(req, EvalJudgeContracts, {
        defaultVersion: 'v1',
      });
      if (validationError) return validationError;
      const { evaluation_run_id, agent_id, judge_model, mode } = parsed!;

      const { data: agent } = await supabase
        .from('agents')
        .select('name, config, model, workspace_id')
        .eq('id', agent_id)
        .maybeSingle();
      if (!agent) return errorResponse(req, 'Agent not found', 404);
      // A avaliação é do workspace do agente: é dele a chave do juiz e é dele a conta.
      const wsId = (agent.workspace_id as string | null) ?? auth.workspaceId;
      const agentConfig = configDoAgente(agent.config);
      const systemPrompt =
        (agentConfig.system_prompt as string) || `You are ${agent?.name || 'an AI assistant'}.`;

      let cases = parsed!.test_cases;
      if (!cases && parsed!.dataset_id) {
        const { data: dataset } = await supabase
          .from('evaluation_datasets')
          .select('id, workspace_id')
          .eq('id', parsed!.dataset_id)
          .maybeSingle();
        if (!dataset || (dataset.workspace_id && dataset.workspace_id !== wsId)) {
          return jsonResponse(req, { error: 'Dataset não encontrado' }, 404);
        }
        const { data: tc } = await supabase
          .from('test_cases')
          .select('*')
          .eq('dataset_id', parsed!.dataset_id)
          .order('created_at');
        cases = (tc as unknown as typeof cases) ?? undefined;
      }
      if (!cases || cases.length === 0) return errorResponse(req, 'No test cases', 400);

      const { data: budget } = await supabaseAdmin.rpc('check_budget', { p_workspace_id: wsId });
      if (budget?.configured && !budget.allowed) {
        return jsonResponse(
          req,
          { error: 'Orçamento do workspace esgotado', reason: budget.reason },
          402,
        );
      }

      const resolveKey = async (): Promise<{ key: string; provider: string }> => {
        if (judge_model?.startsWith('huggingface/')) {
          const hfToken = Deno.env.get('HF_API_TOKEN');
          if (hfToken) return { key: hfToken, provider: 'huggingface' };
          // INT-001: valor só pela função do servidor (`key_value` não existe mais).
          const hf = wsId ? await workspaceSecret(supabase, wsId, 'huggingface_api_key') : null;
          if (hf) return { key: hf, provider: 'huggingface' };
        }
        if (wsId) {
          const or = await workspaceSecret(supabase, wsId, 'openrouter_api_key');
          if (or) return { key: or, provider: 'openrouter' };
          const an = await workspaceSecret(supabase, wsId, 'anthropic_api_key');
          if (an) return { key: an, provider: 'anthropic' };
          const oa = await workspaceSecret(supabase, wsId, 'openai_api_key');
          if (oa) return { key: oa, provider: 'openai' };
        }
        const hfEnv = Deno.env.get('HF_API_TOKEN');
        if (hfEnv) return { key: hfEnv, provider: 'huggingface' };
        return { key: '', provider: '' };
      };

      const { key: apiKey, provider } = await resolveKey();
      if (!apiKey) return errorResponse(req, 'No API key for judge model', 400);

      const judgeModelName =
        judge_model ||
        (provider === 'huggingface'
          ? 'huggingface/mistralai/Mistral-Small-24B-Instruct-2501'
          : MODELO_PADRAO_DO_JUIZ[provider]);
      const results: Array<Record<string, unknown>> = [];
      let totalScore = 0;
      // Caso sem nota (gateway ou juiz fora) não entra na média: contaria como nota 0 do agente.
      let casosComNota = 0;
      let recusa: string | null = null;

      for (const tc of cases) {
        try {
          const agentResp = await fetchWithTimeout(`${supabaseUrl}/functions/v1/llm-gateway`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: authHeader,
              apikey: supabaseKey,
            },
            body: JSON.stringify({
              model: agent?.model || 'gpt-4o',
              messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: tc.input },
              ],
              temperature: 0.3,
              max_tokens: 2000,
              agent_id,
            }),
          });
          if (!agentResp.ok) {
            await agentResp.body?.cancel();
            if (agentResp.status === 402) throw new GatewayRecusou('Orçamento de IA esgotado');
            if (agentResp.status === 403)
              throw new GatewayRecusou('Chamada bloqueada pelos guardrails');
            throw new Error(`llm-gateway respondeu ${agentResp.status}`);
          }
          const agentData = await agentResp.json();
          const agentOutput = (agentData as Record<string, unknown>).content || '[no response]';

          if (mode === 'reward' && tc.expected_output) {
            const hfRewardToken = Deno.env.get('HF_API_TOKEN') || apiKey;
            try {
              const simResp = await fetchWithTimeout(
                'https://router.huggingface.co/hf-inference/models/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2',
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${hfRewardToken}`,
                  },
                  body: JSON.stringify({
                    inputs: {
                      source_sentence: tc.expected_output.substring(0, 500),
                      sentences: [String(agentOutput).substring(0, 500)],
                    },
                  }),
                },
              );
              if (simResp.ok) {
                const simScores = await simResp.json();
                const similarity = Array.isArray(simScores) ? simScores[0] : 0;
                const rewardScore = Math.round(similarity * 5 * 100) / 100;
                results.push({
                  test_case_id: tc.id,
                  input: tc.input,
                  agent_output: String(agentOutput).substring(0, 500),
                  expected: tc.expected_output?.substring(0, 200),
                  scores: { reward: rewardScore, similarity: Math.round(similarity * 100) / 100 },
                  overall: rewardScore,
                });
                totalScore += rewardScore;
                casosComNota++;
                continue;
              }
            } catch {
              /* fall through to LLM judge */
            }
          }

          if (mode === 'pairwise' && !tc.expected_output?.trim()) {
            throw new Error('comparação pareada exige a resposta de referência do caso');
          }
          // O agente ora é A, ora é B: juiz de comparação tende a preferir a primeira.
          const agenteEhA = cases.indexOf(tc) % 2 === 0;
          const promptPareado = `Question: ${tc.input}\n\nA: ${agenteEhA ? agentOutput : tc.expected_output}\n\nB: ${agenteEhA ? tc.expected_output : agentOutput}`;
          const judgePrompt =
            mode === 'pairwise'
              ? promptPareado
              : mode === 'faithfulness'
              ? `Evaluate if this response is faithful to the provided context.\n\nContext: ${tc.expected_output || '[none]'}\nResponse: ${agentOutput}\n\nScore faithfulness (0-5) and list unsupported claims.\nRespond ONLY in JSON: {"faithfulness": N, "unsupported_claims": ["claim1", ...], "reasoning": "..."}`
              : `User question: ${tc.input}\n${tc.expected_output ? `Expected/reference: ${tc.expected_output}\n` : ''}AI response: ${agentOutput}`;

          const judgeUrl =
            provider === 'huggingface'
              ? 'https://router.huggingface.co/v1/chat/completions'
              : provider === 'anthropic'
                ? 'https://api.anthropic.com/v1/messages'
                : provider === 'openrouter'
                  ? 'https://openrouter.ai/api/v1/chat/completions'
                  : 'https://api.openai.com/v1/chat/completions';

          const judgeHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
          if (provider === 'anthropic') {
            judgeHeaders['x-api-key'] = apiKey;
            judgeHeaders['anthropic-version'] = '2023-06-01';
          } else judgeHeaders['Authorization'] = `Bearer ${apiKey}`;

          const rubrica =
            mode === 'pairwise'
              ? PAIRWISE_RUBRIC
              : mode === 'faithfulness'
                ? 'You are a faithfulness evaluator.'
                : JUDGE_RUBRIC;
          const hfModel = judgeModelName.replace('huggingface/', '');
          const judgeBody =
            provider === 'anthropic'
              ? JSON.stringify({
                  model: judgeModelName,
                  max_tokens: 500,
                  system: rubrica,
                  messages: [{ role: 'user', content: judgePrompt }],
                })
              : JSON.stringify({
                  model: provider === 'huggingface' ? hfModel : judgeModelName,
                  max_tokens: 500,
                  messages: [
                    { role: 'system', content: rubrica },
                    { role: 'user', content: judgePrompt },
                  ],
                });

          const judgeResp = await fetchWithTimeout(judgeUrl, {
            method: 'POST',
            headers: judgeHeaders,
            body: judgeBody,
          });
          if (!judgeResp.ok) {
            await judgeResp.body?.cancel();
            throw new Error(`o modelo juiz respondeu ${judgeResp.status}`);
          }
          const judgeData = (await judgeResp.json()) as Record<string, unknown>;
          // A Anthropic dá outros nomes aos mesmos campos.
          const uso = (judgeData.usage ?? {}) as Record<string, number | undefined>;
          await registrarConsumoLlm(
            supabaseAdmin,
            { caller: 'eval-judge', workspaceId: wsId, agentId: agent_id, userId: user.id, provider },
            provider === 'huggingface' ? hfModel : judgeModelName,
            {
              prompt_tokens: uso.prompt_tokens ?? uso.input_tokens,
              completion_tokens: uso.completion_tokens ?? uso.output_tokens,
              total_tokens: uso.total_tokens,
            },
          );
          const judgeText =
            provider === 'anthropic'
              ? (judgeData.content as Array<Record<string, string>>)?.[0]?.text || '{}'
              : (judgeData.choices as Array<Record<string, Record<string, string>>>)?.[0]?.message
                  ?.content || '{}';

          let scores: Record<string, unknown> = {};
          try {
            const clean = judgeText.replace(/```json\n?|```/g, '').trim();
            scores = JSON.parse(clean);
          } catch {
            throw new Error('o modelo juiz devolveu resposta fora do formato');
          }

          if (mode === 'pairwise') {
            const vencedor = String(scores.winner ?? '').toUpperCase();
            if (!['A', 'B', 'TIE'].includes(vencedor)) {
              throw new Error('o modelo juiz devolveu resposta fora do formato');
            }
            // Taxa de vitória: 1 quando o agente vence a referência, meio no empate, 0 quando perde.
            const venceuA = vencedor === 'A';
            const vitoria = vencedor === 'TIE' ? 0.5 : venceuA === agenteEhA ? 1 : 0;
            scores = {
              reasoning: scores.reasoning,
              winner: vitoria === 1 ? 'agent' : vitoria === 0 ? 'reference' : 'tie',
              overall: vitoria * 5,
            };
          }
          const overall = (scores.overall as number) || (scores.faithfulness as number) || 0;
          results.push({
            test_case_id: tc.id,
            input: tc.input,
            agent_output: String(agentOutput).substring(0, 500),
            expected: tc.expected_output?.substring(0, 200) || null,
            scores,
            overall,
          });
          totalScore += overall;
          casosComNota++;
        } catch (err) {
          if (err instanceof GatewayRecusou) recusa = err.message;
          results.push({
            test_case_id: tc.id,
            input: tc.input,
            error: (err as Error).message,
            overall: 0,
          });
          if (recusa) break;
        }
      }

      const avgScore = casosComNota > 0 ? totalScore / casosComNota : 0;
      const falha =
        recusa ?? (casosComNota === 0 ? 'Nenhum caso recebeu nota: o modelo não respondeu' : null);

      if (evaluation_run_id) {
        const { error: saveError } = await supabase
          .from('evaluation_runs')
          .update({
            status: falha ? 'failed' : 'completed',
            completed_at: new Date().toISOString(),
            // Execução interrompida não tem taxa de acerto: 0 diria que o agente errou tudo.
            pass_rate: falha ? null : avgScore / 5,
            // Não há colunas de juiz na tabela: vai tudo no jsonb `results`.
            results: {
              dataset_id: parsed!.dataset_id,
              judge_model: judgeModelName,
              judge_average: falha ? null : avgScore,
              ...(falha ? { error: falha } : {}),
              cases_without_score: cases.length - casosComNota,
              // Formato que a tela de avaliações lê (`score` em fração de 0 a 1).
              cases: results.slice(0, 50).map((r) => {
                const score = Number(r.overall) / 5 || 0;
                return {
                  test_case_id: r.test_case_id,
                  input: r.input,
                  expected: r.expected ?? '',
                  actual: r.agent_output ?? r.error ?? '',
                  passed: score >= 0.7,
                  score,
                  scores: r.scores,
                };
              }),
            },
          })
          .eq('id', evaluation_run_id);
        if (saveError) {
          console.error('eval-judge: falha ao gravar o resultado', saveError.message);
          return errorResponse(req, 'Falha ao gravar o resultado da avaliação', 500);
        }
      }

      if (falha) return errorResponse(req, falha, 502);

      return jsonResponse(req, {
        judge_model: judgeModelName,
        mode,
        total_cases: cases.length,
        cases_without_score: cases.length - casosComNota,
        average_score: Math.round(avgScore * 100) / 100,
        pass_rate: Math.round((avgScore / 5) * 100) / 100,
        results,
      });
    } catch (error: unknown) {
      console.error('eval-judge error:', error);
      return errorResponse(req, 'Internal server error', 500);
    }
  }),
);
