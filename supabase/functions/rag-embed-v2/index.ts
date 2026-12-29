/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — RAG Embed v2
 * ═══════════════════════════════════════════════════════════════
 * Multi-provider text embedding with HuggingFace, OpenAI fallback,
 * and a deterministic local fallback for development.
 *
 * Providers (in order of preference):
 *  1. HuggingFace Inference API (if HUGGINGFACE_API_KEY set)
 *     - qwen3-embedding-8b → Qwen/Qwen3-Embedding-8B
 *     - bge-m3              → BAAI/bge-m3
 *  2. OpenAI text-embedding-3-large (if OPENAI_API_KEY set)
 *  3. Deterministic hash-based fallback (dev/offline)
 *
 * Used by: src/services/ragPipelineService.ts
 * ═══════════════════════════════════════════════════════════════
 */
import { workspaceSecrets } from '../_shared/workspaceSecrets.ts';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { fetchWithTimeout } from '../_shared/retry.ts';
import {
  authenticateRequest,
  checkRateLimit,
  constantTimeEqual,
  createAdminClient,
  createRateLimitResponse,
  errorResponse,
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  parseBody,
  RATE_LIMITS,
  z,
} from '../_shared/mod.ts';
import { CANONICAL_DIM, hasExactDimension, hashEmbed, HF_MODEL_MAP } from './embedder.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { sharedRateLimitResponse } from '../_shared/rate-limiter-db.ts';
import { registrarConsumoLlm, type AiUsage } from '../_shared/ai-provider.ts';

// ═══ Input Schema ═══
// CANONICAL_DIM, HF_MODEL_MAP, hasExactDimension e hashEmbed vivem em
// ./embedder.ts para permitir testes unitários sem HTTP.

const EmbedInput = z.object({
  texts: z.array(z.string().min(1).max(8000)).min(1).max(100),
  provider: z.string().default('qwen3-embedding-8b'),
  dimension: z.number().int().positive().max(4096).default(CANONICAL_DIM),
  task: z
    .enum(['retrieval.passage', 'retrieval.query', 'classification', 'clustering'])
    .default('retrieval.passage'),
  // Etapa 098 do docs/qa/04-PLANO.md (SEC-10). So o caminho INTERNO le este campo:
  // quem chama com a chave de servico sabe para qual inquilino esta trabalhando, e
  // precisa dizer. No caminho autenticado ele e ignorado de proposito — lá o
  // workspace sai da filiacao do usuario, nunca do corpo do pedido.
  workspace_id: z.string().uuid().optional(),
});

// ═══ HF Embedding ═══
async function embedWithHF(
  texts: string[],
  model: string,
  hfKey: string,
): Promise<number[][] | null> {
  try {
    const url = `https://api-inference.huggingface.co/pipeline/feature-extraction/${model}`;
    const resp = await fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${hfKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: texts,
        options: { wait_for_model: true },
      }),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    // HF returns array<array<number>> for batched, array<number> for single
    if (Array.isArray(data) && Array.isArray(data[0])) {
      return data as number[][];
    }
    if (Array.isArray(data) && typeof data[0] === 'number') {
      return [data as number[]];
    }
    return null;
  } catch {
    return null;
  }
}

// ═══ OpenAI Embedding ═══
async function embedWithOpenAI(
  texts: string[],
  openaiKey: string,
  dimension: number,
  onUsage: (usage: AiUsage | undefined) => Promise<void>,
): Promise<number[][] | null> {
  try {
    const resp = await fetchWithTimeout('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${openaiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'text-embedding-3-large',
        input: texts,
        dimensions: dimension,
      }),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    // A chamada foi paga mesmo que o vetor seja descartado adiante.
    await onUsage(data.usage);
    return (data.data as Array<{ embedding: number[] }>).map((d) => d.embedding);
  } catch {
    return null;
  }
}

// ═══ OpenRouter Embedding ═══
// Provider usado quando a chave OPENROUTER_API_KEY esta disponivel (fallback
// apos HF/OpenAI). text-embedding-3-large aceita `dimensions`, entao o vetor
// sai exatamente em 1536 e casa com as colunas `vector(1536)`.
async function embedWithOpenRouter(
  texts: string[],
  openrouterKey: string,
  dimension: number,
  onUsage: (usage: AiUsage | undefined) => Promise<void>,
): Promise<number[][] | null> {
  try {
    const resp = await fetchWithTimeout('https://openrouter.ai/api/v1/embeddings', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${openrouterKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'openai/text-embedding-3-large',
        input: texts,
        dimensions: dimension,
      }),
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    // A chamada foi paga mesmo que o vetor seja descartado adiante.
    await onUsage(data.usage);
    return (data.data as Array<{ embedding: number[] }>).map((d) => d.embedding);
  } catch {
    return null;
  }
}

