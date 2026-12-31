import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  abrirRetrato,
  type RetratoGravado,
} from '../../supabase/functions/_shared/forensicSnapshot';

const range = vi.fn();
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: () => ({ select: () => ({ eq: () => ({ order: () => ({ range }) }) }) }),
  },
}));

import { ConferirCadeiaForense } from '@/components/security/ConferirCadeiaForense';

async function trilha(passos: number): Promise<RetratoGravado[]> {
  const linhas: RetratoGravado[] = [];
  const registrar = abrirRetrato({
    banco: {
      from: () => ({
        select: () => ({
          limit: async () => ({ data: [], error: null }),
          eq: () => ({
            order: () => ({ limit: async () => ({ data: [], error: null }) }),
            limit: async () => ({ data: [], error: null }),
          }),
        }),
        insert: async (l: RetratoGravado) => {
          linhas.push(structuredClone(l));
          return { error: null };
        },
      }),
    },
    executionId: 'run-1',
    workspaceId: 'ws-1',
    limpar: (v) => v,
  });
  for (let i = 0; i < passos; i++) {
    await registrar({ tipo: 'tool_call', motivo: `p${i}`, antes: { i }, depois: { ok: true } });
  }
  return linhas;
}

async function conferir() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ConferirCadeiaForense executionId="run-1" />
    </QueryClientProvider>,
  );
  await userEvent.click(screen.getByRole('button', { name: /conferir conteúdo/i }));
}

describe('ConferirCadeiaForense', () => {
  beforeEach(() => range.mockReset());

  it('confirma a execução íntegra', async () => {
    range.mockResolvedValue({ data: await trilha(3), error: null });
    await conferir();
    expect(await screen.findByText(/Íntegra: 3 decisão/)).toBeInTheDocument();
  });

  it('acusa conteúdo alterado mesmo com os elos intactos', async () => {
    const linhas = await trilha(3);
    linhas[1].state_after = { ok: false };
    range.mockResolvedValue({ data: linhas, error: null });
    await conferir();
    expect(await screen.findByText(/a partir do passo 1/)).toBeInTheDocument();
  });

  it('não chama de íntegra uma execução que não veio', async () => {
    range.mockResolvedValue({ data: [], error: null });
    await conferir();
    expect(await screen.findByText(/Nenhuma decisão visível/)).toBeInTheDocument();
    expect(screen.queryByText(/Íntegra/)).not.toBeInTheDocument();
  });

  it('mostra a falha de leitura', async () => {
    range.mockResolvedValue({ data: null, error: { message: 'x' } });
    await conferir();
    expect(await screen.findByText(/Não foi possível ler/)).toBeInTheDocument();
  });

  it('lê a execução inteira quando ela passa de uma página', async () => {
    const linhas = await trilha(1002);
    range.mockImplementation(async (de: number, ate: number) => ({
      data: linhas.slice(de, ate + 1),
      error: null,
    }));
    await conferir();
    expect(await screen.findByText(/Íntegra: 1002/)).toBeInTheDocument();
    expect(range).toHaveBeenCalledTimes(2);
  });
});
