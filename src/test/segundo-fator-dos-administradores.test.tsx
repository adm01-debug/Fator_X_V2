/**
 * O painel existe para responder "quem ainda esta sem segundo fator" ao administrador. O que se
 * prende aqui: so administrador ve; quem tem `enabled` e `last_verified_at` aparece Ativo; quem nao
 * tem aparece Sem 2FA; e o estado do segundo fator vem de `get_workspace_2fa_status`.
 *
 * A leitura direta de `user_2fa` foi trocada por essa RPC porque a policy `user_2fa_own_select` so
 * devolve a linha do proprio usuario: pelo caminho antigo todo administrador aparecia "Sem 2FA".
 */
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isAdmin: true,
  papeis: vi.fn(),
  donos: vi.fn(),
  administradores: vi.fn(),
  membros: vi.fn(),
  fatores: vi.fn(),
}));

vi.mock('@/hooks/useRBAC', () => ({ useRBAC: () => ({ isAdmin: mocks.isAdmin }) }));

vi.mock('@/hooks/useCurrentWorkspace', () => ({
  useCurrentWorkspace: () => ({ workspaceId: 'ws-1', loading: false }),
}));

// ADR 006: todo `from()` sai pelo client externo; o client de auth fica so para `auth.*`.
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    rpc: (nome: string, args: unknown) =>
      nome === 'get_workspace_2fa_status' ? mocks.fatores(args) : Promise.reject(new Error(nome)),
    from: (tabela: string) => {
      if (tabela === 'user_roles') return { select: () => ({ eq: () => mocks.papeis() }) };
      if (tabela === 'workspaces') return { select: () => ({ eq: () => mocks.donos() }) };
      if (tabela === 'workspace_members') {
        return { select: () => ({ eq: () => ({ in: () => mocks.administradores() }) }) };
      }
      if (tabela === 'workspace_members_directory') {
        return { select: () => ({ in: () => mocks.membros() }) };
      }
      throw new Error('tabela inesperada: ' + tabela);
    },
  },
}));

import { SegundoFatorDosAdministradores } from '@/components/security/SegundoFatorDosAdministradores';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';

describe('Segundo fator dos administradores', () => {
  beforeEach(() => {
    mocks.isAdmin = true;
    mocks.papeis.mockResolvedValue({ data: [{ user_id: A }, { user_id: B }], error: null });
    mocks.donos.mockResolvedValue({ data: [], error: null });
    mocks.administradores.mockResolvedValue({ data: [], error: null });
    mocks.membros.mockResolvedValue({
      data: [
        { user_id: A, name: 'Ana', email: 'ana@example.invalid' },
        { user_id: B, name: 'Bruno', email: 'bruno@example.invalid' },
      ],
      error: null,
    });
    mocks.fatores.mockResolvedValue({
      data: [
        { user_id: A, enabled: true, last_verified_at: '2026-12-30T10:00:00Z' },
        { user_id: B, enabled: false, last_verified_at: null },
      ],
      error: null,
    });
  });

  it('nao aparece para quem nao e administrador', async () => {
    mocks.isAdmin = false;
    const { container } = render(<SegundoFatorDosAdministradores />);
    expect(container).toBeEmptyDOMElement();
    expect(mocks.papeis).not.toHaveBeenCalled();
  });

  it('mostra cada administrador com o estado real do segundo fator', async () => {
    render(<SegundoFatorDosAdministradores />);
    await waitFor(() => expect(screen.getByText('Ana')).toBeTruthy());
    expect(screen.getByText('Bruno')).toBeTruthy();
    expect(screen.getByText('Ativo')).toBeTruthy();
    expect(screen.getByText('Sem 2FA')).toBeTruthy();
    expect(screen.getByText(/1 de 2 administrador/)).toBeTruthy();
    expect(mocks.fatores).toHaveBeenCalledWith({ _workspace_id: 'ws-1' });
  });

  it('quem administra pelo papel no espaco entra na lista mesmo sem user_roles', async () => {
    mocks.papeis.mockResolvedValue({ data: [{ user_id: A }], error: null });
    mocks.administradores.mockResolvedValue({ data: [{ user_id: B }], error: null });
    render(<SegundoFatorDosAdministradores />);
    await waitFor(() => expect(screen.getByText('Bruno')).toBeTruthy());
    expect(screen.getByText('Ana')).toBeTruthy();
  });

  it('RPC barrada nao vira "sem segundo fator": o painel mostra o erro', async () => {
    mocks.fatores.mockResolvedValue({ data: null, error: { message: 'permission denied' } });
    render(<SegundoFatorDosAdministradores />);
    await waitFor(() => expect(screen.getByText(/permission denied/)).toBeTruthy());
    expect(screen.queryByText('Sem 2FA')).toBeNull();
    expect(screen.queryByText('Ana')).toBeNull();
  });

  it('lista vazia de administradores nao some em silencio', async () => {
    mocks.papeis.mockResolvedValue({ data: [], error: null });
    render(<SegundoFatorDosAdministradores />);
    await waitFor(() =>
      expect(screen.getByText('Nenhum administrador cadastrado.')).toBeTruthy(),
    );
  });
});