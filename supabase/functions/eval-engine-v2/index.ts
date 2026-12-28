/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — Eval Engine v2 (RAGAS metrics)
 * ═══════════════════════════════════════════════════════════════
 * RAG quality evaluation following the RAGAS framework.
 *
 * Computes 5 metrics per test case:
 *   • faithfulness         — answer is grounded in retrieved context
 *   • answer_relevancy     — answer addresses the query
 *   • context_precision    — retrieved chunks are relevant
 *   • context_recall       — retrieved chunks cover the answer
 *   • answer_correctness   — answer matches expected (if provided)
 *
 * Strategy: LLM-as-judge via llm-gateway with structured JSON output.
 * Falls back to lexical heuristics (Jaccard) if LLM unavailable; the response
 * reports which method scored the cases (`judge`), and `metric_type` records it.
 *
 * Caso só com a pergunta (é o que a tela manda): o agente avaliado responde aqui, com a
 * base de conhecimento dele. Métrica sem insumo (sem contexto, sem resposta esperada)
 * volta `null`: zero diria que foi medida.
 *
 * Persists results to `eval_runs` table for trend analysis.
 *
 * Used by: src/services/evalEngineService.ts
 * ═══════════════════════════════════════════════════════════════
 */
import { fetchWithTimeout } from '../_shared/retry.ts';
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
import { configDoAgente } from '../_shared/agentConfig.ts';
import { montarMensagens } from '../agent-invoke/contrato.ts';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

/** Como `agent_knowledge_context` junta os trechos no texto. */
const SEPARADOR_DE_TRECHOS = '\n\n---\n\n';

// ═══ Input Schema ═══
const TestCase = z.object({
  query: z.string().min(1).max(2000),
  answer: z.string().max(8000).default(''),
  contexts: z.array(z.string().min(1).max(8000)).max(20).default([]),
  expected_answer: z.string().max(8000).optional(),
});

const EvalInput = z
  .object({
    workspace_id: z.string().uuid().optional(),
    agent_id: z.string().uuid().optional(),
    test_cases: z.array(TestCase).min(1).max(50),
    run_ragas: z.boolean().default(true),
  })
  .refine((d) => !!d.agent_id || d.test_cases.every((tc) => tc.answer.trim()), {
    message: 'agent_id é obrigatório quando algum caso não traz a resposta',
    path: ['agent_id'],
  });

type TestCaseT = z.infer<typeof TestCase>;

interface RAGASScores {
  faithfulness: number | null;
  answer_relevancy: number | null;
  context_precision: number | null;
  context_recall: number | null;
  answer_correctness: number | null;
}

/** Zera para `null` o que não dá para medir com os dados do caso. */
function soMedidas(tc: TestCaseT, s: RAGASScores): RAGASScores {
  const temContexto = tc.contexts.length > 0;
  return {
    faithfulness: temContexto ? s.faithfulness : null,
    answer_relevancy: s.answer_relevancy,
    context_precision: temContexto ? s.context_precision : null,
    context_recall: temContexto ? s.context_recall : null,
    answer_correctness: tc.expected_answer?.trim() ? s.answer_correctness : null,
  };
}

function media(valores: Array<number | null>): number | null {
  const medidos = valores.filter((v): v is number => v !== null);
  if (!medidos.length) return null;
  return Number((medidos.reduce((s, v) => s + v, 0) / medidos.length).toFixed(3));
}

interface AgenteAvaliado {
  id: string;
  name: string | null;
  model: string | null;
  workspace_id: string | null;
  config: Record<string, unknown> | null;
}

/**
 * Pergunta ao agente avaliado, com o mesmo prompt e a mesma base que ele usa ao atender.
 * Lança quando não há resposta: nota sobre resposta vazia seria nota inventada.
 */
