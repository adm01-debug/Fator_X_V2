/**
 * §D1-I06 — o painel de conectores exibia "conectado/desconectado" sem nenhuma
 * acao. O teste garante que o cartao cria a instancia (connectService) e que a
 * instancia listada pode ser removida (disconnectService).
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const conectores = [
  {
    id: 'c1',
    slug: 'gmail',
    name: 'Gmail',
    description: 'Email',
    category: 'communication',
    auth_type: 'oauth',
    operations: [],
    supports_webhooks: false,
    status: 'active',
  },
];

const instancias: Array<Record<string, unknown>> = [];

const connectService = vi.fn(async (connectorId: string, name: string) => {
  const nova = { id: `i${instancias.length + 1}`, connector_id: connectorId, name, status: 'connected', usage_count: 0 };
  instancias.push(nova);
  return nova;
});
const disconnectService = vi.fn(async (id: string) => {
  const i = instancias.findIndex((x) => x.id === id);
  if (i >= 0) instancias.splice(i, 1);
});

vi.mock('@/services/connectorRegistryService', async () => {
  const real = await vi.importActual<Record<string, unknown>>('@/services/connectorRegistryService');
  return {
    ...real,
    listConnectors: vi.fn(async () => conectores),
    listInstances: vi.fn(async () => [...instancias]),
    connectService: (c: string, n: string) => connectService(c, n),
    disconnectService: (i: string) => disconnectService(i),
  };
});

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { ConnectorRegistryPanel } from '@/components/automation/ConnectorRegistryPanel';

beforeEach(() => {
  instancias.length = 0;
  vi.clearAllMocks();
});

describe('ConnectorRegistryPanel', () => {
  it('conecta o conector pelo cartao e depois desconecta', async () => {
    const user = userEvent.setup();
    render(<ConnectorRegistryPanel />);

    const conectar = await screen.findByRole('button', { name: /Conectar$/ });
    await user.click(conectar);

    const nome = await screen.findByLabelText('Nome da instância');
    await user.clear(nome);
    await user.type(nome, 'Gmail do comercial');
    await user.click(screen.getByRole('button', { name: /^Conectar$/ }));

    await waitFor(() => expect(connectService).toHaveBeenCalledWith('c1', 'Gmail do comercial'));
    expect(await screen.findByText('Gmail do comercial')).toBeInTheDocument();

    const desconectar = await screen.findByRole('button', { name: /Desconectar/ });
    await user.click(desconectar);

    await waitFor(() => expect(disconnectService).toHaveBeenCalledWith('i1'));
    await waitFor(() => expect(screen.queryByText('Gmail do comercial')).not.toBeInTheDocument());
  });
});