/**
 * datahubService tests.
 *
 * A suíte anterior só checava `typeof mod.x === 'function'` — cobertura
 * simbólica. O risco real aqui é de segurança: `queryEntity`,
 * `getEntityDetail` e `getDatahubStats` montam um `fetch` manual com
 * `Authorization` e `apikey`. Se o guard de sessão falhar, disparamos uma
 * requisição sem token (ou pior, com header vazio) para uma função que lê
 * bancos externos. Agora testamos o guard e o formato do envelope.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

// Duas fronteiras, dois mocks: o `fetch` manual usa `supabase.auth.getSession()`
// do cliente local, e as chamadas de edge usam `supabaseExternal`. Um mock único
// deixaria o guard de sessão sem controle e a suíte passaria sem provar nada.
vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('datahub').client };
});
vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('datahub').client };
});
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import {
  queryEntity,
  getEntityDetail,
  getDatahubHealth,
  getDatahubStats,
  testDatahubConnections,
  listDatahubEntities,
  readConfigRegrasNegocio,
  getDatahubHealth,
} from '@/services/datahubService';

const db = getSharedSupabaseMock('datahub');
const originalFetch = globalThis.fetch;

function stubFetch(ok: boolean, body: unknown, status = ok ? 200 : 500) {
  const spy = vi.fn().mockResolvedValue({
    ok,
    status,
    json: () => Promise.resolve(body),
  } as unknown as Response);
  globalThis.fetch = spy as unknown as typeof fetch;
  return spy;
}

describe('datahubService — guard de sessão e envelope', () => {
  beforeEach(() => {
    db.reset();
    db.setUser({ id: 'u-1' });
  });
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('queryEntity aborta sem sessão e NÃO dispara requisição alguma', async () => {
    db.setUser(null);
    const spy = stubFetch(true, {});

    await expect(queryEntity('deal')).rejects.toThrow('Not authenticated');
    expect(spy).not.toHaveBeenCalled();
  });

  it('getEntityDetail também aborta sem sessão', async () => {
    db.setUser(null);
    const spy = stubFetch(true, {});

    await expect(getEntityDetail('deal', 'id-1')).rejects.toThrow('Not authenticated');
    expect(spy).not.toHaveBeenCalled();
  });

  it('queryEntity envia Bearer da sessão e o envelope de ação esperado', async () => {
    const spy = stubFetch(true, { rows: [] });
    await queryEntity('deal', { stage: 'won' }, 5);

    const [, init] = spy.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer test-token');
    expect(JSON.parse(init.body as string)).toEqual({
      action: 'query_entity',
      entity: 'deal',
      filters: { stage: 'won' },
      limit: 5,
    });
  });

  it('queryEntity converte HTTP não-ok em erro (nunca devolve corpo parcial)', async () => {
    stubFetch(false, { boom: true }, 503);
    await expect(queryEntity('deal')).rejects.toThrow('DataHub query failed: 503');
  });

  it('getDatahubStats degrada para zeros em vez de quebrar o dashboard', async () => {
    stubFetch(false, null, 500);
    expect(await getDatahubStats()).toEqual({ databases: 0, tables: 0, records: 0 });
  });

  it('testDatahubConnections propaga erro da edge function', async () => {
    db.setInvokeImpl(() => ({ data: null, error: { message: 'down' } }));
    await expect(testDatahubConnections()).rejects.toMatchObject({ message: 'down' });
    expect(db.calls.invoke).toHaveBeenCalledWith('datahub-query', {
      body: { action: 'test_connections' },
    });
  });

  // Erro "non-2xx" é tratado como transitório pelo invokeWithRetry: sem `retries: 0`
  // cada abertura da aba Fatos faria 3 chamadas e queimaria a cota da edge.
  it('listDatahubEntities não retenta quando a edge devolve erro', async () => {
    db.setInvokeImpl(() => ({
      data: null,
      error: new Error('Edge Function returned a non-2xx status code'),
    }));
    await expect(listDatahubEntities()).rejects.toThrow('non-2xx');
    expect(db.calls.invoke).toHaveBeenCalledTimes(1);
  });

  it('readConfigRegrasNegocio não retenta quando a edge devolve erro', async () => {
    db.setInvokeImpl(() => ({
      data: null,
      error: new Error('Edge Function returned a non-2xx status code'),
    }));
    await expect(readConfigRegrasNegocio(['PESO_SCORE_PRECO'])).rejects.toThrow('non-2xx');
    expect(db.calls.invoke).toHaveBeenCalledTimes(1);
    expect(db.calls.invoke).toHaveBeenCalledWith('datahub-query', {
      body: { action: 'read_config', chaves: ['PESO_SCORE_PRECO'] },
    });
  });

  it('readConfigRegrasNegocio mostra o motivo que a edge devolve no 502', async () => {
    const erro = Object.assign(new Error('Edge Function returned a non-2xx status code'), {
      context: new Response(
        JSON.stringify({ error: 'Singu indisponível', motivo: 'Singu não respondeu em 8 s' }),
        { status: 502 },
      ),
    });
    db.setInvokeImpl(() => ({ data: null, error: erro }));
    await expect(readConfigRegrasNegocio()).rejects.toThrow('Singu não respondeu em 8 s');
  });
});

describe('getDatahubHealth', () => {
  beforeEach(() => db.reset());

  it('200 com reachable:false conta como banco fora, com o motivo da edge', async () => {
    db.setInvokeImpl((_name, opts) => {
      const { body } = opts as { body: { project_ref: string } };
      return body.project_ref === 'pgxfvjmuubtbowutlide'
        ? { data: { reachable: false, error: 'permission denied' }, error: null }
        : { data: { reachable: true, table_count: 1, total_rows: 3 }, error: null };
    });

    const report = await getDatahubHealth();

    const fora = report.projects.find((p) => p.project === 'bancodadosclientes');
    expect(fora).toMatchObject({ reachable: false, error: 'permission denied' });
    expect(report.reachable_count).toBe(report.total_count - 1);
    expect(report.overall_status).toBe('degraded');
    // A edge não tem conexão para este ref: consultá-lo só produziria um falso alarme.
    expect(report.projects.map((p) => p.project)).not.toContain('financeiro_promo');
  });
});

describe('datahubService exports', () => {
  it('module exports the documented public surface', async () => {
    const mod = await import('@/services/datahubService');
    expect(typeof mod.queryEntity).toBe('function');
    expect(typeof mod.getEntityDetail).toBe('function');
    expect(typeof mod.getDatahubStats).toBe('function');
    expect(typeof mod.testDatahubConnections).toBe('function');
    expect(typeof mod.listDatahubEntities).toBe('function');
    expect(typeof mod.listDatahubTables).toBe('function');
    expect(typeof mod.getDatahubHealth).toBe('function');
    expect(typeof mod.getDatahubRlsPolicies).toBe('function');
    expect(typeof mod.invokeDatahubMCPTool).toBe('function');
  });
});

describe('getDatahubHealth', () => {
  const TOTAL = 5;
  /** Os `fora` primeiros bancos não respondem; o resto responde. */
  const bancosFora = (fora: number) => {
    let n = 0;
    db.setInvokeImpl(() => ({
      data: n++ < fora ? { reachable: false, error: 'sem resposta' } : { reachable: true, table_count: 10, total_rows: 100 },
      error: null,
    }));
  };
  beforeEach(() => db.reset());

  it('DatahubHealthReport shape is valid', async () => {
    bancosFora(0);
    const relatorio = await getDatahubHealth();
    expect(relatorio).toMatchObject({
      overall_status: 'healthy',
      reachable_count: TOTAL,
      total_count: TOTAL,
    });
    expect(Number.isNaN(Date.parse(relatorio.timestamp))).toBe(false);
    // Um pedido por banco, cada um com o seu ref.
    const refs = db.calls.invoke.mock.calls.map(([, o]) => (o as { body: { project_ref: string } }).body.project_ref);
    expect(new Set(refs).size).toBe(TOTAL);
    expect(relatorio.projects.map((p) => p.ref)).toEqual(refs);
  });

  it('DatahubProjectHealth shape is valid', async () => {
    bancosFora(1);
    const [fora, dentro] = (await getDatahubHealth()).projects;
    // A edge responde 200 com `reachable: false`: não pode contar como banco no ar.
    expect(fora).toMatchObject({ reachable: false, error: 'sem resposta', table_count: null });
    expect(dentro).toMatchObject({ reachable: true, table_count: 10, total_rows: 100 });
    expect(dentro).not.toHaveProperty('error');
  });

  it('erro da edge vira linha fora do ar, com o motivo', async () => {
    db.setInvokeImpl(() => ({ data: null, error: new Error('proibido') }));
    const relatorio = await getDatahubHealth();
    expect(relatorio).toMatchObject({ overall_status: 'critical', reachable_count: 0 });
    for (const p of relatorio.projects) expect(p).toMatchObject({ reachable: false, error: 'proibido' });
  });

  it.each([
    [0, 'healthy'],
    [1, 'degraded'],
    [2, 'degraded'],
    [3, 'critical'],
    [5, 'critical'],
  ])('overall_status com %i banco(s) fora é %s', async (fora, esperado) => {
    bancosFora(fora);
    expect((await getDatahubHealth()).overall_status).toBe(esperado);
  });
});
