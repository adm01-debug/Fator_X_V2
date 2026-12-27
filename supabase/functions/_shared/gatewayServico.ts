/**
 * Identidade de serviço no `llm-gateway`: quem chama sem usuário logado (bot do Slack, agendador,
 * cadência, fila) e como o gateway confere essa chamada.
 *
 * O gateway só entendia JWT de pessoa, então toda chamada entre servidores voltava 401. As regras da
 * chamada de serviço ficam aqui, juntas, porque a `service_role` ignora a RLS:
 *
 * - vale só a chave exata do projeto, comparada em tempo constante;
 * - nunca a partir de um navegador (`Origin`/`Sec-Fetch-Site`): a chave ali seria chave vazada;
 * - `workspace_id` explícito e existente: não há workspace padrão para uma chamada sem dono;
 * - `on_behalf_of` é opcional e tem de participar do workspace; sem ele, uso e trace saem sem usuário.
 */
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { validateWorkspaceMembership } from './auth.ts';
import { fetchWithTimeout } from './retry.ts';
import { constantTimeEqual } from './security.ts';

/** A chamada traz a `service_role` do próprio projeto. */
export function ehChamadaDeServico(req: Request): boolean {
  const chave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  return !!chave && !!token && constantTimeEqual(token, chave);
}

export interface PedidoDeServico {
  workspace_id?: string;
  on_behalf_of?: string;
}

export type IdentidadeDeServico =
  | { ok: true; workspaceId: string; userId: string | null; supabase: SupabaseClient }
  | { ok: false; status: 400 | 403 | 503; error: string };

/** GUARD: confere a chamada de serviço. Chame só depois de `ehChamadaDeServico`. */
export async function identificarServico(
  req: Request,
  pedido: PedidoDeServico,
): Promise<IdentidadeDeServico> {
  if (req.headers.has('origin') || req.headers.has('sec-fetch-site')) {
    return { ok: false, status: 403, error: 'Chamada de serviço não pode vir de navegador' };
  }
  if (!pedido.workspace_id) {
    return { ok: false, status: 400, error: 'Chamada de serviço exige workspace_id' };
  }
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  );
  const { data: workspace, error } = await supabase
    .from('workspaces')
    .select('id')
    .eq('id', pedido.workspace_id)
    .maybeSingle();
  if (error) {
    console.error('[gatewayServico] workspace não conferido:', error.message);
    return { ok: false, status: 503, error: 'Workspace não pôde ser conferido' };
  }
  if (!workspace) return { ok: false, status: 403, error: 'Workspace inexistente' };

  const userId = pedido.on_behalf_of ?? null;
  if (userId && !(await validateWorkspaceMembership(supabase, userId, pedido.workspace_id))) {
    return { ok: false, status: 403, error: 'on_behalf_of não participa do workspace' };
  }
  return { ok: true, workspaceId: pedido.workspace_id, userId, supabase };
}

export interface ChamadaAoGateway {
  /** Workspace dono do trabalho, lido do registro no servidor; nunca o do corpo do cliente. */
  workspaceId: string;
  /** Nome da edge que chama, para o relatório de custo por origem. */
  caller: string;
  /** Usuário em nome de quem roda, já conferido por quem chama. */
  onBehalfOf?: string | null;
  corpo: { model: string; messages: Array<{ role: string; content: string }> } & Record<
    string,
    unknown
  >;
  timeoutMs?: number;
}

/** Chama o `llm-gateway` como serviço. Devolve a resposta crua: 402/403/429 são de quem chama tratar. */
export function chamarGatewayComoServico(chamada: ChamadaAoGateway): Promise<Response> {
  const chave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  return fetchWithTimeout(`${Deno.env.get('SUPABASE_URL')}/functions/v1/llm-gateway`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${chave}`,
      apikey: chave,
      'x-caller-function': chamada.caller,
    },
    body: JSON.stringify({
      ...chamada.corpo,
      workspace_id: chamada.workspaceId,
      ...(chamada.onBehalfOf ? { on_behalf_of: chamada.onBehalfOf } : {}),
    }),
    timeoutMs: chamada.timeoutMs ?? 60_000,
  });
}
