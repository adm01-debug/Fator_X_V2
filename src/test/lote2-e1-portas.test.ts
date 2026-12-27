/**
 * Portas para outros sistemas: agent-invoke com chave presa a um agente (A0757), a2a-server lendo a
 * resposta do agente (A0756), health do geo-code (A0760) e datahub-query (A0723/A0759).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carregarEdge,
  estado,
  interceptarFetch,
  limparEstado,
  pedido,
  segredos,
  type Handler,
} from './lote2-e1-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e1-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e1-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e1-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/x/xhr@0.1.0/mod.ts', () => ({}));
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e1-suporte')).modTelemetria); // prettier-ignore

const WS = '22222222-2222-4222-8222-222222222222';
const AGENTE = '11111111-1111-4111-8111-111111111111';
const OUTRO_AGENTE = '44444444-4444-4444-8444-444444444444';

const edges = {} as Record<'invoke' | 'a2a' | 'geo' | 'datahub', Handler>;

beforeAll(async () => {
  edges.invoke = await carregarEdge('agent-invoke');
  edges.a2a = await carregarEdge('a2a-server');
  edges.geo = await carregarEdge('geo-code');
  edges.datahub = await carregarEdge('datahub-query');
});

beforeEach(() => {
  limparEstado();
  estado.tabelas.workspace_members = [{ id: 'm1', user_id: 'u1', workspace_id: WS }];
});

async function hash(chave: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(chave));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

describe('agent-invoke — chave presa a um agente', () => {
  const chamar = (agente: string) =>
    edges.invoke(
      pedido(
        { agente, colaborador: 'u1@x.br', sistema_origem: 'zapp-web', mensagem: 'oi' },
        'Bearer usuario:u1',
        { 'x-api-key': 'chave-do-zapp' },
      ),
    );

  beforeEach(async () => {
    estado.tabelas.api_keys = [
      { key_hash: await hash('chave-do-zapp'), is_active: true, workspace_id: WS, agent_id: AGENTE },
    ];
    estado.tabelas.agents = [
      // Homônimo de outro cliente vem antes de propósito: a busca por nome é por workspace.
      { id: 'homonimo', name: 'Atendente', status: 'production', workspace_id: 'outro' },
      { id: AGENTE, name: 'Atendente', status: 'production', workspace_id: WS },
      { id: OUTRO_AGENTE, name: 'Financeiro', status: 'production', workspace_id: WS },
    ];
    interceptarFetch(() => new Response(JSON.stringify({ content: 'olá' })));
  });

  it.each([
    ['pelo nome', 'Atendente'],
    ['pelo id', AGENTE],
  ])('atende o agente da chave %s', async (_caso, agente) => {
    const res = await chamar(agente);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ agente: { id: AGENTE }, resposta: 'olá' });
  });

  it.each([
    ['pelo nome', 'Financeiro'],
    ['pelo id', OUTRO_AGENTE],
    ['que não existe', 'Ninguém'],
  ])('recusa outro agente %s', async (_caso, agente) => {
    const res = await chamar(agente);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: 'agente_fora_do_escopo_da_chave' });
  });
});

describe('a2a-server — tarefa roteada a um agente', () => {
  const enviar = async (resposta: Response) => {
    interceptarFetch(() => resposta);
    const res = await edges.a2a(
      new Request('https://edge.local/a2a-server/tasks/send', {
        method: 'POST',
        headers: { Authorization: 'Bearer usuario:u1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { parts: [{ type: 'text', text: 'oi' }] }, skill_id: AGENTE }),
      }),
    );
    return JSON.stringify(await res.json());
  };

  it('devolve o texto do agente, sem os passos internos', async () => {
    const corpo = await enviar(
      new Response(JSON.stringify({ answer: 'O prazo é 10 dias.', steps: [{ observation: 'interno' }] })),
    );
    expect(corpo).toContain('O prazo é 10 dias.');
    expect(corpo).not.toContain('interno');
  });

  it('falha do agente é tarefa com falha, não concluída', async () => {
    expect(await enviar(new Response('{"error":"x"}', { status: 500 }))).toContain('"failed"');
  });
});

describe('geo-code — health', () => {
  const saude = async () => (await edges.geo(pedido({ action: 'health' }))).json();

  it('diz que não há provedor quando falta chave, e que há quando existe', async () => {
    expect(await saude()).toMatchObject({ ok: false });
    segredos.MAPBOX_ACCESS_TOKEN = 'x';
    expect(await saude()).toEqual({ ok: true });
  });
});

describe('datahub-query', () => {
  beforeEach(() => {
    for (const sufixo of ['BANCODADOSCLIENTES', 'FUCHSIAKITE', 'GESTAO', 'BACKUP']) {
      segredos[`DATAHUB_URL_${sufixo}`] = 'https://outro.supabase.co';
      segredos[`DATAHUB_ANON_KEY_${sufixo}`] = 'chave';
    }
  });

  it('lista as políticas pela assinatura real de exec_sql, só para admin da plataforma', async () => {
    estado.rpc.exec_sql = (args) =>
      'query' in args
        ? { data: [{ table: 'companies', name: 'p1', cmd: 'SELECT', roles: ['authenticated'] }], error: null } // prettier-ignore
        : { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
    expect((await edges.datahub(pedido({ action: 'list_rls_policies' }))).status).toBe(403);

    estado.rpc.is_platform_admin = () => ({ data: true, error: null });
    const { connections } = await (await edges.datahub(pedido({ action: 'list_rls_policies' }))).json();
    expect(connections.bancodadosclientes).toMatchObject({ ok: true, count: 1 });
  });

  it('diz que falta autorização quando o projeto dono nega a função', async () => {
    estado.rpc.is_platform_admin = () => ({ data: true, error: null });
    estado.rpc.exec_sql = () => ({ data: null, error: { code: '42501', message: 'denied' } });
    const { connections } = await (await edges.datahub(pedido({ action: 'list_rls_policies' }))).json();
    expect(connections.bancodadosclientes.error).toContain('não autoriza');
  });

  it.each([
    [{ limit: 200 }, 200],
    [{ page_size: 10, limit: 200 }, 10],
    [{}, 25],
  ])('tamanho da página com %j é %i', async (extra, esperado) => {
    estado.tabelas.products = [];
    estado.tabelas.workspace_members.push({ id: 'm2', user_id: 'u2', workspace_id: WS });
    estado.rpc.is_workspace_admin = () => ({ data: true, error: null });
    const res = await edges.datahub(
      pedido({ action: 'query_entity', entity: 'produto', ...extra }, 'Bearer usuario:u2'),
    );
    expect(await res.json()).toMatchObject({ page_size: esperado });
  });
});
