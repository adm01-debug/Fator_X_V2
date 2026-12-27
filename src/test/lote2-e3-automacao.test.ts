/**
 * Automação sem número inventado nem aviso falso (AP-02/03/04/07), agendador com lista fechada,
 * reserva e agente em nome de quem agendou (CX-02/05/06/07, AN-10), cadência que não conta e-mail
 * não enviado (AN-08, CR-02) e simulação que se declara (A07, CI-03/06).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHAVE_DE_SERVICO,
  carregarEdge,
  estado,
  gravado,
  interceptarFetch,
  limparEstado,
  pedido,
  type Handler,
  type Linha,
} from './lote2-e1-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e1-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e1-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e1-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', async () => (await import('./lote2-e2-suporte')).modBase64); // prettier-ignore
vi.mock('https://deno.land/x/xhr@0.1.0/mod.ts', () => ({}));
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e1-suporte')).modTelemetria); // prettier-ignore

const WS = '22222222-2222-4222-8222-222222222222';
const OUTRO_WS = '33333333-3333-4333-8333-333333333333';
const ID = '11111111-1111-4111-8111-111111111111';
const AGENTE = '44444444-4444-4444-8444-444444444444';
const SERVICO = `Bearer ${CHAVE_DE_SERVICO}`;

/** Cada pedido usa uma pessoa nova: a cota por minuto não é o assunto daqui. */
let seq = 0;
const membro = (workspace = WS) => {
  const id = `u-e3-${seq++}`;
  (estado.tabelas.workspace_members ??= []).push({ id, user_id: id, workspace_id: workspace });
  return `Bearer usuario:${id}`;
};
const semOrcamento = () => {
  estado.rpc.check_budget = () => ({
    data: { configured: true, allowed: false, reason: 'monthly_limit_exceeded' },
    error: null,
  });
};
const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status });
const ia = (content: string, usage = { prompt_tokens: 100, completion_tokens: 10 }) =>
  json({ choices: [{ message: { content } }], usage });

const edges = {} as Record<'automacao' | 'cron' | 'cadencia' | 'computador' | 'codigo', Handler>;

beforeAll(async () => {
  edges.automacao = await carregarEdge('automation-pipeline');
  edges.cron = await carregarEdge('cron-executor');
  edges.cadencia = await carregarEdge('crm-cadence-runner');
  edges.computador = await carregarEdge('computer-use-execute');
  edges.codigo = await carregarEdge('code-interpreter-execute');
});

beforeEach(limparEstado);
const ONTEM = new Date(Date.now() - 86_400_000).toISOString();

describe('automation-pipeline', () => {
  const executar = async (action_type: string, payload: unknown = {}, config: Linha = {}) => {
    const autorizacao = membro();
    estado.tabelas.automation_rules = [
      { id: ID, workspace_id: WS, name: 'Regra', is_active: true, action_type, action_config: config, created_by: 'dono-da-regra' }, // prettier-ignore
    ];
    const res = await edges.automacao(pedido({ rule_id: ID, payload }, autorizacao));
    return { corpo: await res.json(), log: gravado('automation_logs', 'insert')[0] };
  };
  const TEXTO = { content: 'Fechamos hoje, sem falta.' };

  it.each(['disc_analysis', 'eq_analysis', 'bias_analysis', 'full_pipeline'])(
    '%s sem texto diz que nada foi medido, sem nota nenhuma',
    async (acao) => {
      const chamadas = interceptarFetch(() => json({}));
      const { corpo, log } = await executar(acao);
      expect(corpo).toMatchObject({ status: 'skipped', result: { measured: false } });
      expect(JSON.stringify(corpo.result)).not.toMatch(/\d/);
      expect(log.error_message).toContain('Nada foi medido');
      expect(chamadas).toEqual([]);
    },
  );

  it('com texto, a nota é a que o modelo deu', async () => {
    const notas = { dominance: 0.9, influence: 0.2, steadiness: 0.1, conscientiousness: 0.4 };
    interceptarFetch(() => json({ content: JSON.stringify({ disc: { ...notas, evidence: 'hoje' } }) }));
    expect((await executar('disc_analysis', TEXTO)).corpo).toMatchObject({
      status: 'success',
      result: { type: 'disc', measured: true, method: 'llm', ...notas },
    });
  });

  it.each([
    ['incompleta', { disc: { dominance: 0.9 } }],
    ['fora da escala', { disc: { dominance: 9, influence: 0, steadiness: 0, conscientiousness: 0 } }],
  ])('resposta %s do modelo é falha, não nota padrão', async (_caso, resposta) => {
    interceptarFetch(() => json({ content: JSON.stringify(resposta) }));
    const { corpo, log } = await executar('disc_analysis', TEXTO);
    expect(corpo).toMatchObject({ status: 'failed', result: {} });
    expect(log.status).toBe('failed');
  });

  it('notify manda o aviso de verdade para quem criou a regra', async () => {
    const chamadas = interceptarFetch(() => json({ success: true, notification_id: 'n1' }));
    const { corpo } = await executar('notify');
    expect(chamadas[0].url).toContain('/notification-sender');
    expect(JSON.parse(String(chamadas[0].init.body))).toMatchObject({
      channel: 'in_app',
      recipient: 'dono-da-regra',
    });
    expect(corpo).toMatchObject({ status: 'success', result: { notified: true, notification_id: 'n1' } });
  });

  it('aviso que não saiu não vira notified: true', async () => {
    interceptarFetch(() => json({ success: false, error: 'sem destinatário' }, 500));
    const { corpo, log } = await executar('notify');
    expect(corpo).toMatchObject({ status: 'failed', result: { notified: false } });
    expect(log.error_message).toContain('sem destinatário');
  });

  it('erro no meio da execução fica no histórico', async () => {
    interceptarFetch(() => {
      throw new Error('rede caiu');
    });
    expect((await executar('notify')).log).toMatchObject({ status: 'failed', error_message: 'rede caiu' });
  });

  it('webhook sem segredo sai sem assinatura, avisa, e mantém na raiz os campos de sempre', async () => {
    const chamadas = interceptarFetch(() => json({}));
    const { corpo } = await executar('webhook', { pedido: 7 }, { url: 'https://cliente.com/gancho' });
    expect(JSON.parse(String(chamadas[0].init.body))).toMatchObject({
      event: 'automation.executed',
      rule_id: ID,
      payload: { pedido: 7 },
    });
    expect(corpo).toMatchObject({ status: 'success', result: { ok: true, signed: false } });
    expect(corpo.result.aviso).toContain('webhook_signing_secret');
  });
});

