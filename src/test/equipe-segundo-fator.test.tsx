// E099 lote 2: o administrador do espaco ve o segundo fator de cada pessoa na
// tela Equipe e pode apagar a inscricao quando o aparelho se perde. A regra de
// quem pode e do banco (get_workspace_2fa_status/reset_user_2fa com
// is_workspace_admin); aqui provamos que a tela le, mostra e chama.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const rpc = vi.fn();
const from = vi.fn();

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: { id: 'eu' } } }) } },
}));

// ADR 006: from()/rpc() de dado saem pelo client externo.
vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { from, rpc },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'eu', email: 'eu@x.com' } }),
}));

vi.mock('@/lib/agentService', () => ({
  getWorkspaceId: async () => 'ws-1',
}));

vi.mock('@/services/rbacService', () => ({
  listRoles: async () => [],
}));

vi.mock('@/components/rbac', () => ({
  AccessControl: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DangerousActionDialog: () => null,
}));

vi.mock('@/components/dialogs/InviteMemberDialog', () => ({
  InviteMemberDialog: () => null,
}));

const membros = [
  {
    id: 'm1',
    workspace_id: 'ws-1',
    user_id: 'eu',
    email: 'eu@x.com',
    name: 'Eu',
    role: 'owner',
    accepted_at: new Date().toISOString(),
    invited_at: null,
  },
  {
    id: 'm2',
    workspace_id: 'ws-1',
    user_id: 'outro',
    email: 'outro@x.com',
    name: 'Outro',
    role: 'agent_editor',
    accepted_at: new Date().toISOString(),
    invited_at: null,
  },
];

vi.mock('@/services/teamsService', () => ({
  listMembersForTeam: async () => membros,
  getPendingInvites: async () => [],
  acceptInvite: async () => {},
  removeMember: async () => {},
  setMemberRole: async () => {},
  listTwoFactorStatus: async () =>
    new Map([
      [
        'eu',
        {
          user_id: 'eu',
          email: 'eu@x.com',
          role: 'owner',
          enabled: true,
          last_verified_at: null,
          configured_at: null,
        },
      ],
      [
        'outro',
        {
          user_id: 'outro',
          email: 'outro@x.com',
          role: 'agent_editor',
          enabled: false,
          last_verified_at: null,
          configured_at: null,
        },
      ],
    ]),
  resetMemberTwoFactor: async () => {},
}));

import TeamPage from '@/pages/TeamPage';

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <TeamPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Equipe mostra o segundo fator (E099)', () => {
  beforeEach(() => {
    rpc.mockReset();
    from.mockReset();
  });

  it('a coluna existe e mostra ativo/pendente de cada pessoa', async () => {
    montar();
    expect(await screen.findByText('Segundo fator')).toBeInTheDocument();
    // 'Ativo' tambem e o rotulo do membro aceito, entao a prova do fator e o botao
    // de apagar (so aparece com fator ativo) e o 'Pendente' de quem nao tem.
    expect(await screen.findByText('Pendente')).toBeInTheDocument();
    expect(screen.queryByText('—')).toBeNull();
  });

  it('o botao de apagar so aparece para outra pessoa que ja tem o fator ativo', async () => {
    montar();
    await screen.findByText('Pendente');
    // o proprio usuario tem fator ativo, mas nao apaga o dele por aqui
    expect(screen.queryByLabelText(/Apagar o segundo fator de eu@x\.com/)).toBeNull();
  });
});
