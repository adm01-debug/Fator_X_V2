/**
 * Id canonico de modelo na UI.
 *
 * O seletor de modelo do agente (`BrainModule`) grava o id de produto — o mesmo de
 * `src/types/agentTypes.ts` (`claude-sonnet-4.6`, `claude-haiku-4.5`). Mas existem dois
 * lugares que produzem o id de API da Anthropic, com hifen e sem versao de produto:
 * `src/data/agentTemplates.ts` (corrigido em 15/12) e o formato que a API aceita
 * (`claude-sonnet-4-6`, `claude-haiku-4-5`, `claude-haiku-4-5-20251001`).
 *
 * Agente salvo com o id de API nao casa com nenhum item do seletor: o grid fica sem
 * selecao e o `aiModel()` do gateway (`supabase/functions/_shared/ai-provider.ts:33-43`)
 * cai no `PRO_HINT` e troca o modelo pedido por DeepSeek sem avisar. Esta funcao fecha
 * essa lacuna na leitura, sem tocar dado no banco.
 */
import type { LLMModel } from '@/types/agentTypes';

/** Id de API -> id de produto. A chave ja vai em minusculas. */
const CANONICO: Record<string, LLMModel> = {
  'claude-opus-4-6': 'claude-opus-4.6',
  'claude-sonnet-4-6': 'claude-sonnet-4.6',
  'claude-haiku-4-5': 'claude-haiku-4.5',
  // versao datada da API Anthropic (haiku 4.5)
  'claude-haiku-4-5-20251001': 'claude-haiku-4.5',
};

/**
 * Devolve o id de produto quando o valor salvo e uma variante conhecida da API;
 * caso contrario devolve o valor como veio (nunca inventar um modelo).
 */
export function modeloCanonico(id?: string | null): string {
  if (!id) return '';
  return CANONICO[id.toLowerCase()] ?? id;
}

/** Id de produto -> id aceito pela API. Desconhecido volta como veio. */
const DA_API: Record<string, string> = {
  'claude-opus-4.6': 'claude-opus-4-6',
  'claude-sonnet-4.6': 'claude-sonnet-4-6',
  'claude-haiku-4.5': 'claude-haiku-4-5',
};

export function modeloDaApi(id?: string | null): string {
  if (!id) return '';
  return DA_API[id.toLowerCase()] ?? id;
}