describe('cron-executor', () => {
  const agendar = (extra: Linha) => {
    estado.tabelas.cron_schedules = [
      { id: 's1', name: 'Diário', status: 'active', next_run_at: ONTEM, max_runs: null, workspace_id: WS, created_by: 'quem-agendou', target_config: {}, interval_seconds: 3600, ...extra }, // prettier-ignore
    ];
    estado.rpc.verify_cron_token = () => ({ data: true, error: null });
  };
  const tique = () => edges.cron(pedido({}, '', { 'x-cron-secret': 's' }));
  const historico = () => gravado('cron_schedule_executions', 'insert');

  it('webhook agendado mantém na raiz os campos de sempre, e o histórico diz que saiu sem assinatura', async () => {
    agendar({ target_type: 'webhook', target_id: 'https://cliente.com/gancho', target_config: { a: 1 } });
    const chamadas = interceptarFetch(() => json({}));
    await tique();
    expect(JSON.parse(String(chamadas[0].init.body))).toMatchObject({
      event: 'schedule.triggered',
      schedule_id: 's1',
      schedule_name: 'Diário',
      triggered_at: expect.any(String),
      config: { a: 1 },
    });
    expect(historico()[0]).toMatchObject({ status: 'success', result: { signed: false } });
  });

  it.each(['llm-gateway', 'lgpd-manager', '../../rest/v1/agents'])(
    'não dispara %s com a chave mestra',
    async (target_id) => {
      agendar({ target_type: 'edge_function', target_id });
      const chamadas = interceptarFetch(() => json({}));
      await tique();
      expect(chamadas).toEqual([]);
      expect(historico()[0]).toMatchObject({ status: 'failed' });
    },
  );

  it('o workspace é o do agendamento, mesmo que o usuário escreva outro', async () => {
    agendar({
      target_type: 'edge_function',
      target_id: 'crm-cadence-runner',
      target_config: { workspace_id: OUTRO_WS, batch_size: 5 },
    });
    const chamadas = interceptarFetch(() => json({}));
    await tique();
    expect(JSON.parse(String(chamadas[0].init.body))).toEqual({ workspace_id: WS, batch_size: 5 });
  });

  it('dois tiques ao mesmo tempo disparam uma vez só', async () => {
    agendar({ target_type: 'edge_function', target_id: 'crm-cadence-runner' });
    const chamadas = interceptarFetch(() => json({}));
    await Promise.all([tique(), tique()]);
    expect(chamadas).toHaveLength(1);
    expect(historico()).toHaveLength(1);
  });

  it('agente agendado responde pelo gateway, em nome de quem agendou, e a resposta fica guardada', async () => {
    agendar({ target_type: 'agent', target_id: AGENTE, target_config: { task: 'Resuma o dia' } });
    estado.tabelas.agents = [{ id: AGENTE, name: 'Resumidor', workspace_id: WS, config: {} }];
    const chamadas = interceptarFetch(() => json({ content: 'Dia tranquilo.' }));
    await tique();
    expect(chamadas[0].url).toContain('/llm-gateway');
    expect(JSON.parse(String(chamadas[0].init.body))).toMatchObject({
      workspace_id: WS,
      on_behalf_of: 'quem-agendou',
      agent_id: AGENTE,
    });
    expect(historico()[0]).toMatchObject({ status: 'success', result: { answer: 'Dia tranquilo.' } });
  });

  it('não usa agente de outro cliente', async () => {
    agendar({ target_type: 'agent', target_id: AGENTE });
    estado.tabelas.agents = [{ id: AGENTE, name: 'Alheio', workspace_id: OUTRO_WS }];
    const chamadas = interceptarFetch(() => json({ content: 'x' }));
    await tique();
    expect(chamadas).toEqual([]);
    expect(historico()[0]).toMatchObject({ status: 'failed' });
  });

  it('agendamento sem repetição termina depois de rodar', async () => {
    agendar({ target_type: 'edge_function', target_id: 'crm-cadence-runner', frequency: 'once', interval_seconds: null }); // prettier-ignore
    interceptarFetch(() => json({}));
    await tique();
    expect(estado.tabelas.cron_schedules[0]).toMatchObject({ status: 'completed', next_run_at: null });
  });
});

