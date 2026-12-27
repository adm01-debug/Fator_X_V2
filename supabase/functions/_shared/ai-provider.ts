/**
 * Provedor de IA (chat) das edge functions: DeepSeek direto (API compatível com OpenAI).
 *
 * Só o Flash: o modelo Pro/reasoner foi vetado pelo dono por custo. Qualquer id de modelo — o que
 * está no código e o que o agente traz gravado no banco — vira `AI_CHAT_MODEL` no envio.
 *
 * Continua na OpenRouter só o que o chat do DeepSeek não atende: transcrição de áudio
 * (`voice-transcribe`), voz do podcast em português (`notebook-podcast-generate`) e embeddings
 * (`rag-embed-v2`).
 *
 * Hermes: o código existe, mas o provedor NÃO está provisionado (nem HERMES_API_KEY nem
 * HERMES_BASE_URL existem nos secrets de Actions nem no runtime — etapa 105). Enquanto o
 * segredo não existir, o elo simplesmente não entra na cadeia e o llm-gateway registra
 * `provider_not_configured` uma vez por execução. A URL default vive só em HERMES_CHAT_COMPLETIONS_URL,
 * para os dois pontos de uso não divergirem.
 *
 * Secret obrigatório: DEEPSEEK_API_KEY.
 */

export const AI_CHAT_COMPLETIONS_URL = 'https://api.deepseek.com/chat/completions';
export const AI_API_KEY_ENV = 'DEEPSEEK_API_KEY';
export const AI_CHAT_MODEL = 'deepseek-flash';

/**
 * Campos que toda chamada de chat envia ao DeepSeek. O raciocínio vem ligado por padrão e é
 * cobrado como saída; aqui ele fica desligado.
 */
export const AI_CHAT_DEFAULTS = {
  model: AI_CHAT_MODEL,
  thinking: { type: 'disabled' },
} as const;

/** OpenRouter: só áudio e embeddings (ver o cabeçalho). */
export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const OPENROUTER_API_KEY_ENV = 'OPENROUTER_API_KEY';

/** URL do Hermes (provedor OpenAI-compatível). Única fonte do literal — etapa 105. */
export const HERMES_CHAT_COMPLETIONS_URL = 'https://api.hermes.ai/v1/chat/completions';
export const HERMES_API_KEY_ENV = 'HERMES_API_KEY';

/** Modelo realmente enviado ao DeepSeek, seja qual for o pedido (ids legados, Pro, outro provedor). */
export function aiModel(_requested?: string | null): string {
  return AI_CHAT_MODEL;
}

