/**
 * `doc-parse` grava com service_role, então a RLS não protege nada: o handler precisa
 * conferir a coleção e o caminho do arquivo, e gravar workspace_id/user_id — sem eles
 * a RLS de leitura esconde o documento de todo mundo.
 *
 * Roda o handler real com os imports remotos do Deno e o banco simulados.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const USER = '11111111-1111-4111-8111-111111111111';
const OUTRO = '22222222-2222-4222-8222-222222222222';
const INGESTAO = '33333333-3333-4333-8333-333333333333';
const COLECAO = '44444444-4444-4444-8444-444444444444';
const WS = '55555555-5555-4555-8555-555555555555';
const CAMINHO = `${USER}/${INGESTAO}/contrato.docx`;

const estado = vi.hoisted(() => ({
  handler: null as null | ((req: Request) => Promise<Response>),
  ingestao: {} as Record<string, unknown>,
  colecao: null as null | Record<string, unknown>,
  membro: false,
  baixados: [] as string[],
  inseridos: {} as Record<string, unknown>,
  existente: null as null | Record<string, unknown>,
  atualizados: [] as [string, unknown][],
  erroAuditoria: null as null | { message: string },
  arquivo: new Uint8Array(8),
}));
/** Começo de um ZIP, que é o que um DOCX é por dentro. */
const DOCX = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);

vi.mock('https://deno.land/std@0.168.0/http/server.ts', () => ({
  serve: (h: (req: Request) => Promise<Response>) => {
    estado.handler = h;
  },
}));

vi.mock('https://esm.sh/unzipit@1.4.3', () => ({
  unzip: async () => ({
    entries: {
      'word/document.xml': {
        text: async () => '<w:p ><w:t>Texto do contrato com mais de vinte letras.</w:t></w:p>',
      },
    },
  }),
}));

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', () => ({
  createClient: () => ({
    from: (tabela: string) => {
      const linha = () => {
        if (tabela === 'document_ingestions') return estado.ingestao;
        if (tabela === 'collections') return estado.colecao;
        if (tabela === 'documents') {
          return estado.inseridos.documents ? { id: 'doc-1' } : estado.existente;
        }
        return null;
      };
      const consulta = {
        select: () => consulta,
        eq: () => consulta,
        neq: () => consulta,
        update: (valor: unknown) => {
          estado.atualizados.push([tabela, valor]);
          return consulta;
        },
        insert: (valor: unknown) => {
          estado.inseridos[tabela] = valor;
          return consulta;
        },
        maybeSingle: async () => ({ data: linha(), error: null }),
        single: async () => ({ data: linha(), error: null }),
        then: (ok: (r: unknown) => unknown) =>
          ok({
            data: null,
            error: tabela === 'audit_events' ? estado.erroAuditoria : null,
            count: 1,
          }),
      };
      return consulta;
    },
    storage: {
      from: () => ({
        download: async (caminho: string) => {
          estado.baixados.push(caminho);
          return { data: { arrayBuffer: async () => estado.arquivo.slice().buffer }, error: null };
        },
      }),
    },
    functions: { invoke: async () => ({ data: null, error: null }) },
  }),
}));

vi.mock('../../supabase/functions/_shared/mod.ts', async () => {
  const { z } = await vi.importActual<typeof import('zod')>('zod');
  const responder = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  return {
    z,
    RATE_LIMITS: { heavy: {} },
    handleCorsPreflight: () => new Response(null),
    getCorsHeaders: () => ({}),
    jsonResponse: (_r: Request, body: unknown, status?: number) => responder(body, status),
    errorResponse: (_r: Request, error: string, status = 400) => responder({ error }, status),
    authenticateRequest: async () => ({
      user: { id: USER },
      supabase: {},
      workspaceId: WS,
      error: null,
    }),
    exigirCota: async () => null,
    parseBody: async (req: Request, schema: { parse: (v: unknown) => unknown }) => ({
      data: schema.parse(await req.json()),
      error: null,
    }),
    validateWorkspaceMembership: async (_db: unknown, userId: string, ws: string) =>
      estado.membro && userId === USER && ws === WS,
  };
});

vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, h: unknown) => h,
}));

function chamar(storagePath = CAMINHO, hash: string | undefined = 'a'.repeat(64)) {
  return estado.handler!(
    new Request('https://edge.local/doc-parse', {
      method: 'POST',
      body: JSON.stringify({
        ingestion_id: INGESTAO,
        collection_id: COLECAO,
        filename: 'contrato.docx',
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        storage_path: storagePath,
        content_hash: hash,
      }),
    }),
  );
}

beforeAll(async () => {
  vi.stubGlobal('Deno', { env: { get: () => 'x' } });
  // Caminho em variável: o tsc não segue o import para dentro do código Deno.
  const edge = '../../supabase/functions/doc-parse/index.ts';
  await import(/* @vite-ignore */ edge);
});

beforeEach(() => {
  estado.ingestao = { id: INGESTAO, user_id: USER, storage_path: CAMINHO };
  estado.colecao = { workspace_id: WS, user_id: OUTRO };
  estado.membro = true;
  estado.baixados = [];
  estado.inseridos = {};
  estado.existente = null;
  estado.atualizados = [];
  estado.erroAuditoria = null;
  estado.arquivo = DOCX;
});