async function responderComoAgente(
  tc: TestCaseT,
  agente: AgenteAvaliado,
  supabase: SupabaseClient,
  supabaseUrl: string,
  authHeader: string,
): Promise<TestCaseT> {
  let contexts = tc.contexts;
  let regras: string[] = [];
  if (!contexts.length) {
    const { data, error } = await supabase.rpc('agent_knowledge_context', {
      p_agente: agente.id,
      p_consulta: tc.query,
    });
    // Sem a base o agente ainda responde; as métricas de contexto saem como não medidas.
    if (error) console.error('eval-engine-v2: agent_knowledge_context:', error.message);
    const base = (Array.isArray(data) ? data[0] : null) as {
      contexto?: string;
      regras_fixas?: string[] | null;
    } | null;
    contexts = (base?.contexto ?? '')
      .split(SEPARADOR_DE_TRECHOS)
      .map((c) => c.trim().slice(0, 8000))
      .filter(Boolean);
    regras = base?.regras_fixas ?? [];
  }

  const config = configDoAgente(agente.config);
  const resp = await fetchWithTimeout(`${supabaseUrl}/functions/v1/llm-gateway`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: authHeader },
    body: JSON.stringify({
      model:
        (typeof config.model === 'string' && config.model) || agente.model || 'claude-sonnet-4.6',
      messages: montarMensagens({
        systemPrompt:
          typeof config.system_prompt === 'string' && config.system_prompt.trim()
            ? config.system_prompt
            : `Você é ${agente.name ?? 'um agente'}, agente de IA da Promo Brindes.`,
        sistemaOrigem: 'avaliacao-ragas',
        contextoTexto: '',
        mensagem: tc.query,
        regrasFixas: regras,
        conhecimento: contexts.join(SEPARADOR_DE_TRECHOS),
      }),
      temperature: 0.3,
      max_tokens: 1024,
      stream: false,
      agent_id: agente.id,
      ...(agente.workspace_id ? { workspace_id: agente.workspace_id } : {}),
    }),
  });
  if (!resp.ok) throw new Error(`o agente não respondeu (llm-gateway ${resp.status})`);
  const dados = (await resp.json()) as { content?: unknown };
  const answer = typeof dados.content === 'string' ? dados.content.trim() : '';
  if (!answer) throw new Error('o agente devolveu resposta vazia');
  return { ...tc, answer: answer.slice(0, 8000), contexts };
}

// ═══ Lexical Fallback (Jaccard similarity over token sets) ═══
function tokenize(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2),
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  const inter = new Set([...a].filter((x) => b.has(x)));
  const union = new Set([...a, ...b]);
  return inter.size / union.size;
}

function evalLexical(tc: TestCaseT): RAGASScores {
  const queryTokens = tokenize(tc.query);
  const answerTokens = tokenize(tc.answer);
  const contextsJoined = tc.contexts.join(' ');
  const contextTokens = tokenize(contextsJoined);

  // faithfulness: how much of the answer is in the context
  const answerInContext = jaccard(answerTokens, contextTokens);

  // answer_relevancy: how well the answer addresses the query
  const answerRelevancy = jaccard(queryTokens, answerTokens);

  // context_precision: how relevant the contexts are to the query
  const contextPrecisions = tc.contexts.map((c) => jaccard(queryTokens, tokenize(c)));
  const contextPrecision = contextPrecisions.length
    ? contextPrecisions.reduce((s, v) => s + v, 0) / contextPrecisions.length
    : 0;

  // context_recall: how much of the answer is in the contexts
  const contextRecall = answerInContext;

  // answer_correctness: vs expected
  const answerCorrectness = tc.expected_answer
    ? jaccard(answerTokens, tokenize(tc.expected_answer))
    : 0;

  return {
    faithfulness: Number(answerInContext.toFixed(3)),
    answer_relevancy: Number(answerRelevancy.toFixed(3)),
    context_precision: Number(contextPrecision.toFixed(3)),
    context_recall: Number(contextRecall.toFixed(3)),
    answer_correctness: Number(answerCorrectness.toFixed(3)),
  };
}

