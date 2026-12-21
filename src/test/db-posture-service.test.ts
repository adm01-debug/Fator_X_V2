import { describe, expect, it, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { rpc: mocks.rpc },
}));

const WS = '11111111-1111-1111-1111-111111111111';

import {
  TABELAS_AUTOMACAO_COM_RLS,
  classificarErro,
  cobrirTabelasAutomacao,
  lerFuncoesExpostas,
  lerPoliticasAutomacao,
} from '@/services/dbPostureService';

beforeEach(() => vi.clearAllMocks());

describe('classificarErro', () => {
  it('sem erro é ok', () => {
    expect(classificarErro(null)).toBe('ok');
  });

  it('42P01, 42883 e PGRST202 significam objeto ausente, não falha', () => {
    expect(classificarErro({ code: '42P01' })).toBe('ausente');
    expect(classificarErro({ code: '42883' })).toBe('ausente');
    expect(classificarErro({ code: 'PGRST202' })).toBe('ausente');
    expect(classificarErro({ code: 'PGRST205' })).toBe('ausente');
  });

  it('42501 é o guard de administrador do workspace negando', () => {
    expect(classificarErro({ code: '42501' })).toBe('sem_permissao');
    expect(classificarErro({ message: 'permission denied for view x' })).toBe('sem_permissao');
  });

  it('mensagem do PostgREST sem código ainda identifica ausência', () => {
    expect(
      classificarErro({ message: 'Could not find the table \'public._audit_rls_automation\'' }),
    ).toBe('ausente');
  });

  it('erro de verdade devolve null para a camada acima estourar', () => {
    expect(classificarErro({ code: '08006', message: 'connection failure' })).toBeNull();
  });
});

describe('lerFuncoesExpostas', () => {
  it('normaliza os campos unknown do types.ts e marca needs_review', async () => {
    mocks.rpc.mockResolvedValue({
      data: [
        {
          function_name: 'insert_audit_log',
          schema: 'public',
          has_search_path: false,
          needs_review: true,
          comment: null,
        },
        {
          function_name: 'mask_email',
          schema: 'public',
          has_search_path: true,
          needs_review: false,
          comment: 'helper',
        },
      ],
      error: null,
    });

    const r = await lerFuncoesExpostas(WS);

    expect(mocks.rpc).toHaveBeenCalledWith('admin_audit_security_definer', {
      p_workspace: WS,
    });
    expect(r.disponibilidade).toBe('ok');
    expect(r.linhas).toHaveLength(2);
    expect(r.linhas[0]).toEqual({
      function_name: 'insert_audit_log',
      schema: 'public',
      has_search_path: false,
      needs_review: true,
      comment: null,
    });
  });

  it('view ausente devolve disponibilidade em vez de lista vazia silenciosa', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202' } });

    const r = await lerFuncoesExpostas(WS);

    expect(r).toEqual({
      objeto: 'admin_audit_security_definer',
      disponibilidade: 'ausente',
      linhas: [],
    });
  });

  it('erro não classificável sobe', async () => {
    const error = { code: '08006', message: 'connection failure' };
    mocks.rpc.mockResolvedValue({ data: null, error });

    await expect(lerFuncoesExpostas(WS)).rejects.toBe(error);
  });
});

describe('lerPoliticasAutomacao', () => {
  it('lê a view de políticas e normaliza cmd', async () => {
    mocks.rpc.mockResolvedValue({
      data: [
        { schemaname: 'public', tablename: 'queue_items', policyname: 'ws_select', cmd: 'SELECT' },
      ],
      error: null,
    });

    const r = await lerPoliticasAutomacao(WS);

    expect(mocks.rpc).toHaveBeenCalledWith('admin_audit_rls_automation', {
      p_workspace: WS,
    });
    expect(r.disponibilidade).toBe('ok');
    expect(r.linhas[0].tablename).toBe('queue_items');
  });

  it('guard de administrador é reportado como sem_permissao', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: '42501' } });

    const r = await lerPoliticasAutomacao(WS);

    expect(r.disponibilidade).toBe('sem_permissao');
  });
});

describe('cobrirTabelasAutomacao', () => {
  it('cobre as 15 tabelas da migration e aponta as sem política', () => {
    const cobertura = cobrirTabelasAutomacao([
      { schemaname: 'public', tablename: 'queue_items', policyname: 'a', cmd: 'SELECT' },
      { schemaname: 'public', tablename: 'queue_items', policyname: 'b', cmd: 'INSERT' },
    ]);

    expect(cobertura).toHaveLength(TABELAS_AUTOMACAO_COM_RLS.length);
    expect(TABELAS_AUTOMACAO_COM_RLS).toHaveLength(15);

    const queue = cobertura.find((c) => c.tabela === 'queue_items');
    expect(queue?.semPolitica).toBe(false);
    expect(queue?.comandos).toEqual(['INSERT', 'SELECT']);

    expect(cobertura.filter((c) => c.semPolitica)).toHaveLength(14);
  });

  it('lista vazia marca todas as tabelas como sem política', () => {
    const cobertura = cobrirTabelasAutomacao([]);
    expect(cobertura.every((c) => c.semPolitica)).toBe(true);
  });

  it('ALL conta como cobertura e não duplica comando', () => {
    const cobertura = cobrirTabelasAutomacao([
      { schemaname: 'public', tablename: 'batch_jobs', policyname: 'a', cmd: 'ALL' },
      { schemaname: 'public', tablename: 'batch_jobs', policyname: 'b', cmd: 'all' },
    ]);
    const batch = cobertura.find((c) => c.tabela === 'batch_jobs');
    expect(batch?.comandos).toEqual(['ALL']);
  });
});
