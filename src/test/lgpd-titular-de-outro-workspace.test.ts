import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { z } from 'zod';

/**
 * E04-LG-2: o admin de um workspace exportava, apagava ou anonimizava os dados de um
 * titular de outro, bastando mandar o `target_user_id`.
 */
const ADMIN = '11111111-1111-4111-8111-111111111111';
const TITULAR = '22222222-2222-4222-8222-222222222222';
const TABELAS_DE_DADOS = ['agent_memories', 'sessions', 'traces', 'agent_eval_runs'];

const h = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
  filiacoes: [] as string[],
  proprios: [] as string[],
  erro: null as null | { message: string },
  tabelas: [] as string[],
  consultas: [] as Array<{ tabela: string; filtros: Record<string, unknown> }>,
  consentimentos: [] as Array<{ workspace_id: string | null }>,
  upserts: 0,
}));

const admin = {
  // A exportacao do proprio titular inclui a conta de acesso.
  auth: {
    admin: {
      getUserById: async () => ({
        data: { user: { email: 'titular@exemplo.com', created_at: null, last_sign_in_at: null, user_metadata: {} } },
        error: null,
      }),
      updateUserById: async () => ({ data: { user: {} }, error: null }),
    },
  },
  from: (table: string) => {
    h.tabelas.push(table);
    const filtros: Record<string, unknown> = {};
    let columns = '';
    h.consultas.push({ tabela: table, filtros });
    const rows = () => {
      if (table === 'workspace_members') return h.filiacoes.map((w) => ({ workspace_id: w }));
      if (table === 'workspaces')
        return h.proprios.filter((w) => w !== filtros.neq).map((id) => ({ id }));
      if (table === 'consent_records') return h.consentimentos;
      return [];
    };
    const builder = {
      select: (c: string) => ((columns = c), builder),
      insert: () => builder,
      delete: () => builder,
      update: () => builder,
      upsert: () => (h.upserts++, builder),
      order: () => builder,
      eq: (c: string, v: unknown) => ((filtros[c] = v), builder),
      match: (f: Record<string, unknown>) => (Object.assign(filtros, f), builder),
      neq: (_c: string, v: unknown) => ((filtros.neq = v), builder),
      limit: () => builder,
      // Exportacao pagina com .range(from, to); sem isso a leitura quebrava em 500.
      range: (_de: number, ate: number) => ((filtros._ate = ate), builder),
      maybeSingle: async () => ({ data: columns === 'role' ? { role: 'admin' } : null }),
      then: (ok: (v: unknown) => unknown) =>
        ok(
          table === 'workspace_members' && h.erro
            ? { data: null, error: h.erro }
            : { data: rows(), count: 0, error: null },
        ),
    };
    return builder;
  },
};

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (fn: (req: Request) => Promise<Response>) => {
    h.handler = fn;
  },
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, fn: unknown) => fn,
}));
vi.mock('../../supabase/functions/_shared/mod.ts', () => ({
  z,
  getCorsHeaders: () => ({}),
  handleCorsPreflight: () => new Response(null),
  jsonResponse: (_req: Request, body: unknown) => new Response(JSON.stringify(body)),
  errorResponse: (_req: Request, error: string, status: number) =>
    new Response(JSON.stringify({ error }), { status }),
  authenticateRequest: async () => ({
    user: { id: ADMIN },
    supabaseAdmin: admin,
    workspaceId: 'ws-a',
    error: null,
  }),
  checkRateLimit: async () => ({ allowed: true }),
  createRateLimitResponse: () => new Response(null, { status: 429 }),
  getRateLimitIdentifier: () => 'teste',
  RATE_LIMITS: { heavy: {} },
  parseBody: async (req: Request, schema: z.ZodType) => ({
    data: schema.parse(await req.json()),
  }),
}));

const pedir = (action: string, target = TITULAR, extra: Record<string, unknown> = {}) =>
  h.handler!(
    new Request('http://edge', {
      method: 'POST',
      body: JSON.stringify({ action, target_user_id: target, ...extra }),
    }),
  );