describe('crm-cadence-runner', () => {
  beforeEach(() => {
    estado.tabelas = {
      crm_cadence_enrollments: [
        { id: 'i1', workspace_id: WS, attempts: 0, status: 'active', next_run_at: ONTEM, cadence_id: 'cad1', deal_id: 'd1', contact_id: 'c1', current_step: 1 }, // prettier-ignore
      ],
      crm_cadences: [{ id: 'cad1', is_active: true, daily_send_cap: 10 }],
      crm_deals: [{ id: 'd1', title: 'Venda', status: 'open' }],
      crm_contacts: [{ id: 'c1', full_name: 'Ana Souza', email: 'ana@cliente.com' }],
      crm_cadence_steps: [
        { cadence_id: 'cad1', position: 1, channel: 'email', delay_hours: 0, subject: 'Retorno', body: 'Oi {{primeiro_nome}}' }, // prettier-ignore
      ],
    };
  });

  it('e-mail que ninguém mandou vira tarefa pendente e não conta como enviado', async () => {
    const res = await edges.cadencia(pedido({ workspace_id: WS }, membro()));
    expect(await res.json()).toMatchObject({ summary: { sent: 0, skipped: 1 } });
    const atividade = gravado('crm_activities', 'insert')[0];
    expect(atividade).toMatchObject({ activity_type: 'task', metadata: { delivery: 'manual_pending' } });
    expect(atividade.body).toContain('Envio manual pendente');
    // O teto diário conta por `last_sent_at`: sem a marca, a rodada seguinte geraria tarefas sem limite.
    expect(estado.tabelas.crm_cadence_enrollments[0].last_sent_at).toEqual(expect.any(String));
  });

  it('o agendador roda a cadência só do workspace que ele informa', async () => {
    const res = await edges.cadencia(pedido({ workspace_id: OUTRO_WS }, SERVICO));
    expect(await res.json()).toMatchObject({ summary: { claimed: 0 } });
    expect(gravado('crm_cadence_runs', 'insert')[0]).toMatchObject({ triggered_by: 'cron' });
  });
});

describe('simulações se declaram', () => {
  it('computer-use marca cada evento e não diz que concluiu a tarefa', async () => {
    vi.useFakeTimers();
    try {
      const res = await edges.computador(
        pedido({ goal: 'entrar no site' }, membro(), { accept: 'text/event-stream' }),
      );
      const texto = res.text();
      await vi.runAllTimersAsync();
      const eventos = (await texto)
        .split('\n\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l.replace('data: ', '')));
      expect(eventos.every((e) => e.data.simulated === true)).toBe(true);
      expect(eventos.some((e) => e.type === 'screenshot')).toBe(false);
      expect(eventos.at(-1).data.result).toContain('Nenhuma ação foi executada');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a chave de serviço não vale como sessão no computer-use', async () => {
    const res = await edges.computador(pedido({}, SERVICO, { accept: 'text/event-stream' }));
    expect(res.status).toBe(401);
  });

  it('code-interpreter não inventa memória e registra o gasto da simulação', async () => {
    interceptarFetch(() => ia('{"stdout": "4", "exit_code": 0}'));
    const res = await edges.codigo(pedido({ runtime: 'python', code: 'print(2+2)' }, membro()));
    expect(await res.json()).toMatchObject({ memory_mb: null, simulated: true, workspace_id: WS });
    expect(gravado('usage_records', 'insert')).toHaveLength(1);
  });

  it('code-interpreter sem orçamento não simula', async () => {
    semOrcamento();
    const chamadas = interceptarFetch(() => ia('{}'));
    const res = await edges.codigo(pedido({ runtime: 'node', code: '1' }, membro()));
    expect(res.status).toBe(402);
    expect(chamadas).toEqual([]);
  });
});