// ═══ LLM-as-Judge ═══
async function evalLLM(
  tc: TestCaseT,
  supabaseUrl: string,
  authHeader: string,
): Promise<RAGASScores | null> {
  const judgePrompt = `You are an evaluation judge for a RAG system. Score the following test case on 5 metrics from 0.0 to 1.0.

QUERY: ${tc.query}
ANSWER: ${tc.answer}
CONTEXTS:
${tc.contexts.map((c, i) => `[${i + 1}] ${c}`).join('\n')}
${tc.expected_answer ? `EXPECTED: ${tc.expected_answer}` : ''}

Respond ONLY with valid JSON in this exact shape, no other text:
{"faithfulness":0.0,"answer_relevancy":0.0,"context_precision":0.0,"context_recall":0.0,"answer_correctness":0.0}

Metrics:
- faithfulness: 1.0 if every claim in ANSWER is supported by CONTEXTS, 0.0 if hallucinated
- answer_relevancy: 1.0 if ANSWER directly addresses QUERY
- context_precision: 1.0 if every context chunk is relevant to QUERY
- context_recall: 1.0 if CONTEXTS contain all info needed for ANSWER
- answer_correctness: 1.0 if ANSWER matches EXPECTED (or 0.5 if no expected provided)`;

  try {
    const resp = await fetchWithTimeout(`${supabaseUrl}/functions/v1/llm-gateway`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        messages: [{ role: 'user', content: judgePrompt }],
        temperature: 0,
        max_tokens: 200,
        stream: false,
      }),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    const content: string = data.content ?? data.message?.content ?? '';
    // Extract first JSON object from response
    const match = content.match(/\{[^{}]*"faithfulness"[^{}]*\}/);
    if (!match) return null;
    const scores = JSON.parse(match[0]);
    return {
      faithfulness: clamp01(scores.faithfulness),
      answer_relevancy: clamp01(scores.answer_relevancy),
      context_precision: clamp01(scores.context_precision),
      context_recall: clamp01(scores.context_recall),
      answer_correctness: clamp01(scores.answer_correctness),
    };
  } catch {
    return null;
  }
}

function clamp01(n: unknown): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

