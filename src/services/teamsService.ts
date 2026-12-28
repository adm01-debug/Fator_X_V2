/**
 * Nexus Agents Studio — Teams Service
 * Workspace member management, invitations.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { supabase } from '@/integrations/supabase/client';
import type { InviteMemberInput } from '@/lib/validations/dialogSchemas';

export interface WorkspaceMemberRow {
  id: string;
  workspace_id: string;
  user_id: string | null;
  email: string | null;
  name: string | null;
  role: string | null;
  accepted_at: string | null;
  invited_at: string | null;
  [key: string]: unknown;
}

export interface PendingInviteRow {
  id: string;
  workspace_id: string;
  email: string | null;
  role: string | null;
  invited_at: string | null;
  [key: string]: unknown;
}

/** Teto de pessoas por time, o mesmo de linhas por resposta do servidor. */
const MEMBROS_POR_TIME = 1000;

export async function listMembers(workspaceId: string): Promise<WorkspaceMemberRow[]> {
  const { data, error } = await supabaseExternal
    .from('workspace_members_safe')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('invited_at', { ascending: true })
    .limit(MEMBROS_POR_TIME);

  if (error) throw error;
  return (data ?? []) as unknown as WorkspaceMemberRow[];
}

/**
 * E-mails dos membros — `workspace_member_emails` é a fonte da verdade desde o
 * QA V6.1: o hardening P0 revogou `workspace_members.email`, copiou os e-mails
 * para essa tabela isolada e `invite_workspace_member` passou a gravar só nela.
 * A RLS entrega o e-mail de todos ao admin/owner e apenas o próprio aos demais.
 */
async function listMemberEmails(workspaceId: string): Promise<Map<string, string>> {
  const { data, error } = await supabaseExternal
    .from('workspace_member_emails')
    .select('member_id, email')
    .eq('workspace_id', workspaceId)
    .limit(MEMBROS_POR_TIME);

  // Sem e-mail a lista de membros continua útil: não derruba a tela de time.
  if (error) return new Map();

  return new Map(
    ((data ?? []) as Array<{ member_id: string; email: string }>).map((row) => [
      row.member_id,
      row.email,
    ]),
  );
}

/** Papel do catálogo por usuário: é ele que decide o acesso, então é ele que a tela mostra. */
async function listMemberRoleKeys(workspaceId: string): Promise<Map<string, string>> {
  const { data, error } = await supabaseExternal
    .from('user_roles')
    .select('user_id, role_key')
    .eq('workspace_id', workspaceId)
    .limit(MEMBROS_POR_TIME);

  // Sem este dado a lista ainda vale: fica o papel gravado no próprio membro.
  if (error) return new Map();

  const papeis = new Map<string, string>();
  for (const row of data ?? []) if (row.user_id) papeis.set(row.user_id, row.role_key);
  return papeis;
}

/**
 * Leitura da tela de time: nomes vêm da view `workspace_members_safe`, papéis de
 * `user_roles` e os e-mails da tabela isolada, cujo RLS decide quem vê o quê. A RPC
 * `get_workspace_members_full` é anterior à tabela isolada e lê a coluna
 * revogada, então não serve como fonte de e-mail.
 */
export async function listMembersForTeam(workspaceId: string): Promise<WorkspaceMemberRow[]> {
  const members = await listMembers(workspaceId);
  const [emails, papeis] = await Promise.all([
    listMemberEmails(workspaceId),
    listMemberRoleKeys(workspaceId),
  ]);

  return members.map((member) => ({
    ...member,
    role: papeis.get(member.user_id ?? '') ?? member.role,
    email: emails.get(member.id) ?? member.email ?? null,
  }));
}

export async function inviteMember(
  workspaceId: string,
  email: string,
  role: InviteMemberInput['role'] = 'viewer',
  name?: string,
) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  // Atomic RPC: creates member + isolated email row, with admin check.
  const { error } = await supabaseExternal.rpc('invite_workspace_member', {
    p_workspace_id: workspaceId,
    p_email: email,
    p_role: role,
    p_name: name ?? undefined,
    p_user_id: undefined,
  });
  if (error) throw error;

  return { invited: true, email, role, workspace_id: workspaceId };
}

export async function removeMember(workspaceId: string, userId: string) {
  const { data: removidos, error } = await supabaseExternal
    .from('workspace_members')
    .delete()
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId)
    .select('id');

  if (error) throw error;
  // A RLS filtra o DELETE em silêncio: sem linha apagada, o membro continua no time.
  if ((removidos ?? []).length === 0) {
    throw new Error('O membro não foi removido: só administradores do workspace podem remover.');
  }

  // Achado RBAC-08: apagar so de `workspace_members` deixava a linha de `user_roles`
  // viva, e e ela que o `useRBAC` le — o membro saia da lista e continuava com o
  // privilegio. Com a atribuicao de papel ligada (etapa 057), conceder sem conseguir
  // revogar seria pior que nao conceder.
  const { error: roleError } = await supabaseExternal
    .from('user_roles')
    .delete()
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId);

  if (roleError) throw roleError;
}