// ═══ Server ═══
serve(handlerComTelemetria('rag-embed-v2', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  try {
    // Chamadas internas (rag-embed-backfill, semantic-search) usam a service
    // role key no lugar de um JWT de usuario. Aceita-las aqui nao abre nada:
    // a edge so gera embeddings, e o lookup de segredos do workspace segue
    // restrito ao dono/assignee via workspace_members quando ha usuario.
    const authHeader = req.headers.get('Authorization') ?? '';
    const serviceRole = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const isInternal =
      authHeader.length > 0 &&
      constantTimeEqual(authHeader.replace(/^Bearer\s+/i, ''), serviceRole);

    let user: { id: string; email?: string; role?: string } | null = null;
    let supabase;
    let wsId: string | null = null;
    // `let` recem-declarado e sempre sobrescrito nos dois ramos de `isInternal`.
    let identifier: string;

    if (isInternal) {
      supabase = createAdminClient();
      identifier = 'service-role';
      // Etapa 098 (SEC-10). Aqui havia
      //   .from('workspace_members').select('workspace_id').limit(1)
      // com a chave de SERVICO, sem filtro e sem ordem: pegava a primeira linha que
      // o Postgres devolvesse, de QUALQUER inquilino, e esse workspace era usado logo
      // abaixo para ler `workspace_secrets` — isto e, gerar embedding com a chave
      // PAGA de um cliente sorteado para trabalho que podia ser de outro.
      // O workspace agora vem de quem chama (ver `workspace_id` no schema). Sem ele,
      // fica nulo: a leitura de `workspace_secrets` e pulada e a chave usada e a do
      // ambiente, do proprio produto — nunca a de um cliente.
      wsId = null;
    } else {
      // Etapa 096 (SEC-10): a resolucao do workspace do usuario saiu daqui e passou
      // a ser a do helper, que e a mesma usada pelas outras edges. Esta function
      // mantinha uma copia propria (`.limit(1)` + `order()`), e copia de regra de
      // autorizacao e o que faz duas telas discordarem sobre "o workspace do usuario".
      // O helper ja valida o header `x-workspace-id` quando presente e responde 403
      // quando o usuario nao e membro do workspace pedido no corpo.
      const auth = await authenticateRequest(req);
      if (auth.error) return auth.error;
      user = auth.user;
      supabase = auth.supabase;
      identifier = user.id;
      // Sem header `x-workspace-id` o helper nao escolhe workspace por conta propria:
      // para quem e membro de mais de um, a escolha voltaria a ser arbitraria. Usa a
      // filiacao mais antiga do PROPRIO usuario, com `id` como desempate — `invited_at`
      // e `created_at` sao nulaveis nesta tabela. Nao e consulta sem filtro: o
      // `user_id` vem do JWT, entao nunca cai no workspace de outro inquilino.
      wsId = auth.workspaceId;
      if (!wsId) {
        const { data: members } = await supabase
          .from('workspace_members')
          .select('workspace_id')
          .eq('user_id', user.id)
          .order('id', { ascending: true })
          .limit(1);
        wsId = members?.[0]?.workspace_id ?? null;
      }
    }

    const rateCheck = checkRateLimit(identifier, RATE_LIMITS.standard);
    if (!rateCheck.allowed) {
      return createRateLimitResponse(rateCheck, getCorsHeaders(req));
    }
    // Teto global só para usuário. O caminho interno divide o identificador
    // 'service-role' entre o produto inteiro: um teto global ali pararia a busca.
    if (user) {
      const limited = await sharedRateLimitResponse(
        supabase,
        user.id,
        'rag-embed-v2',
        RATE_LIMITS.standard,
        getCorsHeaders(req),
      );
      if (limited) return limited;
    }

    const parsed = await parseBody(req, EmbedInput);
    if (parsed.error) return parsed.error;
    const { texts } = parsed.data;
    // Refina os defaults do Zod: o generico parseBody nao propaga os defaults
    // do schema, deixando campos como `number | undefined`/`string | undefined`
    // sob strict TS.
    const dimension: number = parsed.data.dimension ?? CANONICAL_DIM;
    const provider: string = parsed.data.provider ?? 'qwen3-embedding-8b';

    // So o caminho interno aceita o inquilino pelo corpo; no autenticado o valor de
    // `wsId` resolvido acima manda, para o corpo do pedido nao poder escolher de qual
    // cliente sai a chave paga.
    if (isInternal && parsed.data.workspace_id) {
      wsId = parsed.data.workspace_id;
    }

    let hfKey: string | undefined;
    let openaiKey: string | undefined;
    let openrouterKey: string | undefined;
    if (wsId) {
      // INT-001: valor só pela função do servidor (`key_value` não existe mais).
      const keys = await workspaceSecrets(supabase, wsId, [
        'huggingface_api_key',
        'openai_api_key',
        'openrouter_api_key',
      ] as const);
      hfKey = keys.huggingface_api_key;
      openaiKey = keys.openai_api_key;
      openrouterKey = keys.openrouter_api_key;
    }

    // Fallback to env vars
    hfKey ??= Deno.env.get('HUGGINGFACE_API_KEY') ?? undefined;
    openaiKey ??= Deno.env.get('OPENAI_API_KEY') ?? undefined;
    openrouterKey ??= Deno.env.get('OPENROUTER_API_KEY') ?? undefined;

    let embeddings: number[][] | null = null;
    let usedProvider = 'fallback_hash';
    const rejected: string[] = [];

    const registrar = (model: string, provider: string) => (usage: AiUsage | undefined) =>
      registrarConsumoLlm(
        supabase,
        { caller: 'rag-embed-v2', workspaceId: wsId, userId: user?.id ?? null, provider },
        model,
        usage,
      );

    // Try HF first
    if (hfKey && HF_MODEL_MAP[provider]) {
      const hf = await embedWithHF(texts, HF_MODEL_MAP[provider], hfKey);
      if (hf && hasExactDimension(hf, dimension)) {
        embeddings = hf;
        usedProvider = `hf:${HF_MODEL_MAP[provider]}`;
      } else if (hf) {
        // Dimensão nativa != pedida. Truncar seria tentador, mas só é válido em
        // modelos Matryoshka e exigiria renormalizar; adivinhar aqui produziria
        // vetores silenciosamente ruins. Descartamos e caímos para o próximo.
        rejected.push(
          `hf:${HF_MODEL_MAP[provider]} devolveu dim=${hf[0]?.length}, esperado ${dimension}`,
        );
      }
    }

    // Try OpenAI
    if (!embeddings && openaiKey) {
      const oa = await embedWithOpenAI(
        texts,
        openaiKey,
        dimension,
        registrar('text-embedding-3-large', 'openai'),
      );
      if (oa && hasExactDimension(oa, dimension)) {
        embeddings = oa;
        usedProvider = 'openai:text-embedding-3-large';
      } else if (oa) {
        rejected.push(`openai devolveu dim=${oa[0]?.length}, esperado ${dimension}`);
      }
    }

    // Try OpenRouter (fallback com a key real do projeto)
    if (!embeddings && openrouterKey) {
      const or = await embedWithOpenRouter(
        texts,
        openrouterKey,
        dimension,
        registrar('openai/text-embedding-3-large', 'openrouter'),
      );
      if (or && hasExactDimension(or, dimension)) {
        embeddings = or;
        usedProvider = 'openrouter:text-embedding-3-large';
      } else if (or) {
        rejected.push(`openrouter devolveu dim=${or[0]?.length}, esperado ${dimension}`);
      }
    }

    // Deterministic fallback
    const degraded = embeddings === null;
    if (!embeddings) {
      embeddings = texts.map((t) => hashEmbed(t, dimension));
      usedProvider = 'fallback_hash';
    }

    if (rejected.length > 0) {
      console.warn('rag-embed-v2: provedores descartados por dimensão', rejected);
    }

    return jsonResponse(req, {
      embeddings,
      provider_used: usedProvider,
      // Proveniência: quem persiste precisa gravar isto junto do vetor, porque
      // comparar embeddings de modelos diferentes é ruído estatístico.
      model: usedProvider,
      /**
       * `degraded: true` significa vetor de hash — estável, mas SEM significado
       * semântico. Persistir isso é pior que não ter embedding: a busca passa a
       * devolver resultados errados com aparência de confiança. Quem grava DEVE
       * recusar quando este flag estiver ligado.
       */
      degraded,
      rejected_providers: rejected,
      dimension: embeddings[0]?.length ?? dimension,
      count: embeddings.length,
      version: 'rag-embed-v2.1',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return errorResponse(req, message, 500);
  }
}));
