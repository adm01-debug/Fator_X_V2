/**
 * Família notebook — `notebooksService`, `noteTemplatesService`, `noteVersionsService`.
 *
 * Os três arquivos foram escritos copiando o mesmo esqueleto, inclusive os pontos em
 * que o erro do banco era descartado. Os dois casos que mais custam:
 *
 * - `ensureWorkspaceKb`: consulta recusada deixava `kb` indefinido e o código seguia
 *   criando uma SEGUNDA knowledge_base para o mesmo workspace.
 * - `diffAgainstCurrent`: consulta recusada devolvia `[]`, e a tela mostrava a versão
 *   histórica da nota como idêntica à atual.
 *
 * Convenção aplicada (etapa 208): leitura e escrita lançam; `log_audit_entry` continua
 * best-effort, mas com `logger.error` — `catch {}` vazio é proibido.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('notebooks-service').client };
});

const rpc = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));

const logger = { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() };
vi.mock('@/lib/logger', () => ({ logger }));

const db = getSharedSupabaseMock('notebooks-service');
const RLS = { message: 'permission denied', code: '42501' };

describe('família notebook', () => {
  beforeEach(() => {
    db.reset();
    db.setResult({ data: [], error: null });
    rpc.mockReset();
    rpc.mockResolvedValue({ data: null, error: null });
    logger.error.mockReset();
  });

  describe('notebooksService.listNotebooks', () => {
    it('lança quando a contagem de documentos falha, em vez de mostrar "0" em todo notebook', async () => {
      db.setTableResult('collections', {
        data: [{ id: 'nb1', name: 'Jurídico' }],
        error: null,
      });
      db.setTableResult('documents', { data: null, error: RLS });
      const { listNotebooks } = await import('@/services/notebooksService');

      await expect(listNotebooks('ws1')).rejects.toMatchObject({ code: '42501' });
    });
  });

  describe('notebooksService.createNotebook', () => {
    it('lança ao buscar a KB do workspace, em vez de criar uma segunda', async () => {
      db.setTableResult('knowledge_bases', { data: null, error: RLS });
      const { createNotebook } = await import('@/services/notebooksService');

      await expect(
        createNotebook('ws1', {
          name: 'Novo',
          description: null,
          icon: null,
          color: null,
        } as never),
      ).rejects.toMatchObject({ code: '42501' });
      // A prova de que não criou a segunda KB: o insert nunca foi alcançado.
      expect(db.calls.insert).not.toHaveBeenCalled();
    });
  });

  describe('noteVersionsService.diffAgainstCurrent', () => {
    it('lança quando a consulta da versão falha, em vez de dizer "nenhuma diferença"', async () => {
      db.setTableResult('notebook_note_versions', { data: null, error: RLS });
      const { diffAgainstCurrent } = await import('@/services/noteVersionsService');

      await expect(diffAgainstCurrent('v1')).rejects.toMatchObject({ code: '42501' });
    });

    it('devolve [] quando a versão realmente não existe', async () => {
      db.setTableResult('notebook_note_versions', { data: null, error: null });
      const { diffAgainstCurrent } = await import('@/services/noteVersionsService');

      await expect(diffAgainstCurrent('inexistente')).resolves.toEqual([]);
    });
  });

  describe('noteVersionsService.restoreVersion — auditoria', () => {
    it('restaura a versão mesmo com a trilha falhando, mas registra o erro', async () => {
      db.setTableResult('notebook_note_versions', {
        data: {
          id: 'v1',
          note_id: 'n1',
          version_number: 3,
          title: 'T',
          body_md: 'corpo',
          tags: [],
        },
        error: null,
      });
      db.setTableResult('notebook_notes', {
        data: {
          id: 'n1',
          workspace_id: 'ws1',
          collection_id: 'c1',
          title: 'T',
          body_md: 'corpo',
          tags: [],
        },
        error: null,
      });
      db.setTableResult('knowledge_links', { data: null, error: null });
      rpc.mockResolvedValue({ data: null, error: { message: 'function does not exist' } });
      const { restoreVersion } = await import('@/services/noteVersionsService');

      await expect(restoreVersion('v1')).resolves.toBeUndefined();
      expect(logger.error).toHaveBeenCalledWith('audit.note.version.failed', {
        error: 'function does not exist',
      });
    });
  });
});
