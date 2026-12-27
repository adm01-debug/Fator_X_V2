/** Function calling: do contrato do gateway (`tools`, `tool_choice`) para cada provedor, e de volta. */
import type { ChamadaDeFerramenta, LLMCallParams } from './types.ts';

/** Campos no formato OpenAI, aceito também por DeepSeek, OpenRouter, Google e HuggingFace. */
export function ferramentasOpenAI(
  params: Pick<LLMCallParams, 'tools' | 'tool_choice'>,
): Record<string, unknown> {
  if (!params.tools?.length) return {};
  return {
    tools: params.tools.map((t) => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters ?? { type: 'object', properties: {} },
      },
    })),
    ...(params.tool_choice ? { tool_choice: params.tool_choice } : {}),
  };
}

/** Campos no formato da Anthropic, onde "obrigatório" se chama `any`. */
export function ferramentasAnthropic(
  params: Pick<LLMCallParams, 'tools' | 'tool_choice'>,
): Record<string, unknown> {
  if (!params.tools?.length) return {};
  return {
    tools: params.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters ?? { type: 'object', properties: {} },
    })),
    ...(params.tool_choice
      ? { tool_choice: { type: params.tool_choice === 'required' ? 'any' : params.tool_choice } }
      : {}),
  };
}

interface BlocoAnthropic {
  type?: string;
  id?: string;
  name?: string;
  input?: unknown;
}

/** Blocos `tool_use` da Anthropic no formato OpenAI, que é o que o gateway devolve. */
export function chamadasDaAnthropic(
  blocos: BlocoAnthropic[] | undefined,
): ChamadaDeFerramenta[] | undefined {
  const chamadas = (blocos ?? [])
    .filter((b) => b.type === 'tool_use' && !!b.name)
    .map((b) => ({
      id: b.id ?? '',
      type: 'function' as const,
      function: { name: b.name as string, arguments: JSON.stringify(b.input ?? {}) },
    }));
  return chamadas.length > 0 ? chamadas : undefined;
}

interface PedacoDeChamada {
  index?: number;
  id?: string;
  function?: { name?: string; arguments?: string };
}

/** Junta os pedaços de `tool_calls` do stream: o nome vem no primeiro, os argumentos aos poucos. */
export function criarAcumuladorDeChamadas(): {
  push: (pedacos: PedacoDeChamada[]) => void;
  fim: () => ChamadaDeFerramenta[] | undefined;
} {
  const porIndice = new Map<number, ChamadaDeFerramenta>();
  return {
    push(pedacos) {
      for (const p of pedacos) {
        const i = p.index ?? 0;
        const atual = porIndice.get(i) ?? {
          id: '',
          type: 'function' as const,
          function: { name: '', arguments: '' },
        };
        atual.id ||= p.id ?? '';
        atual.function.name ||= p.function?.name ?? '';
        atual.function.arguments += p.function?.arguments ?? '';
        porIndice.set(i, atual);
      }
    },
    fim: () => (porIndice.size > 0 ? [...porIndice.values()] : undefined),
  };
}
