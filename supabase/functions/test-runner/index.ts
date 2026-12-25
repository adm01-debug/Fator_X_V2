import 'https://deno.land/x/xhr@0.1.0/mod.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  authenticateRequest,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  parseBody,
  z,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

// ═══ Input Schema ═══
// Etapa 178 do `docs/qa/04-PLANO.md` (D-04). O diálogo manda `agent_id` + `dataset_id` +
// `evaluation_run_id` e não manda `test_cases` — com `test_cases` obrigatório, `parseBody`
// devolvia 400 e o caminho "avaliar com dataset, sem judge" NUNCA executava um teste.
// O `refine` mantém a exigência: relaxar sem ele abriria a porta para uma chamada que não
// roda nada e devolve 200 — pior que o 400 de antes.
const TestRunInput = z
  .object({
    agent_id: z.string().uuid(),
    test_cases: z
      .array(
        z.object({
          input: z.string().min(1),
          expected_output: z.string().optional(),
          tags: z.array(z.string()).optional(),
        }),
      )
      .max(50)
      .optional(),
    dataset_id: z.string().uuid().optional(),
    evaluation_run_id: z.string().uuid().optional(),
    model: z.string().default('claude-haiku-4-5-20251001'),
    system_prompt: z.string().optional(),
  })
  .refine((d) => (d.test_cases?.length ?? 0) > 0 || !!d.dataset_id, {
    message: 'Informe test_cases ou dataset_id',
    path: ['test_cases'],
  });

serve(
  handlerComTelemetria('test-runner', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    try {
      const auth = await authenticateRequest(req, { requireWorkspace: true });
      if (auth.error) return auth.error;
      const { user, supabase } = auth;

      const identifier = getRateLimitIdentifier(req, user.id);
      const rateCheck = checkRateLimit(identifier, RATE_LIMITS.heavy);
      if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

      const parsed = await parseBody(req, TestRunInput);
      if (parsed.error) return parsed.error;
      const { agent_id, model, system_prompt, evaluation_run_id } = parsed.data;

      // Etapa 178: quando vem `dataset_id`, os casos saem de `test_cases` pelo MESMO
      // caminho que o `eval-judge` usa (`:83-89`) — mesma tabela, mesmas colunas, mesma
      // ordem. Ler com o `supabase` do chamador (de `authenticateRequest`), e não com um
      // client de `service_role`: a RLS do dataset passa a valer, e o dataset de outro
      // workspace simplesmente não aparece.
      let cases = parsed.data.test_cases;
      if ((!cases || cases.length === 0) && parsed.data.dataset_id) {
        const { data: tc, error: tcErr } = await supabase
          .from('test_cases')
          .select('*')
          .eq('dataset_id', parsed.data.dataset_id)
          .order('created_at');
        if (tcErr) return errorResponse(req, 'Falha ao carregar o dataset', 500);
        cases = (tc as unknown as typeof cases) ?? undefined;
      }
      if (!cases || cases.length === 0) return errorResponse(req, 'No test cases', 400);
      // O teto de 50 continua valendo no caminho novo: um dataset grande chamando o
      // `llm-gateway` em laço é conta aberta.
      const casosParaRodar = cases.slice(0, 50);

      // Load agent config
      const { data: agent, error: agentErr } = await supabase
        .from('agents')
        .select('config')
        .eq('id', agent_id)
        .single();

      if (agentErr || !agent) return errorResponse(req, 'Agent not found', 404);

      const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
      const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY')!;
      const authHeader = req.headers.get('Authorization')!;

      const sysPrompt =
        system_prompt ||
        ((agent.config as Record<string, unknown>)?.system_prompt as string) ||
        'You are a helpful assistant.';

      // Run test cases
      const results = [];
      for (const tc of casosParaRodar) {
        const start = Date.now();
        try {
          const resp = await fetch(`${supabaseUrl}/functions/v1/llm-gateway`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: authHeader,
              apikey: supabaseKey,
            },
            body: JSON.stringify({
              model,
              messages: [
                { role: 'system', content: sysPrompt },
                { role: 'user', content: tc.input },
              ],
              temperature: 0.3,
              max_tokens: 1000,
            }),
          });
          // 402/403/500 do gateway é caso com erro, não resposta vazia aprovada.
          if (!resp.ok) throw new Error(`llm-gateway respondeu ${resp.status}`);
          const data = await resp.json();
          const latencyMs = Date.now() - start;
          results.push({
            input: tc.input,
            expected: tc.expected_output || null,
            actual: (data as Record<string, unknown>).content || '',
            latency_ms: latencyMs,
            tokens: (data as Record<string, unknown>).usage || null,
            status: 'success',
            tags: tc.tags || [],
          });
        } catch (e: unknown) {
          results.push({
            input: tc.input,
            expected: tc.expected_output || null,
            actual: null,
            latency_ms: Date.now() - start,
            tokens: null,
            status: 'error',
            error: e instanceof Error ? e.message : 'Unknown error',
            tags: tc.tags || [],
          });
        }
      }

      const passed = results.filter((r) => r.status === 'success').length;
      const avgLatency = results.reduce((s, r) => s + r.latency_ms, 0) / results.length;
      const passRate = results.length > 0 ? passed / results.length : 0;

      // Etapa 179 do `docs/qa/04-PLANO.md` (D-04). Sem esta gravação o resultado existia
      // só no corpo da resposta: virava um toast na tela e sumia ao recarregar, deixando a
      // linha de `evaluation_runs` sem `pass_rate` e sem `completed_at`.
      //
      // Condicional de propósito, copiando o `eval-judge` (`:301-313`): o `test-runner`
      // também roda casos soltos, sem run associado, e aí não há linha para atualizar.
      //
      // `pass_rate` é FRAÇÃO de 0 a 1 (é assim que o `eval-judge` grava `avgScore / 5`), não
      // percentual — gravar 87 onde o resto do sistema espera 0,87 seria o erro de unidade
      // do achado COST-03. `judge_model`/`judge_scores` ficam de fora: não houve judge, e
      // preenchê-los faria um relatório somar nota de judge com taxa de acerto.
      // Falha parcial não vira `failed`: `failed` é para "a execução não aconteceu".
      if (evaluation_run_id) {
        // deno-lint-ignore no-explicit-any
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
        const { error: saveError } = await (supabase as any)
          .from('evaluation_runs')
          .update({
            status: 'completed',
            completed_at: new Date().toISOString(),
            pass_rate: passRate,
            test_cases: results.length,
            // `results.cases` é o que a tela de avaliações lê; `dataset_id` não pode se perder.
            results: {
              dataset_id: parsed.data.dataset_id,
              cases: results.slice(0, 50).map((r) => ({
                ...r,
                expected: r.expected ?? '',
                actual: r.actual ?? r.error ?? '',
                passed: r.status === 'success',
              })),
            },
          })
          .eq('id', evaluation_run_id);
        if (saveError) {
          console.error('test-runner: falha ao gravar o resultado', saveError.message);
          return errorResponse(req, 'Falha ao gravar o resultado da avaliação', 500);
        }
      }

      return jsonResponse(req, {
        agent_id,
        model,
        total: results.length,
        passed,
        failed: results.length - passed,
        pass_rate: Math.round(passRate * 100),
        avg_latency_ms: Math.round(avgLatency),
        results,
      });
    } catch (error: unknown) {
      console.error('test-runner error:', error);
      return errorResponse(req, 'Internal server error', 500);
    }
  }),
);