beforeAll(async () => {
  // Caminho em variável: o tsc do app não deve seguir o código Deno da edge.
  const edge = '../../supabase/functions/lgpd-manager/index.ts';
  await import(/* @vite-ignore */ edge);
});

beforeEach(() => {
  h.filiacoes = ['ws-a'];
  h.proprios = [];
  h.erro = null;
  h.tabelas = [];
  h.consultas = [];
  h.consentimentos = [];
  h.upserts = 0;
});

describe('lgpd-manager — titular de outro workspace', () => {
  it.each([
    ['é só de outro workspace', ['ws-b'], []],
    ['também está em outro workspace', ['ws-a', 'ws-b'], []],
    ['é dono de outro workspace sem filiação nele', ['ws-a'], ['ws-b']],
    ['não tem filiação nenhuma', [], []],
  ])('recusa quando o titular %s', async (_caso, filiacoes, proprios) => {
    h.filiacoes = filiacoes;
    h.proprios = proprios;
    for (const action of ['export_data', 'delete_data', 'anonymize']) {
      expect((await pedir(action)).status, action).toBe(403);
    }
    expect(h.tabelas.filter((t) => TABELAS_DE_DADOS.includes(t))).toEqual([]);
  });

  it('atende titular que só pertence a este workspace', async () => {
    expect((await pedir('export_data')).status).toBe(200);
  });

  // Ex-membro de outro workspace incluído neste passa na checagem de filiação.
  it.each([
    'export_data',
    'delete_data',
    'anonymize',
    'list_consents',
    'list_deletion_requests',
    'consent_revoke',
  ])('sobre terceiro, %s só alcança linhas deste workspace', async (action) => {
    expect((await pedir(action, TITULAR, { purpose: 'marketing' })).status).toBe(200);
    const doTitular = h.consultas.filter((c) => c.filtros.user_id === TITULAR);
    const dados = doTitular.filter((c) => c.tabela !== 'workspace_members');
    expect(dados.length).toBeGreaterThan(0);
    for (const c of dados) expect(c.filtros.workspace_id, c.tabela).toBe('ws-a');
  });

  it('o próprio titular alcança os dados sem recorte de workspace', async () => {
    for (const action of ['export_data', 'delete_data', 'anonymize']) {
      expect((await pedir(action, ADMIN)).status, action).toBe(200);
    }
    const dados = h.consultas.filter(
      (c) => TABELAS_DE_DADOS.includes(c.tabela) && c.filtros.user_id === ADMIN,
    );
    expect(dados.length).toBeGreaterThan(0);
    for (const c of dados) expect(c.filtros.workspace_id, c.tabela).toBeUndefined();
  });

  it.each(['ws-b', null])(
    'não sobrescreve consentimento dado fora deste workspace (%s)',
    async (workspace) => {
      h.consentimentos = [{ workspace_id: workspace }];
      expect((await pedir('consent_grant', TITULAR, { purpose: 'marketing' })).status).toBe(403);
      expect(h.upserts).toBe(0);
    },
  );

  it('renova consentimento dado neste workspace', async () => {
    h.consentimentos = [{ workspace_id: 'ws-a' }];
    expect((await pedir('consent_grant', TITULAR, { purpose: 'marketing' })).status).toBe(200);
    expect(h.upserts).toBe(1);
  });

  it('o próprio titular continua atendido, mesmo em dois workspaces', async () => {
    h.filiacoes = ['ws-a', 'ws-b'];
    expect((await pedir('export_data', ADMIN)).status).toBe(200);
  });

  it('falha fechado se não conseguir ler as filiações do titular', async () => {
    h.erro = { message: 'timeout' };
    expect((await pedir('export_data')).status).toBe(500);
    expect(h.tabelas.filter((t) => TABELAS_DE_DADOS.includes(t))).toEqual([]);
  });
});