// ÚNICA tabela de preço das edge functions (etapa 123 do docs/qa). Unidade vencedora: **USD por
// 1M tokens**, porque é a unidade em que o provedor publica o preço. Conversão para BRL é
// apresentação e fica no front — não entra nesta camada.
//
// As chaves são o id do modelo **realmente chamado**, o mesmo que `model_pricing.model_pattern` usa e
// o mesmo que `aiCostUsd` recebe: `AI_CHAT_MODEL` quando a chamada foi ao DeepSeek, e o id original
// quando foi a outro provedor (chave própria do workspace) ou é só comparação de catálogo.
// `aiCostUsd` já normaliza caixa (`toLowerCase`).
//
// Fonte: preço publicado em https://openrouter.ai/api/v1/models, lido em 27/12/2026. O que não aparece
// lá mantém o valor anterior, com a fonte anotada na linha. Preço cadastrado em `model_pricing` pelo
// workspace vence esta tabela no `llm-gateway`.
const PRICES_PER_1M: Record<string, [number, number]> = {
  // DeepSeek direto — api-docs.deepseek.com (21/12/2026), fora do pico; no pico custa o dobro.
  'deepseek-flash': [0.15, 0.6],
  // DeepSeek via OpenRouter. O `deepseek-reasoner` saiu da lista de lá: preço de 21/11/2026.
  'deepseek/deepseek-chat-v3-0324': [0.25, 1.0],
  'deepseek/deepseek-reasoner': [0.55, 2.19],
  // Anthropic. `claude-3.5-haiku` saiu da lista: preço de quando existia.
  'anthropic/claude-3.5-haiku': [0.8, 4.0],
  'anthropic/claude-haiku-4': [1.0, 5.0],
  'anthropic/claude-sonnet-4': [3.0, 15.0],
  'anthropic/claude-opus-4': [15.0, 75.0],
  // Google. `gemini-2.5-flash` e `gemini-2.0-flash` saíram da lista: preço de `model_pricing`.
  'google/gemini-2.5-flash': [0.075, 0.3],
  'google/gemini-2.5-pro': [1.25, 10.0],
  'google/gemini-2.5-flash-lite': [0.1, 0.4],
  'google/gemini-2.0-flash': [0.075, 0.3],
  // Preço de texto; áudio de entrada custa 1.0.
  'google/gemini-3-flash-preview': [0.5, 3.0],
  // OpenAI.
  'openai/gpt-4o': [2.5, 10.0],
  'openai/gpt-4o-mini': [0.15, 0.6],
  'openai/gpt-5': [1.25, 10.0],
  'openai/gpt-5-mini': [0.25, 2.0],
  'openai/gpt-5-nano': [0.05, 0.4],
  // Meta — model_pricing: llama-4 (0.0002 / 0.0008).
  'meta-llama/llama-4': [0.2, 0.8],
  // Ids que as edges usam SEM prefixo de provedor (`smart-model-router`, `otel-genai`). Mesmo preço
  // da linha com prefixo correspondente — a duplicação é de chave, não de número.
  'claude-haiku-4-5': [1.0, 5.0],
  // Ids de API (com a versao datada) que o `smart-model-router` entrega. Sem a chave o
  // custo da chamada saia indefinido e a carteira de creditos nao debitava.
  'claude-haiku-4-5-20251001': [1.0, 5.0],
  'claude-sonnet-4-6': [3.0, 15.0],
  'claude-opus-4-6': [5.0, 25.0],
  'claude-sonnet-4': [3.0, 15.0],
  'claude-opus-4': [15.0, 75.0],
  'gemini-2.0-flash': [0.075, 0.3],
  'gemini-2.5-flash': [0.075, 0.3],
  'gemini-2.5-pro': [1.25, 10.0],
  'gpt-4o': [2.5, 10.0],
  'gpt-4o-mini': [0.15, 0.6],
  'llama-4': [0.2, 0.8],
  // Oferecidos no assistente de criação ou chamados pelas edges de NLP/RAG sem linha aqui: o
  // custo saía indefinido e a carteira não debitava. `claude-3.7-sonnet` saiu da lista.
  'anthropic/claude-3.7-sonnet': [3.0, 15.0],
  'Qwen/Qwen3-30B-A3B': [0.12, 0.5],
  'openai/gpt-5.2': [1.75, 14.0],
  'google/gemini-3.1-pro-preview': [2.0, 12.0],
};

/**
 * Preço de chute para modelo fora da tabela — USD por 1M tokens (entrada, saída).
 * É o ÚNICO número de chute do repositório: quem precisa estimar sem preço conhecido usa este,
 * em vez de inventar tabela própria. Nunca é devolvido por `aiCostUsd`, que prefere `null`
 * ("não sei o preço" ≠ "custa zero").
 */
export const FALLBACK_PRICE_PER_1M: readonly [number, number] = [0.1, 0.4];

// Busca sem diferença de maiúscula: `Qwen/Qwen3-30B-A3B` é o id que o provedor usa, e procurar em
// minúscula numa chave com maiúscula nunca achava o preço.
const PRECO_POR_ID = new Map(
  Object.entries(PRICES_PER_1M).map(([id, preco]) => [id.toLowerCase(), preco]),
);

/**
 * Preço do modelo por 1M tokens. O mesmo modelo chega escrito de três jeitos: com o provedor na
 * frente (`huggingface/Qwen/...`), com a data da versão no fim (`claude-sonnet-4-20250514`) e com
 * ponto no lugar do hífen (`claude-sonnet-4.6`). Nenhum deles muda o preço.
 */
