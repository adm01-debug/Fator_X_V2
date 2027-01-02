/**
 * O banco tinha conceder papel e ajustar saldo, mas nenhuma tela chamava: sem gestor de TI,
 * o painel de créditos de IA recusava aprovar pedido, salvar regra e ajustar saldo para todos.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const { rpcCall, toast } = vi.hoisted(() => ({
  rpcCall: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock('@/lib/supabaseExtended', () => ({ rpcCall }));
vi.mock('sonner', () => ({ toast }));
// O Select do Radix não abre no jsdom; aqui basta um <select> com o mesmo contrato.
vi.mock('@/components/ui/select', () => ({
  Select: (p: { value: string; onValueChange: (v: string) => void; children: ReactNode }) => (
    <select data-testid="select" value={p.value} onChange={(e) => p.onValueChange(e.target.value)}>
      <option value="" />
      {p.children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: (p: { children: ReactNode }) => <>{p.children}</>,
  SelectItem: (p: { value: string; children: ReactNode }) => (
    <option value={p.value}>{p.children}</option>
  ),
}));

import { GestaoDaCarteira } from '@/components/creditos-ia/GestaoDaCarteira';
import { mensagemDaRecusa } from '@/services/carteiraGestaoService';

type Papeis = { gestor_ti: boolean; gestor_venda: boolean; concede_papel: boolean };

function montar(meus_papeis: Papeis, papeis: unknown[] = [], resposta: unknown = {}) {
  rpcCall.mockImplementation((fn: string) =>
    Promise.resolve(
      fn === 'ia_creditos_painel'
        ? {
            data: {
              meus_papeis,
              papeis,
              colaboradores: [{ dp_colaborador_id: 'dp-1', email: 'ana@exemplo.com', saldo: 500 }],
            },
            error: null,
          }
        : resposta,
    ),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GestaoDaCarteira />
    </QueryClientProvider>,
  );
}
const chamadas = (fn: string) => rpcCall.mock.calls.filter((c) => c[0] === fn);
const digitar = (rotulo: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value } });

beforeEach(() => vi.clearAllMocks());

describe('gestores da carteira', () => {
  it('avisa que ninguém é gestor de TI e concede o papel', async () => {
    montar({ gestor_ti: false, gestor_venda: false, concede_papel: true }, [], {
      data: { papel_id: 'p1', mudou: true },
      error: null,
    });
    expect(await screen.findByText(/Ninguém é gestor de TI ainda/)).toBeInTheDocument();
    const conceder = screen.getByRole('button', { name: 'Conceder papel' });
    expect(conceder).toBeDisabled();
    digitar(/E-mail do login/, ' ana@exemplo.com ');
    digitar(/Motivo \(vale/, 'responsável pela TI');
    fireEvent.click(conceder);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Papel concedido'));
    expect(chamadas('ia_creditos_definir_papel')[0][1]).toEqual({
      p_email: 'ana@exemplo.com',
      p_papel: 'gestor_ti',
      p_conceder: true,
      p_motivo: 'responsável pela TI',
    });
  });

  it('revoga só com motivo e ignora papel já revogado na lista', async () => {
    const base = { papel: 'gestor_ti', concedido_em: '2026-12-31', motivo: 'm' };
    montar(
      { gestor_ti: false, gestor_venda: false, concede_papel: true },
      [
        { ...base, email: 'ana@exemplo.com', revogado_em: null },
        { ...base, email: 'ex@exemplo.com', revogado_em: '2026-12-31' },
      ],
      { data: { papel_id: 'p1', mudou: true }, error: null },
    );
    const revogar = await screen.findByRole('button', { name: /Revogar papel de ana/ });
    expect(screen.queryByText('ex@exemplo.com')).toBeNull();
    expect(screen.queryByText(/Ninguém é gestor de TI ainda/)).toBeNull();
    expect(revogar).toBeDisabled();
    digitar(/Motivo \(vale/, 'saiu da área');
    fireEvent.click(revogar);
    await waitFor(() =>
      expect(chamadas('ia_creditos_definir_papel')[0]?.[1]).toMatchObject({
        p_conceder: false,
        p_motivo: 'saiu da área',
      }),
    );
  });

  it('quem só acompanha não vê formulário nenhum', async () => {
    montar({ gestor_ti: false, gestor_venda: true, concede_papel: false });
    await screen.findByText('Gestores da carteira');
    expect(screen.queryByRole('button', { name: 'Conceder papel' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ajustar saldo' })).toBeNull();
  });
});

describe('ajuste de saldo', () => {
  const gestor = { gestor_ti: true, gestor_venda: false, concede_papel: false };
  async function preencher() {
    await screen.findByRole('button', { name: 'Ajustar saldo' });
    fireEvent.change(screen.getByTestId('select'), { target: { value: 'dp-1' } });
    digitar(/^Tokens/, '-200');
    digitar(/Motivo do ajuste/, 'crédito em dobro');
    fireEvent.click(screen.getByRole('button', { name: 'Ajustar saldo' }));
  }

  it('manda retirada com motivo e troca a referência depois de lançar', async () => {
    montar(gestor, [], {
      data: { ajustado: -200, ja_feito: false, saldo_tokens: 300 },
      error: null,
    });
    await preencher();
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    await preencher();
    await waitFor(() => expect(chamadas('ia_creditos_ajustar')).toHaveLength(2));
    const [a, b] = chamadas('ia_creditos_ajustar').map((c) => c[1]);
    expect(a).toMatchObject({
      p_dp_colaborador_id: 'dp-1',
      p_tokens: -200,
      p_motivo: 'crédito em dobro',
    });
    expect(b.p_referencia).not.toBe(a.p_referencia);
  });

  it('mostra o motivo da recusa e repete com a mesma referência', async () => {
    montar(gestor, [], {
      data: null,
      error: { code: '42501', message: 'ia_creditos_ajustar: outra pessoa precisa ajustar' },
    });
    await preencher();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('outra pessoa precisa ajustar'));
    await preencher();
    await waitFor(() => expect(chamadas('ia_creditos_ajustar')).toHaveLength(2));
    const [a, b] = chamadas('ia_creditos_ajustar').map((c) => c[1]);
    expect(b.p_referencia).toBe(a.p_referencia);
  });

  it('recusa sem texto ainda vira mensagem', () => {
    expect(mensagemDaRecusa({})).toBe('Falha na carteira de IA.');
  });
});
