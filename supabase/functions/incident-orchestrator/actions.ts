/**
 * Executa em sequência as ações de um playbook de incidente.
 *
 * Só devolve `ok: true` para o que de fato foi feito. `notify` cria o alerta do sino
 * e publica nas rotas do Slack; `page_oncall` só conta como acionado quando a DM ao
 * plantonista sai. `switch_provider` não tem executor: sai como "não executado",
 * para o run não aparecer como sucesso. `pause_agent` e `disable_chaos` mexem no que
 * é dos outros com service_role, então só rodam para admin do workspace.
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
  from(tabela: string): {
    update(patch: Record<string, unknown>): Filtro;
    insert(linha: Record<string, unknown>): PromiseLike<Resposta>;
    select(colunas: string): Filtro;
  };
  rpc(funcao: string, args: Record<string, unknown>): PromiseLike<Resposta>;
}

/** Status em que o agente atende fora do estúdio (igual ao agent-invoke). */
const STATUS_NO_AR = ['production', 'monitoring'];

const linhas = (data: unknown): unknown[] => (Array.isArray(data) ? data : []);

const PESO = { info: 0, warning: 1, error: 2, critical: 3 } as const;
/** Categorias de `slack_channel_routes` que recebem incidente. */
const CATEGORIAS_SLACK = ['agent_failure', 'system_error', 'custom'];

/** `alerts.severity` só aceita info, warning e critical. */
const severidade = (valor: unknown): 'info' | 'warning' | 'critical' =>
  valor === 'critical' || valor === 'high' ? 'critical' : valor === 'info' ? 'info' : 'warning';

