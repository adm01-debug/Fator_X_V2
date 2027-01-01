// E473: o modelo escolhido é o modelo executado e o que fica registrado.
//
// Fica fora do index.ts porque o index sobe o servidor no import; assim o teste exercita
// exatamente a função que o handler usa para percorrer a cadeia de provedores.
//
// Contrato: cada elo da cadeia carrega o SEU modelo (`opt.model`); `montarCallParams`
// substitui o modelo pedido pelo do elo, então o que vai ao provedor é `opt.model`.
// O retorno devolve `model: opt.model` — o mesmo id que a resposta, o trace e o uso gravam.

import {
  callAnthropic,
  callHuggingFace,
  callLovable,
  callOpenAICompatible,
  callOpenRouter,
} from './providers.ts';
import type { LLMCallParams, LLMResult, ProviderOption } from './types.ts';
import { montarCallParams } from './mensagensSeguras.ts';

export type ProvedorDoModelo = (opt: ProviderOption, params: LLMCallParams, supabaseUrl: string) => Promise<LLMResult>;

/**
 * Chama o provedor que está na cadeia, exatamente com o modelo daquele elo.
 * O `montarCallParams` já troca o `callParams.model` (pedido) pelo `opt.model` do elo;
 * os provedores que às vezes ignoram esse campo são normalizados aqui, para que o
 * modelo que a resposta e o registro mostram seja o mesmo que foi enviado.
 */
function provedorDe(opt: ProviderOption): ProvedorDoModelo {
  if (opt.provider === 'huggingface') return (p, k) => callHuggingFace(p, k);
  if (opt.provider === 'lovable') return (p, k) => callLovable(p, k);
  if (opt.provider === 'openrouter') return (p, k, u) => callOpenRouter(p, k, u);
  if (opt.provider === 'anthropic') return (p, k) => callAnthropic(p, k);
  return (p, k) => callOpenAICompatible(p, k, opt.provider);
}

/**
 * Percorre a cadeia na ordem. Devolve o elo que respondeu com o modelo que de fato foi
 * ao provedor (`model` = `opt.model`), para a resposta, o trace e o uso gravarem esse id.
 */
export async function callWithFallback(
  chain: ProviderOption[],
  callParams: LLMCallParams,
  supabaseUrl: string,
  deps: {
    chamar?: ProvedorDoModelo;
    breaker?: (provider: string) => { canRequest: () => boolean; recordSuccess: () => void; recordFailure: (e: unknown) => void };
    montarParams?: typeof montarCallParams;
  } = {},
): Promise<{
  result: LLMResult;
  provider: string;
  model: string;
  attempt: number;
  errors: string[];
}> {
  const errors: string[] = [];
  const chamador = deps.chamar ?? ((opt, params, url) => provedorDe(opt)(params, url));
  const montar = deps.montarParams ?? montarCallParams;

  for (let i = 0; i < chain.length; i++) {
    const opt = chain[i];
    const breaker = deps.breaker ? deps.breaker(opt.provider) : getBreaker(`llm:${opt.provider}`);
    if (!breaker.canRequest()) {
      const msg = `[${opt.provider}/${opt.model}] circuit_open`;
      errors.push(msg);
      console.warn(`Fallback attempt ${i + 1} skipped (circuit open):`, opt.provider);
      continue;
    }
    try {
      const params = montar(callParams, opt);
      const result = await chamador(opt, params, supabaseUrl);

      breaker.recordSuccess();
      if (!deps.breaker) drainBreakerTransition(breaker, { function: 'llm-gateway' });
      return { result, provider: opt.provider, model: opt.model, attempt: i + 1, errors };
    } catch (err) {
      breaker.recordFailure(err);
      if (!deps.breaker) drainBreakerTransition(breaker, { function: 'llm-gateway' });
      const errMsg = `[${opt.provider}/${opt.model}] ${err instanceof Error ? err.message : 'Unknown error'}`;
      errors.push(errMsg);
      console.error(`Fallback attempt ${i + 1} failed:`, errMsg);
      // Continue to next provider
    }
  }
  throw new Error(`Todos os ${chain.length} provedores falharam: ${errors.join(' | ')}`);
}

