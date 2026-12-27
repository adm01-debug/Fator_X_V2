import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { fetchWithTimeout, requireEnv } from '../_shared/mod.ts';
import { perguntarAoAgente } from '../agent-invoke/servico.ts';

export interface EndpointDeWebhook {
  id: string;
  workspace_id: string;
  target_type: string | null;
  target_id: string | null;
  target_config?: Record<string, unknown> | null;
  created_by?: string | null;
}

export type Despacho =
  /** O endpoint não tem alvo que esta porta saiba acionar: o evento fica só registrado. */
  | { status: 'received'; erro: null; saida: null }
  | { status: 'processed'; erro: null; saida: unknown }
  | { status: 'failed'; erro: string; saida: null };

const falhou = (erro: string): Despacho => ({ status: 'failed', erro, saida: null });

/** Texto que o agente recebe: a instrução do endpoint e o evento, sem deixar um corpo enorme passar. */
function mensagemParaOAgente(alvo: EndpointDeWebhook, corpo: unknown): string {
  const instrucao = String(alvo.target_config?.prompt ?? alvo.target_config?.task ?? '').trim();
  return `${instrucao || 'Trate este evento recebido por webhook.'}\n\nEvento:\n${JSON.stringify(corpo).slice(0, 8_000)}`;
}

/** Quem o endpoint aciona. Tem alvo que esta porta executa? */
export const temAlvo = (alvo: EndpointDeWebhook): boolean =>
  !!alvo.target_id && (alvo.target_type === 'agent' || alvo.target_type === 'workflow');

/**
 * Entrega o evento ao alvo do endpoint, dentro do workspace DO ENDPOINT. `edge_function` e `custom`
 * não são acionados: um corpo escrito por terceiro chegaria a uma edge com a chave de serviço.
 */
export async function despachar(
  admin: SupabaseClient,
  alvo: EndpointDeWebhook,
  corpo: unknown,
): Promise<Despacho> {
  if (!temAlvo(alvo)) return { status: 'received', erro: null, saida: null };
  try {
    if (alvo.target_type === 'agent') {
      const lido = await perguntarAoAgente(admin, {
        agentId: alvo.target_id as string,
        workspaceId: alvo.workspace_id,
        caller: 'webhook-receiver',
        onBehalfOf: alvo.created_by,
        mensagem: mensagemParaOAgente(alvo, corpo),
      });
      return lido.ok
        ? { status: 'processed', erro: null, saida: { answer: lido.resposta } }
        : falhou(lido.erro);
    }
    const resp = await fetchWithTimeout(
      `${requireEnv('SUPABASE_URL')}/functions/v1/agent-workflow-runner`,
      {
        // O runner executa todos os nós antes de responder.
        timeoutMs: 120_000,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${requireEnv('SUPABASE_SERVICE_ROLE_KEY')}`,
        },
        body: JSON.stringify({
          workflow_id: alvo.target_id,
          workspace_id: alvo.workspace_id,
          input: corpo,
        }),
      },
    );
    if (resp.status === 404) return falhou('Workflow de agente não encontrado neste workspace');
    if (!resp.ok) return falhou(`O workflow respondeu ${resp.status}`);
    return { status: 'processed', erro: null, saida: await resp.json().catch(() => null) };
  } catch (e) {
    return falhou(e instanceof Error ? e.message : String(e));
  }
}
