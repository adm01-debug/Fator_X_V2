/** Lote D4: telas que ganharam o que faltava (ata da transcrição e criação de fila). */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  invocar: vi.fn(),
  createQueue: vi.fn(async () => ({ id: 'f1' })),
  enqueue: vi.fn(async () => ({ id: 'i1' })),
  filas: [] as unknown[],
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock('sonner', () => ({ toast: h.toast }));
vi.mock('@/hooks/useCurrentWorkspace', () => ({ resolveWorkspaceIdAtual: async () => 'ws-1' }));
vi.mock('@/services/llmGatewayService', () => ({ invokeTracedFunction: h.invocar }));
vi.mock('@/services/queueManagerService', async () => ({
  ...(await import('@/services/presets/queuePresets')),
  listQueues: async () => h.filas,
  createQueue: h.createQueue,
  enqueue: h.enqueue,
  runQueueWorker: vi.fn(),
}));

import { AtaPanel } from '@/components/ai-studio/AtaPanel';
import { QueueMonitorPanel } from '@/components/automation/QueueMonitorPanel';

beforeEach(() => {
  vi.clearAllMocks();
  h.filas = [];
});

describe('ata da transcrição', () => {
  it('manda a transcrição ao gateway, no workspace ativo, e mostra a ata', async () => {
    h.invocar.mockResolvedValue({ content: 'Decisões: trocar o fornecedor' });
    render(<AtaPanel transcricao="Decidimos trocar o fornecedor." />);
    fireEvent.click(screen.getByRole('button', { name: 'Gerar ata' }));
    expect(await screen.findByText('Decisões: trocar o fornecedor')).toBeInTheDocument();
    const [funcao, corpo] = h.invocar.mock.calls[0];
    expect(funcao).toBe('llm-gateway');
    expect(corpo.workspace_id).toBe('ws-1');
    expect(corpo.messages.at(-1)).toEqual({ role: 'user', content: 'Decidimos trocar o fornecedor.' });
  });
});

describe('filas', () => {
  it('o modelo cria a fila de verdade', async () => {
    render(<QueueMonitorPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Criar fila Padrão' }));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith('Fila "Padrão" criada'));
    expect(h.createQueue).toHaveBeenCalledWith(expect.objectContaining({ name: 'Padrão' }));
  });

  it('só enfileira objeto JSON; texto solto é recusado com motivo', async () => {
    h.filas = [{ id: 'f1', name: 'Pedidos', strategy: 'fifo', is_paused: false, current_size: 0 }];
    render(<QueueMonitorPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar item' }));
    const campo = screen.getByLabelText('Dados do item para Pedidos, em JSON');
    fireEvent.change(campo, { target: { value: 'pedido 12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enfileirar' }));
    expect(h.toast.error).toHaveBeenCalled();
    expect(h.enqueue).not.toHaveBeenCalled();

    fireEvent.change(campo, { target: { value: '{"pedido": 12}' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enfileirar' }));
    await waitFor(() =>
      expect(h.enqueue).toHaveBeenCalledWith({ queue_id: 'f1', payload: { pedido: 12 } }),
    );
  });
});