// ═══ Server ═══
serve(
  handlerComTelemetria('eval-engine-v2', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    try {
      const auth = await authenticateRequest(req);
      if (auth.error) return auth.error;
      const { user, supabase } = auth;

      const identifier = getRateLimitIdentifier(req, user.id);
      const rateCheck = checkRateLimit(identifier, RATE_LIMITS.heavy);
      if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

      const parsed = await parseBody(req, EvalInput);
      if (parsed.error) return parsed.error;
      const { workspace_id, agent_id } = parsed.data;
      let test_cases = parsed.data.test_cases;

      const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
      const authHeader = req.headers.get('authorization') ?? '';

      // Caso só com a pergunta: o agente responde antes de ser avaliado.
      if (test_cases.some((tc) => !tc.answer.trim())) {
        // Lido com o client do usuário: a RLS impede avaliar agente de fora do alcance dele.
        const { data: agente } = await supabase
          .from('agents')
          .select('id, name, model, workspace_id, config')
          .eq('id', agent_id)
          .maybeSingle();
        if (!agente) return errorResponse(req, 'Agent not found', 404);
        const respondidos: TestCaseT[] = [];
        try {
          for (const tc of test_cases) {
            respondidos.push(
              tc.answer.trim()
                ? tc
                : await responderComoAgente(
                    tc,
                    agente as AgenteAvaliado,
                    supabase,
                    supabaseUrl,
                    authHeader,
                  ),
            );
          }
        } catch (e) {
          console.error('eval-engine-v2:', e instanceof Error ? e.message : e);
          return errorResponse(req, 'O agente não respondeu à avaliação', 502);
        }
        test_cases = respondidos;
      }

      // Score each test case (try LLM, fall back to lexical)
      const perCaseScores: RAGASScores[] = [];
      // Comparar palavras não é o mesmo que um juiz ler a resposta: quem vê a nota precisa saber.
      const metodos: Array<'llm_judge' | 'lexical'> = [];
      for (const tc of test_cases) {
        const llmScores = await evalLLM(tc, supabaseUrl, authHeader);
        metodos.push(llmScores ? 'llm_judge' : 'lexical');
        perCaseScores.push(soMedidas(tc, llmScores ?? evalLexical(tc)));
      }
      const lexicalCases = metodos.filter((m) => m === 'lexical').length;
      const judgeMethod =
        lexicalCases === 0 ? 'llm_judge' : lexicalCases === test_cases.length ? 'lexical' : 'mixed';

      // Average all scores across test cases (só o que foi medido entra na média)
      const n = perCaseScores.length;
      const avg: RAGASScores = {
        faithfulness: media(perCaseScores.map((s) => s.faithfulness)),
        answer_relevancy: media(perCaseScores.map((s) => s.answer_relevancy)),
        context_precision: media(perCaseScores.map((s) => s.context_precision)),
        context_recall: media(perCaseScores.map((s) => s.context_recall)),
        answer_correctness: media(perCaseScores.map((s) => s.answer_correctness)),
      };
      const overall_score = media(Object.values(avg)) ?? 0;

      // Etapa 097 do `docs/qa/04-PLANO.md` (SEC-10). Tres coisas estavam erradas aqui:
      //
      // 1. O comentario dizia "table may not exist yet". MEDIDO em producao em
      //    02/12/2026: `public.eval_runs` EXISTE, com RLS ligada e 4 policies. O
      //    comentario era falso e o `catch` vazio escondia erro real.
      // 2. `supabase-js` NAO lança no erro de escrita: devolve `{ error }`. Como o
      //    resultado nao era desestruturado, o erro era simplesmente descartado — o
      //    `catch` nunca chegava a rodar. Recusa de RLS virava resposta 200 "avaliado",
      //    sem linha gravada e sem log. Perda silenciosa.
      // 3. O `workspace_id` vinha do corpo sem nenhuma checagem de pertencimento.
      //    A RLS de INSERT (`eval_runs_member_insert`: `workspace_id IN
      //    get_user_workspace_ids(auth.uid())`) ja barra o cruzamento, porque este
      //    `supabase` e o client DO USUARIO — logo o cruzamento nao gravava mesmo antes.
      //    Mas o chamador recebia 200 em vez de 403, e a defesa ficava inteira na policy:
      //    bastava alguem trocar este client pelo de servico para o buraco abrir. A
      //    checagem abaixo diz 403 na hora e nao depende da RLS para isso.
      //
      // `authenticateRequest` so confere o cabecalho `x-workspace-id`, nunca o corpo: quem
      // confere o `workspace_id` do corpo e a RPC `get_user_workspace_ids`, logo abaixo.
      let persisted = false;
      if (workspace_id && agent_id) {
        // O portão usa a MESMA definição que a RLS desta tabela usa, de proposito.
        //
        // A primeira versao disto chamava `validateWorkspaceMembership`, que olha so
        // `workspace_members`. A policy `eval_runs_member_insert` usa
        // `get_user_workspace_ids`, que e `workspace_members` UNION
        // `workspaces.owner_id` (lido em producao em 02/12/2026). Ou seja, o portao era
        // MAIS ESTREITO que a propria RLS: DONO de workspace sem linha de membership
        // passava pela policy e tomava 403 aqui. Medido em producao: 6 workspaces com
        // dono, 0 deles sem linha de membership — exposicao zero hoje, mas criar um
        // workspace e ser dono dele sem virar membro e um estado normal, e a divergencia
        // apareceria na primeira vez.
        //
        // Chamar a RPC resolve a classe, nao o caso: portao e policy nao podem mais
        // divergir. A funcao e SECURITY DEFINER e só responde quando `auth.uid()` e o
        // proprio `_user_id` (ou o chamador e service_role), entao perguntar pelo
        // workspace de outra pessoa nao e possivel.
        const { data: workspacesDoUsuario, error: wsErr } = await supabase.rpc(
          'get_user_workspace_ids',
          { _user_id: user.id },
        );
        if (wsErr) {
          // Portao de autorizacao falha FECHADO, e com status distinto do 403 para nao
          // dizer "nao e seu" quando a verdade e "nao consegui verificar".
          console.error('eval-engine-v2: falha ao resolver workspaces do usuário', wsErr.message);
          return errorResponse(req, 'Não foi possível verificar o workspace', 503);
        }
        const permitido = (workspacesDoUsuario as string[] | null)?.includes(workspace_id) ?? false;
        if (!permitido) {
          return errorResponse(req, 'Workspace não encontrado', 403);
        }
        const { error: evalErr } = await supabase.from('eval_runs').insert({
          workspace_id,
          agent_id,
          metric_type: { llm_judge: 'ragas', lexical: 'ragas_lexical', mixed: 'ragas_mixed' }[
            judgeMethod
          ],
          scores: { ...avg, overall_score },
          sample_count: n,
          created_by: user.id,
        });
        if (evalErr) {
          console.error('eval-engine-v2: falha ao gravar eval_runs', evalErr.message);
        } else {
          persisted = true;
        }
      }

      return jsonResponse(req, {
        // `persisted` existe para o chamador (e o teste) poderem distinguir "avaliei e
        // gravei" de "avaliei e a gravacao falhou". Antes os dois casos eram o mesmo 200.
        persisted,
        judge: {
          method: judgeMethod,
          llm_cases: n - lexicalCases,
          lexical_cases: lexicalCases,
        },
        cases: test_cases.map((tc, i) => ({
          query: tc.query,
          method: metodos[i],
          scores: perCaseScores[i],
        })),
        ragas: {
          ...avg,
          overall_score,
          sample_count: n,
        },
        version: 'eval-engine-v2.0',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      return errorResponse(req, message, 500);
    }
  }),
);
