// Shared types for the LLM Gateway

export interface LLMCallParams {
  model: string;
  messages: Array<{ role: string; content: string }>;
  temperature: number;
  max_tokens: number;
  response_format?: { type: string; json_schema?: Record<string, unknown> };
  tools?: Ferramenta[];
  tool_choice?: 'auto' | 'none' | 'required';
}

export interface Ferramenta {
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
}

/** Pedido de ferramenta do modelo, no formato OpenAI. `arguments` é JSON em texto. */
export interface ChamadaDeFerramenta {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface LLMResult {
  content: string;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  finish_reason: string;
  tool_calls?: ChamadaDeFerramenta[];
  /** Modelo que respondeu, quando o provedor trocou o pedido por conta própria. */
  model?: string;
}
