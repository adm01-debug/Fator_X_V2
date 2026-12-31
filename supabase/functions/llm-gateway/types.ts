// Shared types for the LLM Gateway

/** Ferramenta no formato do contrato v2 (nome, descri??o e JSON Schema dos par?metros). */
export interface LLMToolDefinition {
  name: string;
  description?: string;
  parameters?: Record<string, unknown>;
}

/** Chamada de ferramenta pedida pelo modelo, no formato aberto OpenAI. */
export interface LLMToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface LLMCallParams {
  model: string;
  messages: Array<{
    role: string;
    content: string;
    name?: string;
    tool_call_id?: string;
    tool_calls?: LLMToolCall[];
  }>;
  temperature: number;
  max_tokens: number;
  response_format?: { type: string; json_schema?: Record<string, unknown> };
  tools?: LLMToolDefinition[];
  tool_choice?: 'auto' | 'none' | 'required';
}

export interface LLMResult {
  content: string;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  finish_reason: string;
  /** Presente quando o provedor pede ferramenta: o chamador executa e devolve em `role: 'tool'`. */
  tool_calls?: LLMToolCall[];
}

export interface ProviderOption {
  apiKey: string;
  provider: string;
  model: string;
  priority: number;
}
