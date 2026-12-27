/**
 * Lote D4: gravações que a RLS recusava, trilha viva, arquivar sem apagar e traces lidos de
 * onde são gravados. O banco falso recusa insert sem `workspace_id`/`user_id`, como a policy.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { criarBanco } from './lote2-d2-banco-falso';

const h = vi.hoisted(() => ({
  banco: null as unknown as ReturnType<typeof import('./lote2-d2-banco-falso').criarBanco>,
  rpc: vi.fn(async (_fn: string, _args?: unknown) => ({ data: null, error: null })),
  invoke: vi.fn(async (_fn: string, _o?: unknown) => ({ data: null as unknown, error: null })),
}));

vi.mock('@/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/agentService', () => ({ getWorkspaceId: async () => 'ws-ativo' }));
vi.mock('@/hooks/useCurrentWorkspace', () => ({
  resolveWorkspaceId: async () => 'ws-ativo',
  resolveWorkspaceIdAtual: async () => 'ws-ativo',
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) },
    from: (t: string) => h.banco.from(t),
  },
}));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (t: string) => h.banco.from(t),
    rpc: h.rpc,
    functions: { invoke: h.invoke },
  },
}));

h.banco = criarBanco();
const { banco } = h;

import { logAudit } from '@/services/auditLogService';
import { createAlertRule, listarTraces } from '@/services/monitoringService';
import { createBudget } from '@/services/billingService';
import { createBatchJob } from '@/services/batchProcessorService';
import { connectService } from '@/services/connectorRegistryService';
import { recordExecution } from '@/services/cronSchedulerService';
import { sincronizarCanal } from '@/services/deploymentsService';
import { getDatahubHealth } from '@/services/datahubService';
import { mergeEntityCluster } from '@/services/entityResolutionService';
import { createDrill } from '@/services/drDrillService';
import { addStep } from '@/services/irPlaybookService';
import { archiveDecayedItems, detectKnowledgeDecay } from '@/services/knowledgeDecayService';
import { createPromptVersion, getDocumentCount } from '@/services/knowledgeService';
import { saveLgpdSettings } from '@/services/lgpdGovernanceService';
import { submitReview } from '@/services/marketplaceService';
import { listMemories } from '@/services/memoryService';
import { sendNotification } from '@/services/notificationEngineService';
import { createQueue } from '@/services/queueManagerService';
import { addToDeadLetterQueue } from '@/services/retryEngineService';
import { createGuardrailPolicy } from '@/services/securityService';
import { createEnvironment } from '@/services/settingsService';
import { createWebhook, logWebhookEvent } from '@/services/webhookTriggerService';
import { exportToSupabase } from '@/lib/tracing/tracingExporters';
import { mapSessionTrace } from '@/lib/tracing/traceEventMapper';
import { usoDosSpans } from '@/lib/tracing/usoDosSpans';
import { tierDaMemoria } from '@/lib/memory/tiers';

beforeEach(() => {
  banco.limpar();
  h.rpc.mockClear();
  h.invoke.mockReset();
  h.invoke.mockResolvedValue({ data: null, error: null });
  for (const pai of ['agents', 'cron_schedules', 'ir_playbooks', 'webhook_endpoints'])
    banco.responder(pai, 'select', { data: [{ workspace_id: 'ws-pai' }] });
});

const ATIVO = { workspace_id: 'ws-ativo', user_id: 'u1' };
const PAI = { workspace_id: 'ws-pai', user_id: 'u1' };

describe('gravação com o inquilino que a RLS exige', () => {
  it.each<[string, object, () => Promise<unknown>]>([
    ['alert_rules', ATIVO, () => createAlertRule({ name: 'n', metric: 'm', operator: '>', threshold: 1, severity: 'low' })],
    ['budgets', PAI, () => createBudget('ws-pai', 'n', 10)],
    ['batch_jobs', ATIVO, () => createBatchJob({ name: 'n', total_items: 1 })],
    ['connector_instances', ATIVO, () => connectService('c1', 'n')],
    ['cron_schedule_executions', PAI, () => recordExecution('s1', 'running')],
    ['dr_drills', PAI, () => createDrill({ workspace_id: 'ws-pai', name: 'n', scope: 'full', target_tables: [], rto_target_seconds: 1, rpo_target_seconds: 1 })],
    ['ir_playbook_steps', PAI, () => addStep({ playbook_id: 'p1', step_order: 1 } as never)],
    ['prompt_versions', PAI, () => createPromptVersion({ agent_id: 'a1', content: 'x', user_id: 'u1' })],
    ['lgpd_settings', PAI, () => saveLgpdSettings('ws-pai', {})],
    ['skill_reviews', ATIVO, () => submitReview('s1', 5, '')],
    ['notifications', ATIVO, () => sendNotification({ channel: 'in_app', recipient_address: 'x', subject: 's', body: 'b' })],
    ['task_queues', ATIVO, () => createQueue({ name: 'n' })],
    ['dead_letter_queue', ATIVO, () => addToDeadLetterQueue('op', 'e', 1, {} as never)],
    ['guardrail_policies', ATIVO, () => createGuardrailPolicy('n', 'custom', null)],
    ['environments', PAI, () => createEnvironment('ws-pai', 'dev')],
    ['webhook_endpoints', ATIVO, () => createWebhook({ name: 'n', target_type: 'agent', target_id: 'a1' } as never)],
  ])('%s', async (tabela, esperado, gravar) => {
    await gravar();
    expect(banco.gravado(tabela)).toMatchObject(esperado);
  });

  it('webhook_events leva só o workspace do webhook: a tabela não tem user_id', async () => {
    banco.responder('webhook_events', 'insert', { data: [{ id: 'e1' }] });
    await logWebhookEvent('w1', {} as never);
    expect(banco.gravado('webhook_events')).toEqual({ workspace_id: 'ws-pai', webhook_id: 'w1' });
  });

  it('canal do construtor: ligar cria a linha que falta, editar a configuração não', async () => {
    banco.responder('deploy_connections', 'update', { data: [] });
    const canal = { channel: 'api', enabled: true, config: {} };
    await sincronizarCanal('a1', canal, false);
    expect(banco.gravado('deploy_connections')).toBeUndefined();
    await sincronizarCanal('a1', canal, true);
    expect(banco.gravado('deploy_connections')).toMatchObject({ ...PAI, channel: 'api', status: 'active' });
  });
});

describe('trilha de auditoria', () => {
  it('grava pela RPC da trilha viva, com motivo e workspace; nunca por insert direto', async () => {
    await logAudit({
      action: 'delete', resource_type: 'agent', resource_id: 'slug-nao-uuid', reason: 'teste do motivo',
    });
    expect(banco.chamadas.some((c) => c.op === 'insert')).toBe(false);
    expect(h.rpc).toHaveBeenCalledWith('log_audit_entry', {
      p_action: 'delete',
      p_entity_type: 'agent',
      p_metadata: expect.objectContaining({
        workspace_id: 'ws-ativo', resource_id: 'slug-nao-uuid', reason: 'teste do motivo', status: 'success',
      }),
    });
  });
});

describe('arquivar memória', () => {
  const ARQUIVADA = { tier: 'archive', expires_at: expect.any(String) };

  it('decaimento e fusão marcam a linha; nenhum dos dois apaga', async () => {
    await archiveDecayedItems(['m1']);
    await mergeEntityCluster({ canonical: { id: 'm0' }, duplicates: [{ id: 'm2' }] } as never);
    const gravacoes = banco.chamadas.filter((c) => c.op !== 'select');
    expect(gravacoes.map((c) => [c.op, c.payload])).toEqual([
      ['update', ARQUIVADA],
      ['update', ARQUIVADA],
    ]);
  });

  it('a análise só lê as ativas e diz quantas estão arquivadas', async () => {
    banco.responder('agent_memories', 'select', (c) =>
      c.filtros.some(([m]) => m === 'or') ? { data: [], count: 3 } : { data: null, count: 7 },
    );
    await expect(detectKnowledgeDecay()).resolves.toMatchObject({ total_available: 3, archived_count: 7 });
  });

  it('a lista esconde as arquivadas; o filtro "Arquivo" as mostra', async () => {
    await listMemories('semantic');
    expect(banco.chamadas[0].filtros).toContainEqual(['or', expect.stringMatching(/^expires_at\.is\.null/)]);
    await listMemories('semantic', 10, 0, true);
    expect(banco.chamadas[1].filtros).toContainEqual(['lte', 'expires_at', expect.any(String)]);
  });

  it('relevância baixa não aparece como arquivada', () => {
    expect(tierDaMemoria({ relevance_score: 0.01, tier: 'short_term' })).toBe('cold');
    expect(tierDaMemoria({ relevance_score: 3, expires_at: '2020-01-01T00:00:00Z' })).toBe('archive');
  });
});

describe('traces', () => {
  const uso = { 'gen_ai.usage.input_tokens': 10, 'gen_ai.usage.output_tokens': 5, 'cost.usd': 0.2 };
  const span = (span_id: string, parent_span_id: string | null, attributes: object = {}) => ({
    id: span_id, trace_id: 't1', span_id, parent_span_id, attributes,
    start_time: '2026-12-27T12:00:00.000Z', end_time: null,
  });

  it('o navegador grava em traces e spans, com dono e sem o texto da conversa', async () => {
    await exportToSupabase({
      trace_id: 't1', start_time: 0, end_time: 5, status: 'ok',
      spans: [{
        span_id: 'a'.repeat(32), parent_span_id: null, trace_id: 't1', name: 'gateway', kind: 'llm',
        start_time: 0, end_time: 5, duration_ms: 5, status: 'ok', input: 'segredo', attributes: {}, events: [],
      }],
    });
    expect(banco.gravado('traces')).toMatchObject({ ...ATIVO, trace_id: 't1', source: 'browser' });
    const [gravado] = banco.gravado('spans') as unknown as Record<string, unknown>[];
    expect(gravado).toMatchObject({ ...ATIVO, span_id: 'a'.repeat(16) });
    expect(JSON.stringify(gravado)).not.toContain('segredo');
  });

  it('navegador e edge da mesma execução viram uma linha, sem somar o uso duas vezes', async () => {
    const linha = (id: string, inicio: string) => ({
      id, trace_id: 't1', root_name: id, start_time: inicio, end_time: '2026-12-27T12:00:01.000Z',
      status: 'ok', created_at: inicio,
    });
    banco.responder('traces', 'select', {
      data: [linha('edge', '2026-12-27T12:00:00.500Z'), linha('navegador', '2026-12-27T12:00:00.000Z')],
      count: 2,
    });
    banco.responder('spans', 'select', {
      data: [span('nav', null, uso), span('raiz', 'nav', uso), span('llm', 'raiz', uso)],
    });
    const { data, total } = await listarTraces(50);
    expect(total).toBe(1);
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({
      event_type: 'navegador',
      data: { duration_ms: 1000, token_count: 15, cost_usd: 0.2 },
    });
  });

  it('duas chamadas irmãs ao modelo somam', () => {
    expect(usoDosSpans([span('r', null), span('a', 'r', uso), span('b', 'r', uso)])).toEqual({
      tokens: 30, custo: 0.4,
    });
  });

  it('a execução do agente vem de session_traces, com pergunta, resposta e bloqueio', () => {
    expect(
      mapSessionTrace({
        id: 's1', agent_id: 'a1', session_id: 'x', input: { message: 'oi' }, output: { content: 'olá' },
        latency_ms: 40, tokens_used: 12, cost_usd: 0.01, created_at: 'agora',
        trace_events: [{ data: { level: 'critical', guardrails: ['injection'] } }],
      }),
    ).toMatchObject({
      agent_id: 'a1', user_input: 'oi', final_output: 'olá', total_tokens: 12, total_cost: 0.01,
      latency_ms: 40, status: 'error', guardrails_triggered: [{ id: 'injection' }],
    });
  });
});

describe('falha não vira dado', () => {
  it('banco do DataHub que responde "inalcançável" aparece como fora do ar', async () => {
    h.invoke.mockResolvedValue({ data: { reachable: false, error: 'pausado' }, error: null });
    const r = await getDatahubHealth();
    expect(r.reachable_count).toBe(0);
    expect(r.projects[0]).toMatchObject({ reachable: false, error: 'pausado' });
  });

  it('contagem de documentos com erro lança em vez de dizer zero', async () => {
    banco.responder('documents', 'select', { data: null, error: { message: 'negado' } });
    await expect(getDocumentCount('c1')).rejects.toMatchObject({ message: 'negado' });
  });
});
