/**
 * A aba Saúde chamava `cerebro-brain` com `reindex_kb`, ação que a edge não tem: o
 * botão falhava sempre. O que existe é reprocessar as pendências de embedding do
 * workspace pelo `rag-embed-backfill`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mocks = vi.hoisted(() => ({
  brain: vi.fn(),
  invoke: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

vi.mock('@/services/cerebroService', () => ({ invokeCerebroBrain: mocks.brain }));
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { functions: { invoke: mocks.invoke } },
}));
vi.mock('@/hooks/useCurrentWorkspace', () => ({
  useCurrentWorkspace: () => ({ workspaceId: 'ws-1', loading: false }),
}));
vi.mock('sonner', () => ({
  toast: { success: mocks.success, error: mocks.error, info: mocks.info },
}));

import { KnowledgeHealthTab } from '@/components/super-cerebro/KnowledgeHealthTab';

const saude = (pending: number) => ({
  chunks: { done: 1, pending, failed: 0 },
  items: [
    { id: 'kb-1', name: 'Base', type: 'knowledge_base', freshness: 'stale', daysSinceUpdate: 40 },
  ],
});

function abrir() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <KnowledgeHealthTab />
    </QueryClientProvider>,
  );
}

const botao = () => screen.findByRole('button', { name: /reprocessar pendências/i });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.brain.mockResolvedValue(saude(3));
});

describe('KnowledgeHealthTab — reprocessar pendências', () => {
  it('chama o rag-embed-backfill com o workspace e informa o resultado', async () => {
    mocks.invoke.mockResolvedValue({ data: { ok: true, processed: 3, failed: 0 }, error: null });
    abrir();
    fireEvent.click(await botao());

    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('3 item(ns) vetorizado(s)'));
    expect(mocks.invoke).toHaveBeenCalledWith('rag-embed-backfill', {
      headers: { 'x-workspace-id': 'ws-1' },
      body: { workspace_id: 'ws-1' },
    });
    expect(mocks.brain).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'reindex_kb' }));
  });

  it('mostra o erro devolvido pela edge, sem anunciar sucesso', async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: new Error('falhou na edge') });
    abrir();
    fireEvent.click(await botao());

    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('falhou na edge'));
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it('sem trecho pendente não oferece botão', async () => {
    mocks.brain.mockResolvedValue(saude(0));
    abrir();
    await screen.findByText('Base');
    expect(screen.queryByRole('button', { name: /reprocessar|reindexar/i })).toBeNull();
  });
});
