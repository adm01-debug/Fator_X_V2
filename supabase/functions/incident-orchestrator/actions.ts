/**
 * Executa em sequência as ações de um playbook de incidente.
 *
 * Só devolve `ok: true` para o que de fato foi feito no banco. `notify`,
 * `switch_provider` e `page_oncall` ainda não têm executor: saem como
 * "não executado", para o run não aparecer como sucesso.
 */

export type IncidentAction = {
  type: 'notify' | 'disable_chaos' | 'pause_agent' | 'switch_provider' | 'page_oncall';
  config?: Record<string, unknown>;
};

export type IncidentRunStatus = 'succeeded' | 'failed' | 'partial';

type Resposta = { data: unknown; error: { message: string } | null };

interface Filtro extends PromiseLike<Resposta> {
  eq(coluna: string, valor: unknown): Filtro;
  in(coluna: string, valores: string[]): Filtro;
  select(colunas: string): Filtro;
}

export interface IncidentDb {
  from(tabela: string): { update(patch: Record<string, unknown>): Filtro };
  rpc(funcao: string, args: Record<string, unknown>): PromiseLike<Resposta>;
}

/** Status em que o agente atende fora do estúdio (igual ao agent-invoke). */
const STATUS_NO_AR = ['production', 'monitoring'];

const linhas = (data: unknown): unknown[] => (Array.isArray(data) ? data : []);

async function executar(
  db: IncidentDb,
  workspaceId: string,
  action: IncidentAction,
  podePausar: boolean,
): Promise<Record<string, unknown>> {
  switch (action.type) {
    case 'notify':
      return {
        ok: false,
        error: 'não executado: o playbook não envia notificação',
        message: action.config?.message ?? 'Incident notification',
      };
    case 'disable_chaos': {
      const { data, error } = await db
        .from('chaos_experiments')
        .update({ enabled: false })
        .eq('workspace_id', workspaceId)
        .eq('enabled', true)
        .select('id');
      if (error) throw new Error(error.message);
      return { ok: true, disabled_count: linhas(data).length };
    }
    case 'pause_agent': {
      // Roda com service_role: sem esta trava, qualquer membro rebaixaria agentes alheios.
      if (!podePausar) {
        return {
          ok: false,
          error: 'não executado: pausar agente exige admin do workspace',
          paused_count: 0,
        };
      }
      const agentId = action.config?.agent_id as string | undefined;
      // Não existe status "paused": voltar para `draft` é o que tira o agente do ar.
      let query = db
        .from('agents')
        .update({ status: 'draft' })
        .eq('workspace_id', workspaceId)
        .in('status', STATUS_NO_AR);
      if (agentId) query = query.eq('id', agentId);
      const { data, error } = await query.select('id');
      if (error) throw new Error(error.message);
      const pausados = linhas(data).length;
      if (agentId && pausados === 0) {
        return { ok: false, error: 'agente não encontrado ou fora do ar', paused_count: 0 };
      }
      const ids = linhas(data).map((l) => (l as { id: string }).id);
      return { ok: true, paused_count: pausados, paused_ids: ids };
    }
    case 'switch_provider':
      return {
        ok: false,
        error: 'não executado: a troca de provedor precisa ser feita manualmente',
        requested_provider: action.config?.provider ?? 'fallback',
      };
    case 'page_oncall': {
      const { data, error } = await db.rpc('get_current_oncall', {
        p_workspace_id: workspaceId,
      });
      if (error) throw new Error(error.message);
      return {
        ok: false,
        error: 'não executado: ninguém foi avisado, acione o plantão manualmente',
        on_call: linhas(data),
      };
    }
    default:
      return { ok: false, error: `unknown action type: ${action.type}` };
  }
}

export async function runIncidentActions(
  db: IncidentDb,
  workspaceId: string,
  actions: IncidentAction[],
  podePausar: boolean,
): Promise<{ status: IncidentRunStatus; results: Array<Record<string, unknown>> }> {
  const results: Array<Record<string, unknown>> = [];

  for (const [idx, action] of actions.entries()) {
    const startedAt = new Date().toISOString();
    let outcome: Record<string, unknown>;
    try {
      outcome = await executar(db, workspaceId, action, podePausar);
    } catch (e) {
      outcome = { ok: false, error: String(e) };
    }
    results.push({
      idx,
      type: action.type,
      started_at: startedAt,
      ended_at: new Date().toISOString(),
      ...outcome,
    });
  }

  const falhas = results.filter((r) => !r.ok).length;
  const status: IncidentRunStatus =
    falhas === 0 ? 'succeeded' : falhas === results.length ? 'failed' : 'partial';
  return { status, results };
}
