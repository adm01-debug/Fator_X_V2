// Shared types for the LLM Gateway

export interface LLMCallParams {
  model: string;
  messages: Array<{ role: string; content: string }>;
  temperature: number;
  max_tokens: number;
  response_format?: { type: string; json_schema?: Record<string, unknown> };
  /**
   * Tempo máximo da chamada ao provedor, em milissegundos (etapa 037).
   * Sem ele, provedor lento segura a resposta até o limite da edge (150 s) e o cliente
   * fica sem aviso. O teto é por tipo de chamada: texto responde rápido, imagem e voz
   * levam mais.
   */
  timeoutMs?: number;
}

/** Tempo máximo por tipo de chamada (etapa 037). */
export const TETO_POR_TIPO: Record<'texto' | 'imagem' | 'voz', number> = {
  texto: 45_000,
  imagem: 90_000,
  voz: 60_000,
};

/**
 * Descobre o tipo pelo que foi pedido. O pedido de imagem/voz carrega a marca em campos
 * próprios; tudo o mais é texto. Conservador de propósito: na dúvida, o teto menor.
 */
export function tipoDaChamada(params: LLMCallParams): 'texto' | 'imagem' | 'voz' {
  const extra = params as unknown as { modality?: string; type?: string; input_audio?: unknown };
  const marca = `${extra.modality ?? extra.type ?? ''}`.toLowerCase();
  if (marca.includes('image') || marca.includes('imagem')) return 'imagem';
  if (marca.includes('audio') || marca.includes('voz') || marca.includes('voice')) return 'voz';
  return 'texto';
}

export interface LLMResult {
  content: string;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  finish_reason: string;
}