// Sem `_shared/slack.ts`: ele importa por URL do Deno e o teste roda este módulo no Node.
const tokenSlack = (): string | undefined =>
  (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get(
    'SLACK_BOT_TOKEN',
  );

async function slack(
  token: string,
  metodo: string,
  params: Record<string, string>,
): Promise<{ ok: boolean; error?: string; user?: { id: string } }> {
  const res = await fetch(`https://slack.com/api/${metodo}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(10_000),
  });
  return await res.json();
}

/** Alerta aberto aparece no sino de notificações de quem é do workspace. */
async function alertar(
  db: IncidentDb,
  workspaceId: string,
  title: string,
  message: string,
  severity: string,
): Promise<void> {
  const { error } = await db
    .from('alerts')
    .insert({ workspace_id: workspaceId, title, message, severity });
  if (error) throw new Error(error.message);
}

async function avisarCanais(
  db: IncidentDb,
  workspaceId: string,
  texto: string,
  severity: keyof typeof PESO,
): Promise<{ enviados: number; falhas: string[]; motivo?: string }> {
  const token = tokenSlack();
  if (!token) return { enviados: 0, falhas: [], motivo: 'Slack não configurado' };
  const { data, error } = await db
    .from('slack_channel_routes')
    .select('channel_id, min_severity')
    .eq('workspace_id', workspaceId)
    .eq('enabled', true)
    .in('category', CATEGORIAS_SLACK);
  if (error) throw new Error(error.message);

  const canais = (linhas(data) as Array<{ channel_id: string | null; min_severity?: string }>)
    .filter((r) => PESO[severity] >= (PESO[r.min_severity as keyof typeof PESO] ?? PESO.warning))
    .flatMap((r) => (r.channel_id ? [r.channel_id] : []));
  if (canais.length === 0) {
    return { enviados: 0, falhas: [], motivo: 'nenhuma rota de Slack para incidentes' };
  }

  let enviados = 0;
  const falhas: string[] = [];
  for (const channel of new Set(canais)) {
    try {
      const r = await slack(token, 'chat.postMessage', { channel, text: texto });
      if (r.ok) enviados++;
      else falhas.push(`${channel}: ${r.error}`);
    } catch (e) {
      falhas.push(`${channel}: ${String(e)}`);
    }
  }
  return { enviados, falhas };
}

type Plantonista = { user_name?: string; escalation_order: number; ends_at: string };

/** DM no Slack pelo e-mail do plantonista. Devolve o motivo quando não sai. */
async function chamarPlantonista(
  db: IncidentDb,
  workspaceId: string,
  plantonista: Plantonista,
  texto: string,
): Promise<string | null> {
  const token = tokenSlack();
  if (!token) return 'Slack não configurado';
  // A RPC não devolve o e-mail ao service_role: vem da tabela isolada, pelo turno.
  const turnos = await db
    .from('oncall_schedule')
    .select('id')
    .eq('workspace_id', workspaceId)
    .eq('escalation_order', plantonista.escalation_order)
    .eq('ends_at', plantonista.ends_at);
  if (turnos.error) throw new Error(turnos.error.message);
  const emails = await db
    .from('oncall_schedule_emails')
    .select('user_email')
    .in(
      'schedule_id',
      (linhas(turnos.data) as Array<{ id: string }>).map((t) => t.id),
    );
  if (emails.error) throw new Error(emails.error.message);
  const email = (linhas(emails.data) as Array<{ user_email?: string }>)[0]?.user_email;
  if (!email) return 'plantonista sem e-mail cadastrado';

  const achado = await slack(token, 'users.lookupByEmail', { email });
  if (!achado.ok || !achado.user) return `plantonista não encontrado no Slack (${achado.error})`;
  const envio = await slack(token, 'chat.postMessage', { channel: achado.user.id, text: texto });
  return envio.ok ? null : `o Slack recusou a mensagem (${envio.error})`;
}

async function executar(
  db: IncidentDb,
  workspaceId: string,
  action: IncidentAction,
  ehAdmin: boolean,
): Promise<Record<string, unknown>> {
  switch (action.type) {
    case 'notify': {
      const message = String(action.config?.message ?? 'Notificação de incidente').slice(0, 2000);
      const severity = severidade(action.config?.severity);
      await alertar(db, workspaceId, 'Incidente', message, severity);
      const canais = await avisarCanais(db, workspaceId, `Incidente: ${message}`, severity);
      const delivered = ['in_app', ...(canais.enviados > 0 ? ['slack'] : [])];
      if (canais.falhas.length > 0) {
        return {
          ok: false,
          error: `alerta criado no sino, mas o Slack falhou: ${canais.falhas.join('; ')}`,
          delivered,
          message,
        };
      }
      return { ok: true, delivered, slack: canais.motivo, message };
    }
    case 'disable_chaos': {
      // A RLS só deixa o dono ou o admin alterar um experimento; aqui vale o admin.
      if (!ehAdmin) {
        return {
          ok: false,
          error: 'não executado: desativar chaos exige admin do workspace',
          disabled_count: 0,
        };
      }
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
      if (!ehAdmin) {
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
      const plantao = linhas(data) as Plantonista[];
      if (plantao.length === 0) {
        return { ok: false, error: 'não executado: não há ninguém de plantão agora', on_call: [] };
      }
      const nome = plantao[0].user_name ?? 'responsável';
      const message = String(action.config?.message ?? 'Incidente em andamento').slice(0, 2000);
      await alertar(db, workspaceId, `Plantão: ${nome}`, message, 'critical');
      const motivo = await chamarPlantonista(
        db,
        workspaceId,
        plantao[0],
        `Plantão acionado: ${message}`,
      );
      if (motivo) {
        return {
          ok: false,
          error: `${motivo}: só o alerta no sino foi criado, acione o plantão manualmente`,
          on_call: plantao,
        };
      }
      return { ok: true, delivered: ['in_app', 'slack_dm'], on_call: plantao };
    }
    default:
      return { ok: false, error: `unknown action type: ${action.type}` };
  }
}

export async function runIncidentActions(
  db: IncidentDb,
  workspaceId: string,
  actions: IncidentAction[],
  ehAdmin: boolean,
): Promise<{ status: IncidentRunStatus; results: Array<Record<string, unknown>> }> {
  const results: Array<Record<string, unknown>> = [];

  for (const [idx, action] of actions.entries()) {
    const startedAt = new Date().toISOString();
    let outcome: Record<string, unknown>;
    try {
      outcome = await executar(db, workspaceId, action, ehAdmin);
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
