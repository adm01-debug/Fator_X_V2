/**
 * Equipe: o papel gravado em `workspace_members` é o que `is_workspace_admin()` lê, e remoção sem
 * linha apagada não é sucesso.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('d3-equipe', { id: 'dono' }).client };
});
vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('d3-equipe', { id: 'dono' }).client };
});

import { listMembersForTeam, removeMember, setMemberRole } from '@/services/teamsService';

const db = getSharedSupabaseMock('d3-equipe', { id: 'dono' });

beforeEach(() => db.reset());

describe('setMemberRole', () => {
  it.each([
    ['workspace_admin', 'admin'],
    ['agent_editor', 'editor'],
    ['editor', 'editor'],
    ['operator', 'operator'],
    ['auditor', 'viewer'],
    ['viewer', 'viewer'],
    ['papel_novo', 'viewer'],
  ])('%s vira %s na equipe e segue inteiro em user_roles', async (chave, naEquipe) => {
    await setMemberRole('ws1', 'u2', chave);
    expect(db.calls.upsert.mock.calls[0][0]).toMatchObject({ role_key: chave });
    expect(db.calls.update).toHaveBeenCalledWith({ role: naEquipe });
  });
});

describe('listMembersForTeam', () => {
  it('mostra o papel do catálogo quando existe, senão o do membro', async () => {
    db.setTableResult('workspace_members_safe', {
      data: [
        { id: 'm1', user_id: 'u1', role: 'viewer' },
        { id: 'm2', user_id: 'u2', role: 'editor' },
      ],
    });
    db.setTableResult('user_roles', { data: [{ user_id: 'u1', role_key: 'auditor' }] });
    const membros = await listMembersForTeam('ws1');
    expect(membros.map((m) => m.role)).toEqual(['auditor', 'editor']);
  });
});

describe('removeMember', () => {
  it('sem linha apagada, lança e não mexe no papel', async () => {
    db.setTableResult('workspace_members', { data: [] });
    await expect(removeMember('ws1', 'u2')).rejects.toThrow('não foi removido');
    expect(db.calls.from).not.toHaveBeenCalledWith('user_roles');
  });
});
