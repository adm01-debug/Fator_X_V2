/**
 * Ferramentas que os modelos de agente (`agent_templates`) já declaravam e não existiam no runtime:
 * BI Analyst (`datahub_query`, `sql_generation`, `charting`), Strategist (`oracle_council`), SecOps
 * (`audit_log`, `security_scan`, `lgpd_check`) e Observability (`metrics`, `cost_tracker`,
 * `nexus_tracer`). Todas leem com o cliente do usuário: a RLS decide o que ele alcança.
 */
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

interface Parametro {
  type: string;
  description: string;
  required?: boolean;
}

export interface FerramentaDeNegocio {
  name: string;
  description: string;
  parameters: Record<string, Parametro>;
  execute: (params: Record<string, unknown>) => Promise<string>;
}

export interface ContextoDeNegocio {
  supabase: SupabaseClient;
  workspaceId: string | null;
  /** POST autenticado como o usuário em outra edge deste projeto. */
  chamarEdge: (nome: string, corpo: Record<string, unknown>, prazoMs?: number) => Promise<Response>;
}

type Linha = Record<string, unknown>;

const MAX_LINHAS = 1000;
const UM_DIA_MS = 86_400_000;

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const numero = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Início da janela pedida em dias (padrão 7, até 90). */
function desde(dias: unknown): string {
  const n = Math.min(90, Math.max(1, Math.round(numero(dias) || 7)));
  return new Date(Date.now() - n * UM_DIA_MS).toISOString();
}

function contarPor<T>(linhas: T[], chave: (l: T) => unknown): Record<string, number> {
  const total: Record<string, number> = {};
  for (const linha of linhas) {
    const k = String(chave(linha) ?? 'sem valor');
    total[k] = (total[k] ?? 0) + 1;
  }
  return total;
}

export function percentil95(valores: number[]): number | null {
  if (valores.length === 0) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  return ordenados[Math.ceil(ordenados.length * 0.95) - 1];
}

/** Bloco que a tela desenha como gráfico (`src/lib/a2ui.ts`). */
export function blocoDeGrafico(titulo: string, series: unknown, unidade?: string): string {
  const pontos = (Array.isArray(series) ? series : [])
    .map((p) => p as { label?: unknown; value?: unknown })
    .filter((p) => texto(p.label) && Number.isFinite(Number(p.value)))
    .slice(0, 30)
    .map((p) => ({ label: texto(p.label), value: Number(p.value) }));
  if (pontos.length === 0) throw new Error('series precisa de itens { label, value } com número');
  const widget = {
    type: 'chart',
    title: titulo,
    data: { series: pontos, ...(unidade ? { unit: unidade } : {}) },
  };
  return `\`\`\`a2ui\n${JSON.stringify(widget)}\n\`\`\``;
}

