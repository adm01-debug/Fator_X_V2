// GUARD: arquivo GERADO por teto-de-gasto-no-banco.test.ts a partir de ai-provider.ts + llm-gateway/index.ts. Nao editar a mao.
type SupabaseClient = { rpc: (nome: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> };
declare const Deno: { env: { get: (nome: string) => string | undefined } };
export const PRICES_PER_1M: Record<string, [number, number]> = {
  // DeepSeek direto — api-docs.deepseek.com (21/12/2026), fora do pico; no pico custa o dobro.
  'deepseek-flash': [0.15, 0.6],
  // DeepSeek via OpenRouter — https://openrouter.ai/models (consultada em 21/11/2026).
  'deepseek/deepseek-chat-v3-0324': [0.28, 0.42],
  'deepseek/deepseek-reasoner': [0.55, 2.19],
  // Anthropic — model_pricing: claude-haiku-4 (0.0008 / 0.004 por 1k). `claude-3.5-haiku` do
  // OpenRouter é a mesma família e o mesmo preço.
  'anthropic/claude-3.5-haiku': [0.8, 4.0],
  'anthropic/claude-haiku-4': [0.8, 4.0],
  'anthropic/claude-sonnet-4': [3.0, 15.0],
  'anthropic/claude-opus-4': [15.0, 75.0],
  // Google — model_pricing: gemini-2.5-flash (0.000075 / 0.0003) e gemini-2.5-pro (0.00125 / 0.005).
  'google/gemini-2.5-flash': [0.075, 0.3],
  'google/gemini-2.5-pro': [1.25, 5.0],
  // Sem linha em model_pricing — preço do provedor, sem fonte versionada.
  'google/gemini-2.5-flash-lite': [0.0375, 0.15],
  'google/gemini-2.0-flash': [0.075, 0.3],
  // Preço da OpenRouter em 21/12/2026 (texto; áudio de entrada custa 1.0).
  'google/gemini-3-flash-preview': [0.5, 3.0],
  // OpenAI — model_pricing: gpt-4o (0.005 / 0.015) e gpt-4o-mini (0.00015 / 0.0006).
  'openai/gpt-4o': [5.0, 15.0],
  'openai/gpt-4o-mini': [0.15, 0.6],
  'openai/gpt-5': [2.5, 10.0],
  'openai/gpt-5-mini': [0.25, 1.0],
  'openai/gpt-5-nano': [0.05, 0.2],
  // Meta — model_pricing: llama-4 (0.0002 / 0.0008).
  'meta-llama/llama-4': [0.2, 0.8],
  // Ids que as edges usam SEM prefixo de provedor (`smart-model-router`, `otel-genai`). Mesmo preço
  // da linha com prefixo correspondente — a duplicação é de chave, não de número.
  // Haiku 4.5 e Opus 4.6: preço oficial da Anthropic (platform.claude.com, 31/12/2026). As linhas de
  // `claude-haiku-4` e `claude-opus-4` acima são da geração anterior e não valem para estes.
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
  'gemini-2.5-pro': [1.25, 5.0],
  'gpt-4o': [5.0, 15.0],
  'gpt-4o-mini': [0.15, 0.6],
  'llama-4': [0.2, 0.8],
  // Oferecidos no assistente de criação ou chamados pelas edges de NLP/RAG sem linha aqui: o
  // custo saía indefinido e a carteira não debitava. `gemini-3.1-pro-preview` usa o da família.
  'anthropic/claude-3.7-sonnet': [3.0, 15.0],
  'Qwen/Qwen3-30B-A3B': [0.03, 0.12],
  'openai/gpt-5.2': [1.75, 14.0],
  'google/gemini-3.1-pro-preview': [1.25, 5.0],
}
export const FALLBACK_PRICE_PER_1M: readonly [number, number] = [0.1, 0.4];
export function aiCostUsd(
  model: string,
  promptTokens: number,
  completionTokens: number,
): number | null {
  if (!model) return null;
  const id = model.toLowerCase();
  // O mesmo modelo chega como `anthropic/claude-haiku-4-5`, `claude-haiku-4-5` ou, gravado pelo
  // seletor do agente, `claude-haiku-4.5`.
  const semProvedor = id.slice(id.lastIndexOf('/') + 1);
  const p =
    PRICES_PER_1M[id] ??
    PRICES_PER_1M[semProvedor] ??
    PRICES_PER_1M[semProvedor.replace(/(\d)\.(\d)/, '$1-$2')];
  if (!p) return null;
  return (promptTokens / 1_000_000) * p[0] + (completionTokens / 1_000_000) * p[1];
}
export function tetoEmUsd(): number {
  const bruto = (typeof Deno !== 'undefined' ? Deno.env.get('LLM_TETO_USD') : undefined) ?? '';
  const n = Number(bruto);
  return Number.isFinite(n) && n > 0 ? n : 5;
}

/** Validade de uma reserva: a chamada tem timeout de 90s, então 120s cobre com folga. */
// Quanto a reserva vale antes de virar debito estimado. A chamada pode passar deste tempo
// (stream com 90s de timeout + fallback para o proximo provedor, ou nao-stream com ate 3 tentativas
// de 60s); nesse caso o banco recusa a liberacao e a reserva continua contando ate o handler chamar
// `ia_confirmar_gasto` com o custo real — que aceita reserva vencida. O excesso maximo nao depende
// da validade: e a diferenca entre a estimativa reservada e o custo real, nunca mais que o proprio
// custo real da chamada.
const RESERVA_VALIDADE_S = 120;

/**
 * Estimativa de tokens de entrada para uma mensagem. Heurística de 4 caracteres por token é a média
 * que os próprios provedores usam para orçar; erra para os dois lados, mas nunca para zero.
 */
export function tokensDeEntradaEstimados(mensagens: Array<{ content?: unknown }>): number {
  const texto = mensagens
    .map((m) => (typeof m.content === 'string' ? m.content : ''))
    .join(' ');
  return Math.ceil(texto.length / 4) + 8 * mensagens.length;
}

/**
 * Custo MÁXIMO possível da chamada: entrada estimada + `max_tokens` de saída, pelo preço do modelo.
 * Modelo sem preço conhecido usa `FALLBACK_PRICE_PER_1M` (o único preço de chute do repositório) —
 * a reserva é conservadora de propósito: reservar de menos fura o teto, reservar de mais só espera.
 */
export function custoMaximoEstimado(model: string, tokensEntrada: number, maxTokens: number): number {
  const conhecido = aiCostUsd(model, tokensEntrada, maxTokens);
  if (conhecido !== null) return conhecido;
  return (
    (tokensEntrada / 1_000_000) * FALLBACK_PRICE_PER_1M[0] +
    (maxTokens / 1_000_000) * FALLBACK_PRICE_PER_1M[1]
  );
}

/**
 * Soma o gasto da IA e recusa a chamada quando o teto foi alcançado.
 *
 * A soma acontece no banco (`ia_gasto_total`): pedir o custo por PostgREST devolve no máximo 1000
 * linhas, e acima disso a soma ficava menor que a real — o teto não segurava (recado 11560 do mural).
 * Falha de leitura NÃO libera: sem medição não se gasta.
 */
export async function tetoDeGasto(
  supabase: SupabaseClient,
  teto: number = tetoEmUsd(),
): Promise<{ allowed: boolean; reason?: string; gasto: number }> {
  try {
    const { data, error } = await supabase.rpc('ia_gasto_total');
    if (error) throw error;
    const gasto = Number(data);
    if (!Number.isFinite(gasto)) throw new Error('ia_gasto_total devolveu valor não numérico');
    if (gasto >= teto) {
      return { allowed: false, reason: `teto_gasto_excedido (US$ ${gasto.toFixed(4)} / US$ ${teto})`, gasto };
    }
    return { allowed: true, gasto };
  } catch (err) {
    return {
      allowed: false,
      reason: `teto_gasto_nao_medido: ${err instanceof Error ? err.message : String(err)}`,
      gasto: NaN,
    };
  }
}

/**
 * Reserva o custo máximo da chamada antes de chamá-la. Sem isso, duas chamadas ao mesmo tempo liam o
 * mesmo total abaixo do teto e as duas gastavam (recado 11560). O banco serializa as reservas
 * (`ia_reservar_gasto`), então a soma gasto + reservas nunca ultrapassa o teto.
 *
 * Devolve `{ allowed: false }` quando não cabe — e o gateway recusa igual recusaria por teto.
 */
export async function reservarGasto(
  supabase: SupabaseClient,
  params: { model: string; tokensEntrada: number; maxTokens: number; workspaceId?: string; teto?: number },
): Promise<{ allowed: boolean; reason?: string; reservaId: string | null; estimado: number }> {
  const teto = params.teto ?? tetoEmUsd();
  const estimado = custoMaximoEstimado(params.model, params.tokensEntrada, params.maxTokens);
  if (!Number.isFinite(estimado) || estimado < 0) {
    return { allowed: false, reason: 'teto_gasto_nao_medido: estimativa inválida', reservaId: null, estimado: NaN };
  }
  try {
    const { data, error } = await supabase.rpc('ia_reservar_gasto', {
      p_estimado_usd: estimado,
      p_teto_usd: teto,
      p_modelo: params.model,
      p_workspace_id: params.workspaceId ?? null,
      p_validade_s: RESERVA_VALIDADE_S,
    });
    if (error) throw error;
    if (!data) {
      return {
        allowed: false,
        reason: `teto_gasto_excedido (reserva de US$ ${estimado.toFixed(4)} não cabe em US$ ${teto})`,
        reservaId: null,
        estimado,
      };
    }
    return { allowed: true, reservaId: String(data), estimado };
  } catch (err) {
    return {
      allowed: false,
      reason: `teto_gasto_nao_medido: ${err instanceof Error ? err.message : String(err)}`,
      reservaId: null,
      estimado,
    };
  }
}

/**
 * Devolve o espaço da reserva (caminho de falha: nada foi gasto). Nunca lança.
 *
 * O banco só libera reserva VIGENTE. Se a chamada passou da validade, a reserva virou debito estimado
 * e continua contando no teto — quem chama precisa confirmar o custo real com `confirmarGasto`.
 */
export function liberarGasto(supabase: SupabaseClient, reservaId: string | null): Promise<void> {
  if (!reservaId) return Promise.resolve();
  return Promise.resolve(supabase.rpc('ia_liberar_gasto', { p_reserva_id: reservaId }))
    .then(() => undefined)
    .catch((_err: unknown) => {
      void 0; // aviso silenciado no arquivo gerado
    });
}

/**
 * Confirma o custo real da chamada e encerra a reserva: o valor real entra em `usage_records` e a
 * reserva sai. Serve tambem para a reserva vencida (a chamada passou da validade e o gasto aconteceu).
 * Nunca lança: se falhar, a reserva continua segurando o teto (falha fechada) e nada e perdido.
 */
export function confirmarGasto(
  supabase: SupabaseClient,
  reservaId: string | null,
  custoUsd: number,
): Promise<void> {
  if (!reservaId) return Promise.resolve();
  if (!Number.isFinite(custoUsd) || custoUsd < 0) return Promise.resolve();
  return Promise.resolve(
    supabase.rpc('ia_confirmar_gasto', { p_reserva_id: reservaId, p_custo_usd: custoUsd }),
  )
    .then(() => undefined)
    .catch((_err: unknown) => {
      void 0; // aviso silenciado no arquivo gerado
    });
}