/** Tira da equipe quem ainda não entrou: o convite não tem `user_id`, só o id da linha. */
export async function cancelInvite(workspaceId: string, memberId: string) {
  const { data, error } = await supabaseExternal
    .from('workspace_members')
    .delete()
    .eq('workspace_id', workspaceId)
    .eq('id', memberId)
    .is('user_id', null)
    .select('id');
  if (error) throw error;
  if ((data ?? []).length === 0) {
    throw new Error('O convite não foi removido: só administradores do workspace podem remover.');
  }
}

export async function getPendingInvites(email: string) {
  // Após o hardening P0, `email` não é mais legível diretamente.
  // RPC valida que o solicitante é dono do email antes de retornar.
  const { data, error } = await supabaseExternal.rpc('get_pending_invites_for_email', {
    _email: email,
  });
  if (error) throw error;
  return data ?? [];
}

export async function acceptInvite(memberId: string) {
  const { error } = await supabaseExternal.rpc('accept_workspace_invitation', {
    p_member_id: memberId,
  });
  if (error) throw error;
}

export async function updateMemberRole(
  workspaceId: string,
  userId: string,
  newRole: InviteMemberInput['role'],
) {
  const { error } = await supabaseExternal
    .from('workspace_members')
    .update({ role: newRole })
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId);

  if (error) throw error;
}

/**
 * Papel do catálogo (`user_roles.role_key`) → vocabulário da equipe (`workspace_members.role`).
 *
 * A coluna só aceita estes quatro valores (CHECK `workspace_members_role_check`), e
 * `is_workspace_admin()` lê `'admin'` nela: gravar `workspace_admin` ali tirava do membro o
 * privilégio de admin que a tela dizia conceder.
 */
const PAPEL_NA_EQUIPE: Record<string, InviteMemberInput['role']> = {
  workspace_admin: 'admin',
  admin: 'admin',
  agent_editor: 'editor',
  editor: 'editor',
  operator: 'operator',
  auditor: 'viewer',
  agent_viewer: 'viewer',
  viewer: 'viewer',
};

/**
 * Etapa 057 do docs/qa/04-PLANO.md — atribuir papel a um membro.
 *
 * Por que escreve nas DUAS tabelas: existem dois registros de papel e eles tem
 * leitores diferentes. `user_roles.role_key` e o que o `useRBAC` le, e portanto o que
 * abre (ou nao) as rotas com `ProtectedRoute`; `workspace_members.role` e o que a RLS
 * le em `is_workspace_admin()`. Escrever so em um deixa a tela dizendo uma coisa e a permissao
 * fazendo outra — foi medido em producao: `workspace_members` tem 6 linhas `admin` e 1
 * `workspace_admin`, enquanto `user_roles` tem 4 linhas, todas `workspace_admin`.
 *
 * O papel recebido TEM de ser uma chave do catalogo `public.roles`, porque
 * `user_roles.role_key` tem FK para `roles(key)` — gravar fora do catalogo da erro de
 * integridade. Por isso a tela monta o seletor a partir de `listRoles()` e nao de uma
 * lista fixa no codigo: medido em 02/12 que o catalogo vivo tem
 * `workspace_admin, agent_editor, operator, auditor, editor, viewer` e **nao** tem
 * `agent_viewer`, que o tipo `RoleKey` declara. Lista fixa aqui quebraria em producao.
 *
 * `user_roles` vem primeiro de proposito: se a segunda escrita falhar, o membro fica
 * com o papel correto no lugar que decide acesso e a tela mostra o rotulo antigo, o que
 * e visivel e corrigivel. Na ordem inversa, a tela mentiria sobre o acesso.
 */
export async function setMemberRole(
  workspaceId: string,
  userId: string,
  newRole: string,
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');

  // So `role_key` e gravada: e a coluna que o `useRBAC` le e a unica declarada em
  // `types.ts` para esta tabela. O banco tem tambem uma coluna `role` legada
  // (medida em 02/12: nullable, sem default) que nenhum leitor do produto usa.
  const { error: roleError } = await supabaseExternal.from('user_roles').upsert(
    {
      user_id: userId,
      workspace_id: workspaceId,
      role_key: newRole,
      assigned_by: user.id,
    },
    { onConflict: 'user_id,workspace_id' },
  );
  if (roleError) throw roleError;

  // Papel novo no catalogo sem traducao entra como `viewer`: o menor privilegio.
  const { error: memberError } = await supabaseExternal
    .from('workspace_members')
    .update({ role: PAPEL_NA_EQUIPE[newRole] ?? 'viewer' })
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId);
  if (memberError) throw memberError;
}

export async function insertWorkspaceMember(member: {
  workspace_id: string;
  email: string;
  role: string;
  name?: string;
}) {
  // Delegates to RPC so the email is written to the isolated PII table.
  // Etapa 082: a RPC resolve o usuario pelo e-mail; a identidade nao vem mais do chamador.
  const { error } = await supabaseExternal.rpc('invite_workspace_member', {
    p_workspace_id: member.workspace_id,
    p_email: member.email,
    p_role: member.role,
    p_name: member.name ?? undefined,
    p_user_id: undefined,
  });
  if (error) throw error;
}
