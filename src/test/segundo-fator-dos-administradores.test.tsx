/**
 * O painel existe para responder "quem ainda está sem segundo fator" ao administrador. O que se
 * prende aqui: só administrador vê, quem tem `enabled` e `last_verified_at` aparece Ativo, quem não
 * tem aparece Sem 2FA, e a RLS barrando a leitura NÃO vira "sem segundo fator" (o erro é engolido
 * linha a linha; o que não vem é tratado como não confirmado).
 */
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isAdmin: true,
  papeis: vi.fn(),
  membros: vi.fn(),
  doisFatores: vi.fn(),
}));

vi.mock('@/hooks/useRBAC', () => ({ useRBAC: () => ({ isAdmin: mocks.isAdmin }) }));

// ADR 006: todo `from()` sai pelo client externo; o client de auth fica só para `auth.*`.
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: {
    from: (tabela: string) => {
      if (tabela === 'user_2fa') {
        return {
          select: () => ({
            eq: (_col: string, id: string) => ({ maybeSingle: () => mocks.doisFatores(id) }),
          }),
        };
      }
      if (tabela === 'user_roles') {
        return { select: () => ({ eq: () => mocks.papeis() }) };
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
    mocks.papeis.mockResolvedValue({
      data: [{ user_id: A }, { user_id: B }],
      error: null,
    });
    mocks.membros.mockResolvedValue({
      data: [
        { user_id: A, name: 'Ana', email: 'ana@example.invalid' },
        { user_id: B, name: 'Bruno', email: 'bruno@example.invalid' },
      ],
      error: null,
    });
    mocks.doisFatores.mockImplementation((id: string) =>
      Promise.resolve(
        id === A
          ? { data: { user_id: A, enabled: true, last_verified_at: '2026-12-30T10:00:00Z' }, error: null }
          : { data: null, error: null },
      ),
    );
  });

  it('não aparece para quem não é administrador', async () => {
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
  });

  it('leitura barrada pela RLS não vira "sem segundo fator"', async () => {
    mocks.doisFatores.mockResolvedValue({ data: null, error: { message: 'permission denied' } });
    render(<SegundoFatorDosAdministradores />);
    await waitFor(() => expect(screen.getByText('Ana')).toBeTruthy());
    // Sem linha por permissão, o painel não afirma nada sobre nenhum dos dois.
    expect(screen.queryByText('Ativo')).toBeNull();
    expect(screen.getAllByText('Sem 2FA')).toHaveLength(2);
  });

  it('lista vazia de administradores não some em silêncio', async () => {
    mocks.papeis.mockResolvedValue({ data: [], error: null });
    render(<SegundoFatorDosAdministradores />);
    await waitFor(() =>
      expect(screen.getByText('Nenhum administrador cadastrado.')).toBeTruthy(),
    );
  });
});
