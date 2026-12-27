/**
 * O playbook de incidente não pode marcar como sucesso o que não fez, e
 * "pausar agente" precisa tirar do ar os agentes que estão no ar.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import {
  runIncidentActions,
  type IncidentDb,
} from '../../supabase/functions/incident-orchestrator/actions.ts';

type Linha = Record<string, unknown>;

/** Banco em memória: aplica `update` nas linhas que passam por todos os filtros. */
function banco(agents: Linha[]): IncidentDb {
  const db = {
    from: () => ({
      update: (patch: Linha) => {
        const filtros: Array<(l: Linha) => boolean> = [];
        const query = {
          eq(col: string, v: unknown) {
            filtros.push((l) => l[col] === v);
            return query;
          },
          in(col: string, v: string[]) {
            filtros.push((l) => v.includes(String(l[col])));
            return query;
          },
          select: () => query,
          then<A, B>(ok?: (r: { data: Linha[]; error: null }) => A, falha?: (e: unknown) => B) {
            const alvo = agents.filter((l) => filtros.every((f) => f(l)));
            for (const l of alvo) Object.assign(l, patch);
            return Promise.resolve({ data: alvo, error: null }).then(ok, falha);
          },
        };
        return query;
      },
    }),
    rpc: () => Promise.resolve({ data: [{ user_id: 'u1' }], error: null }),
  };
  // O `then` do banco falso não bate com a assinatura genérica de PromiseLike.
  return db as unknown as IncidentDb;
}

const agentes = (): Linha[] => [
  { id: 'a1', workspace_id: 'ws', status: 'production' },
  { id: 'a2', workspace_id: 'ws', status: 'monitoring' },
  { id: 'a3', workspace_id: 'ws', status: 'archived' },
  { id: 'a4', workspace_id: 'outro', status: 'production' },
];

describe('runIncidentActions', () => {
  it('não marca como sucesso notify, switch_provider e page_oncall', async () => {
    const { status, results } = await runIncidentActions(
      banco([]),
      'ws',
      [{ type: 'notify' }, { type: 'switch_provider' }, { type: 'page_oncall' }],
      true,
    );
    expect(results.map((r) => r.ok)).toEqual([false, false, false]);
    expect(status).toBe('failed');
  });

  it('pausa os agentes no ar do workspace e só eles; o run misto é parcial', async () => {
    const linhas = agentes();
    const { status, results } = await runIncidentActions(
      banco(linhas),
      'ws',
      [{ type: 'notify' }, { type: 'pause_agent', config: {} }],
      true,
    );
    expect(results[1]).toMatchObject({ ok: true, paused_count: 2, paused_ids: ['a1', 'a2'] });
    expect(linhas.map((l) => l.status)).toEqual(['draft', 'draft', 'archived', 'production']);
    expect(status).toBe('partial');
  });

  it('com agent_id que não está no ar, não finge que pausou', async () => {
    const linhas = agentes();
    const { status, results } = await runIncidentActions(
      banco(linhas),
      'ws',
      [{ type: 'pause_agent', config: { agent_id: 'a3' } }],
      true,
    );
    expect(results[0]).toMatchObject({ ok: false, paused_count: 0 });
    expect(linhas[2].status).toBe('archived');
    expect(status).toBe('failed');
  });

  it('sem admin do workspace, não pausa agente nenhum', async () => {
    const linhas = agentes();
    const { status, results } = await runIncidentActions(
      banco(linhas),
      'ws',
      [
        { type: 'pause_agent', config: {} },
        { type: 'pause_agent', config: { agent_id: 'a1' } },
      ],
      false,
    );
    expect(results.map((r) => r.ok)).toEqual([false, false]);
    expect(linhas).toEqual(agentes());
    expect(status).toBe('failed');
  });
});

/** Banco que só lê e insere: o suficiente para `notify` e `page_oncall`. */
function bancoDeAvisos(tabelas: Record<string, Linha[]>) {
  const alertas: Linha[] = [];
  const db = {
    from: (tabela: string) => ({
      insert: (linha: Linha) => {
        alertas.push(linha);
        return Promise.resolve({ data: null, error: null });
      },
      select: () => {
        const filtro = {
          eq: () => filtro,
          in: () => filtro,
          then: <A>(ok: (r: { data: Linha[]; error: null }) => A) =>
            Promise.resolve({ data: tabelas[tabela] ?? [], error: null }).then(ok),
        };
        return filtro;
      },
    }),
    rpc: () =>
      Promise.resolve({
        data: [{ user_name: 'Ana', escalation_order: 1, ends_at: '2027-01-01' }],
        error: null,
      }),
  };
  return { db: db as unknown as IncidentDb, alertas };
}

describe('notify e page_oncall', () => {
  afterEach(() => vi.unstubAllGlobals());

  const comSlack = () => {
    const chamadas: Array<[string, Record<string, string>]> = [];
    vi.stubGlobal('Deno', { env: { get: () => 'token-de-teste' } });
    vi.stubGlobal('fetch', async (url: string, init: { body: URLSearchParams }) => {
      chamadas.push([url.split('/api/')[1], Object.fromEntries(init.body)]);
      return new Response(JSON.stringify({ ok: true, user: { id: 'U1' } }));
    });
    return chamadas;
  };

  it('notify cria o alerta do sino mesmo sem Slack e diz o que entregou', async () => {
    const { db, alertas } = bancoDeAvisos({});
    const { results } = await runIncidentActions(
      db,
      'ws',
      [{ type: 'notify', config: { message: 'caiu' } }],
      false,
    );
    expect(results[0]).toMatchObject({ ok: true, delivered: ['in_app'] });
    expect(alertas).toMatchObject([{ workspace_id: 'ws', message: 'caiu', severity: 'warning' }]);
  });

  it('notify publica nas rotas que aceitam a severidade', async () => {
    const chamadas = comSlack();
    const { db } = bancoDeAvisos({
      slack_channel_routes: [
        { channel_id: 'C1', min_severity: 'warning' },
        { channel_id: 'C2', min_severity: 'critical' },
      ],
    });
    const { status } = await runIncidentActions(db, 'ws', [{ type: 'notify' }], false);
    expect(status).toBe('succeeded');
    expect(chamadas.map(([, p]) => p.channel)).toEqual(['C1']);
  });

  it('page_oncall manda DM ao plantonista', async () => {
    const chamadas = comSlack();
    const { db } = bancoDeAvisos({
      oncall_schedule: [{ id: 's1' }],
      oncall_schedule_emails: [{ user_email: 'ana@exemplo.com' }],
    });
    const { results } = await runIncidentActions(db, 'ws', [{ type: 'page_oncall' }], false);
    expect(results[0]).toMatchObject({ ok: true, delivered: ['in_app', 'slack_dm'] });
    expect(chamadas.map(([m]) => m)).toEqual(['users.lookupByEmail', 'chat.postMessage']);
  });

  it('page_oncall sem e-mail cadastrado não finge que acionou', async () => {
    comSlack();
    const { db } = bancoDeAvisos({});
    const { results } = await runIncidentActions(db, 'ws', [{ type: 'page_oncall' }], false);
    expect(results[0]).toMatchObject({ ok: false });
    expect(results[0].error).toMatch(/sem e-mail/);
  });
});