function precoDoModelo(model: string): [number, number] | undefined {
  const id = model.toLowerCase().replace(/^(huggingface|openrouter)\//, '');
  const semData = id.replace(/-\d{8}$/, '');
  const comHifen = semData.replace(/(claude-.*\d)\.(\d)/, '$1-$2');
  return (
    PRECO_POR_ID.get(id) ??
    PRECO_POR_ID.get(semData) ??
    PRECO_POR_ID.get(comHifen) ??
    // `anthropic/claude-opus-4.6`: a linha existe só pelo id de API, sem o provedor na frente.
    PRECO_POR_ID.get(comHifen.replace(/^[^/]+\//, ''))
  );
}

/** Custo em USD de uma chamada; null se o modelo não estiver na tabela de preço conhecida. */
export function aiCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number,
): number | null {
  if (!model) return null;
  const p = precoDoModelo(model);
  if (!p) return null;
  return (promptTokens / 1_000_000) * p[0] + (completionTokens / 1_000_000) * p[1];
}

/** Lista de ids com preço conhecido — usada por guard de teste e por diagnóstico. */
export function aiPricedModels(): string[] {
  return Object.keys(PRICES_PER_1M);
}

// ---------------------------------------------------------------------------------------------
// Gravação de consumo (etapa 126 do docs/qa).
//
// Só o `llm-gateway` gravava: as edges que falam com o provedor direto (importando deste
// arquivo) chamavam a API paga e não deixavam rastro em `usage_records` — o custo do produto era
// invisível para o relatório de gasto. Em vez de espalhar um INSERT por 17 arquivos, o registro
// fica aqui, no único módulo que todas elas já importam.
//
// Chamada: `registrarConsumoLlm({ model, usage, caller, ... })` logo depois do `fetch` da API.
// Nunca lança: consumo não pode derrubar a resposta do usuário.
// ---------------------------------------------------------------------------------------------

/** Formato do campo `usage` da resposta da API (OpenAI-compatível). */
export interface AiUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

/** Contexto que só a edge conhece: quem chamou e de qual inquilino. */
export interface ConsumoLlmContexto {
  /** Nome da edge, gravado em `metadata.caller`. */
  caller: string;
  workspaceId?: string | null;
  agentId?: string | null;
  userId?: string | null;
  /** Quem respondeu, quando não é DeepSeek nem OpenRouter (ex.: `huggingface`). */
  provider?: string;
}

/**
 * Custo como vai para `usage_records`. O gatilho `trg_usage_update_budget` soma a coluna no orçamento,
 * e `current_usd + NULL` apagava o que já tinha sido gasto no mês. Então o desconhecido vai como 0 com a
 * marca `sem_preco`, que é por onde relatório e orçamento sabem que não foi de graça.
 */
export function colunasDeCusto(custo: number | null): {
  cost_usd: number;
  metadata: { sem_preco?: true };
} {
  return custo === null
    ? { cost_usd: 0, metadata: { sem_preco: true } }
    : { cost_usd: custo, metadata: {} };
}

interface QueryBuilder {
  insert: (row: Record<string, unknown>) => PromiseLike<{ error: unknown }>;
}

interface ClienteRegistro {
  from: (table: string) => QueryBuilder;
}

/**
 * Grava uma chamada de LLM em `usage_records`.
 *
 * `model` é o id efetivamente enviado ao provedor (no DeepSeek, `AI_CHAT_MODEL`). Quando o modelo
 * não está na tabela de preços, `tokens` continua gravado e a linha leva `metadata.sem_preco`: quer
 * dizer "gastou N tokens, custo desconhecido", não "de graça" (ver `colunasDeCusto`).
 *
 * Sem `workspaceId` não há linha: `workspace_id` é a chave da RLS e o relatório é por inquilino.
 *
 * `supabase`: prefira o cliente de serviço. Com o cliente do usuário a RLS só aceita a linha em nome
 * dele, então `userId` é obrigatório. Quem chama o `llm-gateway` não chama isto: ele já grava.
 */
export async function registrarConsumoLlm(
  supabase: ClienteRegistro,
  ctx: ConsumoLlmContexto,
  model: string,
  usage: AiUsage | null | undefined,
  latencyMs?: number,
): Promise<void> {
  if (!ctx.workspaceId || !usage) return;
  const promptTokens = usage.prompt_tokens ?? 0;
  const completionTokens = usage.completion_tokens ?? 0;
  const totalTokens = usage.total_tokens ?? promptTokens + completionTokens;
  if (totalTokens <= 0) return;
  const custo = colunasDeCusto(aiCostUsd(model, promptTokens, completionTokens));
  try {
    const { error } = await supabase.from('usage_records').insert({
      workspace_id: ctx.workspaceId,
      agent_id: ctx.agentId ?? null,
      user_id: ctx.userId ?? null,
      record_type: 'llm_call',
      tokens: totalTokens,
      cost_usd: custo.cost_usd,
      metadata: {
        ...custo.metadata,
        model,
        provider: ctx.provider ?? (model === AI_CHAT_MODEL ? 'deepseek' : 'openrouter'),
        caller: ctx.caller,
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        ...(latencyMs === undefined ? {} : { latency_ms: latencyMs }),
      },
    });
    if (error) console.error('[ai-provider] falha ao gravar usage_records', error);
  } catch (err) {
    console.error('[ai-provider] falha ao gravar usage_records', err);
  }
}
