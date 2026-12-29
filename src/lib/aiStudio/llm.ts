/** Chamada de texto ao `llm-gateway` usada pelo playground e pela ata do AI Studio. */
import { useState } from 'react';
import { resolveWorkspaceIdAtual } from '@/hooks/useCurrentWorkspace';
import { invokeTracedFunction } from '@/services/llmGatewayService';

/** Modelo padrão da plataforma (`AI_CHAT_MODEL` em `supabase/functions/_shared/ai-provider.ts`). */
export const MODELO_PADRAO = 'deepseek-flash';

export interface RespostaLlm {
  content: string;
  model?: string;
  provider?: string;
  tokens?: { prompt?: number; completion?: number; total?: number };
  cost_usd?: number | null;
  latency_ms?: number;
}

export async function perguntarAoModelo(pedido: {
  prompt: string;
  system?: string;
  model?: string;
  temperature?: number;
  max_tokens?: number;
}): Promise<RespostaLlm> {
  const { prompt, system, model, temperature, max_tokens } = pedido;
  try {
    // Orçamento e chaves do workspace selecionado, não do primeiro em que o usuário está.
    const workspaceId = await resolveWorkspaceIdAtual();
    // Sem a troca automática de modelo do `invokeLLMGateway`: aqui o usuário escolhe.
    const data = await invokeTracedFunction<RespostaLlm>(
      'llm-gateway',
      {
        model: model ?? MODELO_PADRAO,
        messages: [
          ...(system?.trim() ? [{ role: 'system', content: system.trim() }] : []),
          { role: 'user', content: prompt },
        ],
        temperature: temperature ?? 0.7,
        max_tokens: max_tokens ?? 4000,
        ...(workspaceId ? { workspace_id: workspaceId } : {}),
      },
      {
        spanKind: 'llm',
        extractCostUsd: (d) => (d as unknown as RespostaLlm)?.cost_usd ?? undefined,
        extractTokens: (d) => {
          const t = (d as unknown as RespostaLlm)?.tokens;
          return t ? { input: t.prompt, output: t.completion } : undefined;
        },
      },
    );
    if (!data?.content) throw new Error('O modelo não devolveu texto.');
    return data;
  } catch (err) {
    // O motivo (guardrail, orçamento, saldo) vem no corpo, não na mensagem do client.
    const corpo = (await (err as { context?: Response }).context?.json?.().catch(() => null)) as {
      error?: unknown;
    } | null;
    if (typeof corpo?.error === 'string') throw new Error(corpo.error);
    throw err;
  }
}

/** Estado de uma pergunta em andamento: resposta, carregando e motivo da falha. */
export function usePerguntaLlm() {
  const [estado, setEstado] = useState<{
    data: RespostaLlm | null;
    loading: boolean;
    erro: string | null;
  }>({ data: null, loading: false, erro: null });

  const perguntar = async (pedido: Parameters<typeof perguntarAoModelo>[0]) => {
    setEstado({ data: null, loading: true, erro: null });
    try {
      setEstado({ data: await perguntarAoModelo(pedido), loading: false, erro: null });
    } catch (e) {
      const erro = e instanceof Error ? e.message : 'Erro desconhecido';
      setEstado({ data: null, loading: false, erro });
    }
  };

  return { ...estado, perguntar };
}
