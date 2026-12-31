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

export async function listMembers(workspaceId: string): Promise<WorkspaceMemberRow[]> {
  const { data, error } = await supabaseExternal
    .from('workspace_members_safe')
    .select('*')
    .eq('workspace_id', workspaceId)
    .order('invited_at', { ascending: true });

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
    .eq('workspace_id', workspaceId);

  // Sem e-mail a lista de membros continua útil: não derruba a tela de time.
  if (error) return new Map();

  return new Map(
    ((data ?? []) as Array<{ member_id: string; email: string }>).map((row) => [
      row.member_id,
      row.email,
    ]),
  );
}

/**
 * Leitura da tela de time: nomes e papéis vêm da view `workspace_members_safe`
 * e os e-mails da tabela isolada, cujo RLS decide quem vê o quê. A RPC
 * `get_workspace_members_full` é anterior à tabela isolada e lê a coluna
 * revogada, então não serve como fonte de e-mail.
 */
/**
 * E099: o administrador do espaco enxerga se cada pessoa tem o segundo fator e
 * pode apagar a inscricao quando o aparelho se perde. A autoridade e do banco
 * (`is_workspace_admin`); quem nao administra recebe lista vazia em vez de erro.
 */
export interface MembroDoisFatores {
  user_id: string;
  email: string | null;
  role: string | null;
  enabled: boolean;
  last_verified_at: string | null;
  configured_at: string | null;
}

export async function listTwoFactorStatus(
  workspaceId: string,
): Promise<Map<string, MembroDoisFatores>> {
  // A migration desta PR ainda nao esta em producao, entao os tipos gerados nao
  // trazem a funcao. O cast segue o padrao do repositorio (as never).
  const { data, error } = await supabase.rpc('get_workspace_2fa_status' as never, {
    _workspace_id: workspaceId,
  } as never);
  if (error) return new Map();
  const linhas = (Array.isArray(data) ? data : []) as MembroDoisFatores[];
  return new Map(linhas.map((linha) => [linha.user_id, linha]));
}

export async function resetMemberTwoFactor(workspaceId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('reset_user_2fa' as never, {
    _workspace_id: workspaceId,
    _user_id: userId,
  } as never);
  if (error) throw error;
}

export async function listMembersForTeam(workspaceId: string): Promise<WorkspaceMemberRow[]> {
  const members = await listMembers(workspaceId);
  const emails = await listMemberEmails(workspaceId);

  return members.map((member) => ({
    ...member,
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
  const { error } = await supabaseExternal
    .from('workspace_members')
    .delete()
    .eq('workspace_id', workspaceId)
    .eq('user_id', userId);

  if (error) throw error;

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
 * Etapa 057 do docs/qa/04-PLANO.md — atribuir papel a um membro.
 *
 * Por que escreve nas DUAS tabelas: existem dois registros de papel e eles tem
 * leitores diferentes. `user_roles.role_key` e o que o `useRBAC` le, e portanto o que
 * abre (ou nao) as rotas com `ProtectedRoute`; `workspace_members.role` e o que a tela
 * de time mostra. Escrever so em um deixa a tela dizendo uma coisa e a permissao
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

  // `workspace_members.role` e texto livre (sem CHECK e sem FK, medido nas 329
  // migrations), entao recebe a mesma chave do catalogo que foi gravada em
  // `user_roles.role_key`. Assim os dois registros passam a falar o mesmo
  // vocabulario, que e o pre-requisito das etapas 079-081.
  const { error: memberError } = await supabaseExternal
    .from('workspace_members')
    .update({ role: newRole })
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
