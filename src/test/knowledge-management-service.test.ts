/**
 * knowledgeManagementService — o arquivo que serve a rota pública do Help Center.
 *
 * Tinha 5 escritas com o resultado descartado. A mais grave é o par de `markAsAnswer`:
 * marcar o post como resposta e resolver a thread são duas escritas independentes e
 * nenhuma era verificada. Falhando a segunda, a thread ficava com resposta aceita e
 * não resolvida — para sempre, sem sinal nenhum na tela.
 *
 * `getHelpCenterBySlug` já estava correta e é a referência dentro do próprio arquivo.
 *
 * Convenção aplicada (etapa 208): escrita de dado do usuário lança; contador de
 * visualização continua best-effort, com `logger.error`.
 *
 * Limite conhecido do mock compartilhado: ele responde o mesmo para leitura e escrita
 * da mesma tabela. Por isso o contador de visualização é exercido em `getThread`, que
 * lê de `forum_threads_safe` e escreve em `forum_threads` — duas tabelas distintas.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('kb-management').client };
});

// O servico usa o dual client (ADR-006); mesma instancia do mock compartilhado.
vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('kb-management').client };
});

const mocks = vi.hoisted(() => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/logger', () => ({ logger: mocks.logger }));

import { getThread, markAsAnswer } from '@/services/knowledgeManagementService';

const db = getSharedSupabaseMock('kb-management');
const RLS = { message: 'new row violates row-level security policy', code: '42501' };

beforeEach(() => {
  db.reset();
  db.setResult({ data: [], error: null });
  mocks.logger.error.mockReset();
});

describe('markAsAnswer — o par que não é atômico', () => {
  it('relata o estado parcial quando a thread não resolve, em vez de dizer "Marcada"', async () => {
    db.setTableResult('forum_posts', { data: null, error: null });
    db.setTableResult('forum_threads', { data: null, error: RLS });

    await expect(markAsAnswer('p1', 't1')).rejects.toThrow(
      /Resposta marcada, mas a thread não foi resolvida/,
    );

    // A prova de que o estado parcial é real e foi relatado: o primeiro update
    // chegou a ser enviado antes da falha do segundo.
    expect(db.calls.from).toHaveBeenCalledWith('forum_posts');
    expect(db.calls.update).toHaveBeenCalledWith({ is_answer: true });
    expect(db.calls.from).toHaveBeenCalledWith('forum_threads');
  });

  it('propaga a falha do primeiro update sem tocar a thread', async () => {
    db.setTableResult('forum_posts', { data: null, error: RLS });

    await expect(markAsAnswer('p1', 't1')).rejects.toMatchObject({ code: '42501' });
    expect(db.calls.from).not.toHaveBeenCalledWith('forum_threads');
  });

  it('resolve sem erro quando as duas escritas passam', async () => {
    db.setTableResult('forum_posts', { data: null, error: null });
    db.setTableResult('forum_threads', { data: null, error: null });

    await expect(markAsAnswer('p1', 't1')).resolves.toBeUndefined();
  });
});

describe('getThread — contador de visualização é best-effort, mas observável', () => {
  it('devolve a thread mesmo com o contador recusado, e registra o erro', async () => {
    db.setTableResult('forum_threads_safe', {
      data: { id: 't1', help_center_id: 'hc1', title: 'Dúvida', view_count: 7 },
      error: null,
    });
    db.setTableResult('forum_threads', { data: null, error: RLS });

    const thread = await getThread('t1');

    expect(thread).toMatchObject({ id: 't1' });
    expect(mocks.logger.error).toHaveBeenCalledWith('forum.thread.viewCount.failed', {
      threadId: 't1',
      error: RLS.message,
    });
  });

  it('não registra erro quando o contador passa', async () => {
    db.setTableResult('forum_threads_safe', { data: { id: 't1', view_count: 1 }, error: null });
    db.setTableResult('forum_threads', { data: null, error: null });

    await getThread('t1');

    expect(mocks.logger.error).not.toHaveBeenCalled();
  });
});