export function ferramentasDeNegocio(ctx: ContextoDeNegocio): FerramentaDeNegocio[] {
  const abrir = (tabela: string, colunas: string, workspaceId: string) =>
    ctx.supabase.from(tabela).select<string, Linha>(colunas).eq('workspace_id', workspaceId);
  type Consulta = ReturnType<typeof abrir>;
  /** Consulta limitada ao workspace da execução. Erro do banco vira falha da ferramenta, não lista vazia. */
  const ler = async (
    tabela: string,
    colunas: string,
    filtrar: (q: Consulta) => Consulta | ReturnType<Consulta['limit']>,
  ): Promise<Linha[]> => {
    if (!ctx.workspaceId) throw new Error('execução sem workspace');
    const { data, error } = await filtrar(abrir(tabela, colunas, ctx.workspaceId));
    if (error) throw new Error(error.message);
    return data ?? [];
  };
  const corpoDe = async (resp: Response): Promise<Record<string, unknown>> => {
    const corpo = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok) throw new Error(texto(corpo.error) || `respondeu ${resp.status}`);
    return corpo;
  };
  const DIAS: Parametro = { type: 'number', description: 'Period in days, 1 to 90. Default 7' };

  return [
    {
      name: 'datahub_query',
      description:
        'List real records of a business entity from the DataHub, with optional text search. Use it before stating any number about the business.',
      parameters: {
        entity: {
          type: 'string',
          description: 'empresa, contato, cooperativa, produto or conversa_whatsapp',
          required: true,
        },
        search: { type: 'string', description: 'Text to search for' },
        limit: { type: 'number', description: 'How many records, up to 25. Default 10' },
      },
      execute: async (p) => {
        const corpo = await corpoDe(
          await ctx.chamarEdge('datahub-query', {
            action: 'query_entity',
            entity: p.entity,
            search: p.search,
            page_size: Math.min(25, Math.max(1, numero(p.limit) || 10)),
          }),
        );
        return JSON.stringify({ total: corpo.total ?? null, data: corpo.data ?? [] });
      },
    },
    {
      name: 'sql_generation',
      description:
        'Write a read-only SQL query for a business question. It only returns the SQL for review: nothing is executed.',
      parameters: {
        question: { type: 'string', description: 'Business question', required: true },
      },
      execute: async (p) => {
        const corpo = await corpoDe(
          await ctx.chamarEdge('datahub-query', {
            action: 'natural_language_query',
            question: p.question,
            connection_id: 'bancodadosclientes',
          }),
        );
        return JSON.stringify({ sql: corpo.sql, executed: false });
      },
    },
    {
      name: 'charting',
      description:
        'Turn numbers you already obtained into a bar chart. Copy the returned block unchanged into the Final Answer.',
      parameters: {
        title: { type: 'string', description: 'Chart title', required: true },
        series: {
          type: 'array',
          description: 'Items like {"label":"Jan","value":10}',
          required: true,
        },
        unit: { type: 'string', description: 'Unit shown after each value' },
      },
      execute: (p) =>
        Promise.resolve(
          blocoDeGrafico(texto(p.title) || 'Gráfico', p.series, texto(p.unit) || undefined),
        ),
    },
    {
      name: 'oracle_council',
      description:
        'Ask the Oracle council: several advisors answer, review each other and a chairman synthesizes. Slow and expensive: use it once, for a real strategic decision.',
      parameters: {
        question: { type: 'string', description: 'The decision to be evaluated', required: true },
        mode: { type: 'string', description: 'council, advisor or validator. Default advisor' },
      },
      execute: async (p) => {
        const modo = ['council', 'advisor', 'validator'].includes(texto(p.mode))
          ? texto(p.mode)
          : 'advisor';
        const corpo = await corpoDe(
          await ctx.chamarEdge(
            'oracle-council',
            {
              query: p.question,
              mode: modo,
              members: [
                { model: 'deepseek-flash', persona: 'Analista financeiro da operação de brindes' },
                { model: 'deepseek-flash', persona: 'Especialista em vendas B2B' },
                { model: 'deepseek-flash', persona: 'Crítico que procura riscos e furos' },
              ],
              enable_peer_review: true,
            },
            110_000,
          ),
        );
        return JSON.stringify({
          answer: corpo.final_response,
          // `null` = a revisão não mediu; não é consenso baixo.
          consensus_degree: corpo.consensus_degree ?? null,
        });
      },
    },
    {
      name: 'audit_log',
      description: 'Read the audit trail of the workspace: who did what, and when.',
      parameters: {
        days: DIAS,
        event_type: { type: 'string', description: 'Filter by exact event type' },
      },
      execute: async (p) => {
        const linhas = await ler(
          'audit_events',
          'event_type, action, resource_type, resource_id, user_id, created_at',
          (q) => {
            const noPeriodo = q.gte('created_at', desde(p.days));
            const tipo = texto(p.event_type);
            return (tipo ? noPeriodo.eq('event_type', tipo) : noPeriodo)
              .order('created_at', { ascending: false })
              .limit(MAX_LINHAS);
          },
        );
        return JSON.stringify({
          total: linhas.length,
          truncated: linhas.length === MAX_LINHAS,
          by_event: contarPor(linhas, (l) => l.event_type),
          latest: linhas.slice(0, 15),
        });
      },
    },
    {
      name: 'security_scan',
      description:
        'Open security findings of the workspace: known vulnerabilities in packages and unresolved security alerts.',
      parameters: {},
      execute: async () => {
        const [vulnerabilidades, alertas] = await Promise.all([
          ler(
            'vulnerability_findings',
            'cve_id, package_name, package_version, fixed_version, severity, status, sla_deadline',
            (q) => q.is('resolved_at', null).limit(MAX_LINHAS),
          ),
          ler('security_alerts', 'message, severity, category, created_at', (q) =>
            q.eq('is_resolved', false).order('created_at', { ascending: false }).limit(MAX_LINHAS),
          ),
        ]);
        const agora = new Date().toISOString();
        return JSON.stringify({
          vulnerabilities_open: vulnerabilidades.length,
          vulnerabilities_by_severity: contarPor(vulnerabilidades, (v) => v.severity),
          vulnerabilities_past_deadline: vulnerabilidades.filter(
            (v) => texto(v.sla_deadline) !== '' && texto(v.sla_deadline) < agora,
          ).length,
          vulnerabilities_sample: vulnerabilidades.slice(0, 10),
          alerts_open: alertas.length,
          alerts_by_severity: contarPor(alertas, (a) => a.severity),
          alerts_latest: alertas.slice(0, 10),
        });
      },
    },
    {
      name: 'lgpd_check',
      description:
        'LGPD status of the workspace: data subject requests, the ones past the legal deadline, and consents.',
      parameters: {},
      execute: async () => {
        // Só contagem e prazo: a descrição do pedido e os dados do titular não vão para o modelo.
        const [pedidos, consentimentos] = await Promise.all([
          ler('data_subject_requests', 'id, request_type, status, deadline_at, responded_at', (q) =>
            q.order('deadline_at', { ascending: true }).limit(MAX_LINHAS),
          ),
          ler('consent_records', 'granted, revoked_at, purpose', (q) => q.limit(MAX_LINHAS)),
        ]);
        const abertos = pedidos.filter((d) => !d.responded_at);
        const agora = new Date().toISOString();
        const vencidos = abertos.filter(
          (d) => texto(d.deadline_at) !== '' && texto(d.deadline_at) < agora,
        );
        return JSON.stringify({
          requests_total: pedidos.length,
          requests_open: abertos.length,
          requests_overdue: vencidos.length,
          overdue: vencidos.slice(0, 10).map((d) => ({
            id: d.id,
            type: d.request_type,
            deadline_at: d.deadline_at,
          })),
          consents_active: consentimentos.filter((c) => c.granted && !c.revoked_at).length,
          consents_revoked: consentimentos.filter((c) => c.revoked_at).length,
        });
      },
    },
    {
      name: 'cost_tracker',
      description: 'AI cost and tokens of the workspace in the period, by model, caller and agent.',
      parameters: { days: DIAS },
      execute: async (p) => {
        const linhas = await ler('usage_records', 'agent_id, tokens, cost_usd, metadata', (q) =>
          q
            .gte('created_at', desde(p.days))
            .order('created_at', { ascending: false })
            .limit(MAX_LINHAS),
        );
        const custoPor = (chave: (l: Linha) => unknown) => {
          const soma: Record<string, number> = {};
          for (const l of linhas) {
            const k = String(chave(l) ?? 'sem agente');
            soma[k] = (soma[k] ?? 0) + numero(l.cost_usd);
          }
          return soma;
        };
        const meta = (l: Linha) => (l.metadata ?? {}) as Record<string, unknown>;
        return JSON.stringify({
          calls: linhas.length,
          truncated: linhas.length === MAX_LINHAS,
          tokens: linhas.reduce((s, l) => s + numero(l.tokens), 0),
          cost_usd: linhas.reduce((s, l) => s + numero(l.cost_usd), 0),
          calls_without_known_price: linhas.filter(
            (l) => l.cost_usd === null || meta(l).sem_preco === true,
          ).length,
          cost_usd_by_model: custoPor((l) => meta(l).model),
          cost_usd_by_caller: custoPor((l) => meta(l).caller),
          cost_usd_by_agent: custoPor((l) => l.agent_id),
        });
      },
    },
    {
      name: 'metrics',
      description:
        'Reliability of the agents in the period: calls, errors, blocks and latency (p95) by agent.',
      parameters: { days: DIAS },
      execute: async (p) => {
        const linhas = await ler('agent_traces', 'agent_id, event, level, latency_ms', (q) =>
          q
            .gte('created_at', desde(p.days))
            .order('created_at', { ascending: false })
            .limit(MAX_LINHAS),
        );
        const porAgente = new Map<string, Linha[]>();
        for (const l of linhas) {
          const k = String(l.agent_id ?? 'sem agente');
          porAgente.set(k, [...(porAgente.get(k) ?? []), l]);
        }
        return JSON.stringify({
          calls: linhas.length,
          truncated: linhas.length === MAX_LINHAS,
          by_agent: [...porAgente].map(([agent_id, dele]) => ({
            agent_id,
            calls: dele.length,
            errors: dele.filter((l) => l.level === 'error').length,
            blocked: dele.filter((l) => texto(l.event).includes('block')).length,
            p95_latency_ms: percentil95(
              dele.map((l) => numero(l.latency_ms)).filter((ms) => ms > 0),
            ),
          })),
        });
      },
    },
    {
      name: 'nexus_tracer',
      description: 'Latest failed or slow requests of the workspace, with their traces.',
      parameters: {
        days: DIAS,
        only_errors: { type: 'boolean', description: 'Only failures. Default true' },
      },
      execute: async (p) => {
        const linhas = await ler(
          'traces',
          'trace_id, root_name, status, start_time, end_time, span_count',
          (q) => {
            const noPeriodo = q.gte('start_time', desde(p.days));
            return (p.only_errors === false ? noPeriodo : noPeriodo.eq('status', 'error'))
              .order('start_time', { ascending: false })
              .limit(20);
          },
        );
        return JSON.stringify({ traces: linhas });
      },
    },
  ];
}