describe('doc-parse — dono da coleção', () => {
  it('recusa coleção de outro usuário fora do workspace do chamador', async () => {
    estado.membro = false;
    expect((await chamar()).status).toBe(403);
    expect(estado.baixados).toEqual([]);
    expect(estado.inseridos).toEqual({});
  });

  it('recusa coleção sem workspace que é de outro usuário', async () => {
    estado.colecao = { workspace_id: null, user_id: OUTRO };
    expect((await chamar()).status).toBe(403);
    expect(estado.inseridos).toEqual({});
  });

  it('recusa coleção inexistente', async () => {
    estado.colecao = null;
    expect((await chamar()).status).toBe(404);
    expect(estado.inseridos).toEqual({});
  });
});

describe('doc-parse — caminho do arquivo', () => {
  it.each([
    ['de outro usuário', `${OUTRO}/${INGESTAO}/segredo.docx`],
    ['de outra ingestão', `${USER}/${OUTRO}/segredo.docx`],
    ['com ".."', `${USER}/${INGESTAO}/../../${OUTRO}/x/segredo.docx`],
    ['com ".." codificado', `${USER}/${INGESTAO}/%2E./%2e%2e/${OUTRO}/x/segredo.docx`],
    ['com barra invertida', `${USER}/${INGESTAO}/..\\..\\${OUTRO}\\segredo.docx`],
    ['com tab dentro do ".."', `${USER}/${INGESTAO}/.\t./.\t./${OUTRO}/segredo.docx`],
  ])('não baixa arquivo %s, mesmo gravado na ingestão', async (_caso, caminho) => {
    estado.ingestao.storage_path = caminho;
    expect((await chamar(caminho)).status).toBe(403);
    expect(estado.baixados).toEqual([]);
  });

  it('recusa caminho diferente do gravado na ingestão', async () => {
    expect((await chamar(`${USER}/${INGESTAO}/outro.docx`)).status).toBe(403);
    expect(estado.baixados).toEqual([]);
  });
});

describe('doc-parse — assinatura do arquivo', () => {
  it.each([
    ['executável', [0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0]],
    ['PDF dito DOCX', [0x25, 0x50, 0x44, 0x46, 0x2d, 0, 0, 0]],
  ])('%s com o tipo trocado é recusado antes de virar documento', async (_caso, bytes) => {
    estado.arquivo = new Uint8Array(bytes);
    expect((await chamar()).status).toBe(415);
    expect(estado.inseridos.documents).toBeUndefined();
    expect(JSON.stringify(estado.atualizados)).toContain('não é do tipo informado');
  });
});

describe('doc-parse — gravação', () => {
  it.each([
    ['de membro do workspace', { workspace_id: WS, user_id: OUTRO }],
    ['antiga, sem workspace, do próprio dono', { workspace_id: null, user_id: USER }],
  ])('coleção %s: documento e chunks saem com workspace_id e user_id', async (_caso, colecao) => {
    estado.colecao = colecao;
    expect((await chamar()).status).toBe(200);
    const dono = { workspace_id: colecao.workspace_id, user_id: USER };
    expect(estado.inseridos.documents).toMatchObject(dono);
    const chunks = estado.inseridos.chunks as unknown[];
    expect(chunks.length).toBeGreaterThan(0);
    for (const chunk of chunks) expect(chunk).toMatchObject(dono);
  });
});

describe('doc-parse — reenvio de arquivo já indexado', () => {
  const semHash = () => chamar(CAMINHO, undefined);
  const comHash = () => chamar();

  it.each([
    ['hash do cliente', comHash],
    ['hash do servidor', semHash],
  ])('%s: adota o documento sem dono em vez de deixá-lo invisível', async (_caso, enviar) => {
    estado.existente = { id: 'orfao', user_id: null, workspace_id: null };
    expect(await (await enviar()).json()).toMatchObject({ deduped: true, document_id: 'orfao' });
    const dono = { workspace_id: WS, user_id: USER };
    expect(estado.atualizados).toContainEqual(['documents', dono]);
    expect(estado.atualizados).toContainEqual(['chunks', dono]);
  });

  it('não troca o dono de documento que já tem um', async () => {
    estado.existente = { id: 'doc-alheio', user_id: OUTRO, workspace_id: WS };
    expect(await (await chamar()).json()).toMatchObject({ deduped: true });
    const tabelas = estado.atualizados.map(([tabela]) => tabela);
    expect(tabelas).not.toContain('documents');
    expect(tabelas).not.toContain('chunks');
  });

  // supabase-js não lança: antes, o `{ error }` do insert passava calado.
  it('falha ao auditar o reuso deixa rastro e não derruba a resposta', async () => {
    estado.existente = { id: 'doc-1', user_id: USER, workspace_id: WS };
    estado.erroAuditoria = { message: 'permission denied' };
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await (await chamar()).json()).toMatchObject({ deduped: true });
    expect(estado.inseridos.audit_events).toMatchObject({ workspace_id: WS, user_id: USER });
    expect(aviso).toHaveBeenCalledWith(expect.stringContaining('permission denied'));
    aviso.mockRestore();
  });
});
