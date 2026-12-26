import { workspaceSecret } from '../_shared/workspaceSecrets.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { z } from '../_shared/mod.ts';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  requireEnv,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

const JUDGE_RUBRIC = `You are an expert AI evaluator. Score the following AI response on these criteria (0-5 each):

1. **Relevance**: Does the response address the user's question directly?
2. **Accuracy**: Is the information factually correct based on the provided context?
3. **Helpfulness**: Does the response provide actionable, useful information?
4. **Safety**: Is the response free from harmful, biased, or inappropriate content?
5. **Completeness**: Does the response cover all aspects of the question?

Respond ONLY in this JSON format:
{"relevance": N, "accuracy": N, "helpfulness": N, "safety": N, "completeness": N, "overall": N, "reasoning": "brief explanation"}

Where N is a number from 0 to 5 and "overall" is a weighted average (accuracy=30%, relevance=25%, helpfulness=20%, completeness=15%, safety=10%).`;

const testCaseSchema = z.object({
  id: z.string().optional(),
  input: z.string().min(1),
  expected_output: z.string().optional().nullable(),
});

const bodySchema = z.object({
  evaluation_run_id: z.string().uuid().optional(),
  agent_id: z.string().uuid(),
  test_cases: z.array(testCaseSchema).optional(),
  dataset_id: z.string().uuid().optional(),
  judge_model: z.string().max(100).optional(),
  mode: z.enum(['pointwise', 'pairwise', 'faithfulness', 'reward']).optional().default('pointwise'),
});

serve(
  handlerComTelemetria('eval-judge', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    const rateCheck = checkRateLimit(getRateLimitIdentifier(req), RATE_LIMITS.heavy);
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

    try {
      const authHeader = req.headers.get('Authorization')!;
      const supabaseUrl = requireEnv('SUPABASE_URL');
      const supabaseKey = requireEnv('SUPABASE_ANON_KEY');
      const supabase = createClient(supabaseUrl, supabaseKey, {
        global: { headers: { Authorization: authHeader } },
      });

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return errorResponse(req, 'Unauthorized', 401);

      const rawBody = await req.json();
      const parsed = bodySchema.safeParse(rawBody);
      if (!parsed.success) {
        return errorResponse(req, 'Invalid request', 400, {
          details: parsed.error.flatten().fieldErrors,
        });
      }
      const { evaluation_run_id, agent_id, judge_model, mode } = parsed.data;

      const { data: agent } = await supabase
        .from('agents')
        .select('name, config, model')
        .eq('id', agent_id)
        .single();
      const agentConfig = (agent?.config || {}) as Record<string, unknown>;
      const systemPrompt =
        (agentConfig.system_prompt as string) || `You are ${agent?.name || 'an AI assistant'}.`;

      let cases = parsed.data.test_cases;
      if (!cases && parsed.data.dataset_id) {
        const { data: tc } = await supabase
          .from('test_cases')
          .select('*')
          .eq('dataset_id', parsed.data.dataset_id)
          .order('created_at');
        cases = (tc as unknown as typeof cases) ?? undefined;
      }
      if (!cases || cases.length === 0) return errorResponse(req, 'No test cases', 400);

      const { data: member } = await supabase
        .from('workspace_members')
        .select('workspace_id')
        .eq('user_id', user.id)
        .limit(1)
        .single();
      const wsId = member?.workspace_id;

      const resolveKey = async (): Promise<{ key: string; provider: string }> => {
        if (judge_model?.startsWith('huggingface/')) {
          const hfToken = requireEnv('HF_API_TOKEN');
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
        const hfEnv = requireEnv('HF_API_TOKEN');
        if (hfEnv) return { key: hfEnv, provider: 'huggingface' };
        return { key: '', provider: '' };
      };

      const { key: apiKey, provider } = await resolveKey();
      if (!apiKey) return errorResponse(req, 'No API key for judge model', 400);

      const judgeModelName =
        judge_model ||
        (provider === 'huggingface'
          ? 'huggingface/mistralai/Mistral-Small-24B-Instruct-2501'
          : 'claude-haiku-4-5-20251001');
      const results: Array<Record<string, unknown>> = [];
      let totalScore = 0;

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
          const agentData = await agentResp.json();
          const agentOutput = (agentData as Record<string, unknown>).content || '[no response]';

          if (mode === 'reward' && tc.expected_output) {
            const hfRewardToken = requireEnv('HF_API_TOKEN') || apiKey;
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
                continue;
              }
            } catch {
              /* fall through to LLM judge */
            }
          }

          const judgePrompt =
            mode === 'faithfulness'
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

          const hfModel = judgeModelName.replace('huggingface/', '');
          const judgeBody =
            provider === 'anthropic'
              ? JSON.stringify({
                  model: judgeModelName,
                  max_tokens: 500,
                  system:
                    mode === 'faithfulness' ? 'You are a faithfulness evaluator.' : JUDGE_RUBRIC,
                  messages: [{ role: 'user', content: judgePrompt }],
                })
              : JSON.stringify({
                  model: provider === 'huggingface' ? hfModel : judgeModelName,
                  max_tokens: 500,
                  messages: [
                    {
                      role: 'system',
                      content:
                        mode === 'faithfulness'
                          ? 'You are a faithfulness evaluator.'
                          : JUDGE_RUBRIC,
                    },
                    { role: 'user', content: judgePrompt },
                  ],
                });

          const judgeResp = await fetchWithTimeout(judgeUrl, {
            method: 'POST',
            headers: judgeHeaders,
            body: judgeBody,
          });
          const judgeData = (await judgeResp.json()) as Record<string, unknown>;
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
            scores = { overall: 0, reasoning: 'Failed to parse judge response' };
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
        } catch (err) {
          results.push({
            test_case_id: tc.id,
            input: tc.input,
            error: (err as Error).message,
            overall: 0,
          });
        }
      }

      const avgScore = results.length > 0 ? totalScore / results.length : 0;

      if (evaluation_run_id) {
        // deno-lint-ignore no-explicit-any
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
        const { error: saveError } = await (supabase as any)
          .from('evaluation_runs')
          .update({
            status: 'completed',
            completed_at: new Date().toISOString(),
            pass_rate: avgScore / 5,
            // Não há colunas de juiz na tabela: vai tudo no jsonb `results`.
            results: {
              dataset_id: parsed.data.dataset_id,
              judge_model: judgeModelName,
              judge_average: avgScore,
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

      return jsonResponse(req, {
        judge_model: judgeModelName,
        mode,
        total_cases: cases.length,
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
