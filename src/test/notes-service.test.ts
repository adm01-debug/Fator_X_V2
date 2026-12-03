/**
 * notesService — etiqueta de nota e rede de links deixam de ser gravadas no escuro.
 *
 * O arquivo tinha 5 leituras com `const { data } = …` e 3 escritas com o resultado
 * descartado. O caso que mais custa ao usuário era `:195`: as etiquetas da nota eram
 * gravadas e ninguém conferia, então o usuário reabria a nota e as tags não estavam lá,
 * sem nenhum erro na tela.
 *
 * Convenção aplicada (a mesma da etapa 208): leitura e escrita destruturam `{ error }` e
 * lançam; `log_audit_entry` continua best-effort, mas com `logger.error` — handler vazio
 * é proibido, é a regra que `src/test/silent-error-guard.test.ts` já cobra nas edges.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('notes-service').client };
});

const rpc = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));

const logger = { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() };
vi.mock('@/lib/logger', () => ({ logger }));

const db = getSharedSupabaseMock('notes-service');

const NOTA = {
  id: 'n1',
  workspace_id: 'ws1',
  collection_id: 'c1',
  title: 'Nota',
  body_md: 'texto com #orcamento',
  tags: [] as string[],
} as never;

describe('notesService', () => {
  beforeEach(() => {
    db.reset();
    db.setResult({ data: [], error: null });
    rpc.mockReset();
    rpc.mockResolvedValue({ data: null, error: null });
    logger.error.mockReset();
    logger.warn.mockReset();
  });

  describe('syncNoteLinks', () => {
    it('lança quando a gravação das etiquetas é recusada, em vez de perder as tags', async () => {
      db.setTableResult('knowledge_links', { data: null, error: null });
      db.setTableResult('notebook_notes', {
        data: null,
        error: { message: 'new row violates row-level security policy', code: '42501' },
      });
      const { syncNoteLinks } = await import('@/services/notesService');

      await expect(syncNoteLinks(NOTA)).rejects.toMatchObject({ code: '42501' });
    });

    it('lança quando o delete das arestas antigas falha, em vez de duplicar a rede', async () => {
      db.setTableResult('knowledge_links', {
        data: null,
        error: { message: 'permission denied for table knowledge_links', code: '42501' },
      });
      const { syncNoteLinks } = await import('@/services/notesService');

      await expect(syncNoteLinks(NOTA)).rejects.toMatchObject({ code: '42501' });
      expect(db.calls.delete).toHaveBeenCalled();
    });

    it('grava as etiquetas extraídas do markdown quando o banco aceita', async () => {
      db.setTableResult('knowledge_links', { data: null, error: null });
      db.setTableResult('notebook_notes', { data: null, error: null });
      const { syncNoteLinks } = await import('@/services/notesService');

      await syncNoteLinks(NOTA);

      expect(db.calls.update).toHaveBeenCalledWith({ tags: ['orcamento'] });
      expect(db.calls.eq).toHaveBeenCalledWith('id', 'n1');
    });
  });

  describe('auditoria (log_audit_entry)', () => {
    it('não bloqueia o salvamento quando a trilha falha, mas registra o erro', async () => {
      db.setTableResult('knowledge_links', { data: null, error: null });
      db.setTableResult('notebook_notes', { data: null, error: null });
      rpc.mockResolvedValue({ data: null, error: { message: 'function does not exist' } });
      const { syncNoteLinks } = await import('@/services/notesService');

      await expect(syncNoteLinks(NOTA)).resolves.toBeUndefined();
      expect(rpc).toHaveBeenCalledWith(
        'log_audit_entry',
        expect.objectContaining({ p_action: 'note.linked' }),
      );
      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(logger.error).toHaveBeenCalledWith('audit.note.failed', {
        action: 'note.linked',
        error: 'function does not exist',
      });
    });
  });

  describe('listBacklinks', () => {
    it('lança quando a hidratação dos títulos falha, em vez de mostrar "(sem título)"', async () => {
      db.setTableResult('knowledge_links', {
        data: [
          {
            id: 'l1',
            source_type: 'note',
            source_id: 'n9',
            link_kind: 'wikilink',
            context: null,
            created_at: '2026-01-01T00:00:00Z',
          },
        ],
        error: null,
      });
      db.setTableResult('notebook_notes', {
        data: null,
        error: { message: 'permission denied for table notebook_notes', code: '42501' },
      });
      const { listBacklinks } = await import('@/services/notesService');

      await expect(listBacklinks('note', 'n1')).rejects.toMatchObject({ code: '42501' });
    });
  });
});
