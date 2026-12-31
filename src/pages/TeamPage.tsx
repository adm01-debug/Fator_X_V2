import { TableSkeleton } from '@/components/shared/PageSkeleton';
import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/button';
import { Users, Trash2, CheckCircle, KeyRound } from 'lucide-react';
import { AccessControl, DangerousActionDialog } from '@/components/rbac';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getWorkspaceId } from '@/lib/agentService';
import { useAuth } from '@/contexts/AuthContext';
import { InviteMemberDialog } from '@/components/dialogs/InviteMemberDialog';
import { toast } from 'sonner';
import {
  listMembersForTeam,
  removeMember,
  getPendingInvites,
  acceptInvite,
  setMemberRole,
  listTwoFactorStatus,
  resetMemberTwoFactor,
} from '@/services/teamsService';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { listRoles } from '@/services/rbacService';

const roleLabels: Record<string, string> = {
  workspace_admin: 'Admin do workspace',
  agent_editor: 'Editor de agentes',
  agent_viewer: 'Leitor de agentes',
  operator: 'Operador',
  auditor: 'Auditor',
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Leitor',
  owner: 'Owner (legado)',
};

export default function TeamPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [wsId, setWsId] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    void getWorkspaceId().then((id) => {
      if (vivo) setWsId(id);
    });
    return () => {
      vivo = false;
    };
  }, []);

  const {
    data: members = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ['workspace_members'],
    queryFn: async () => {
      const id = await getWorkspaceId();
      return listMembersForTeam(id);
    },
  });

  // E099: o segundo fator de cada pessoa. A RPC exige administrador do espaco;
  // quem nao administra recebe mapa vazio e a coluna mostra apenas "—".
  const { data: doisFatores = new Map() } = useQuery({
    queryKey: ['workspace_2fa_status', wsId],
    queryFn: () => listTwoFactorStatus(wsId as string),
    enabled: !!wsId,
  });

  const handleResetTwoFactor = async (userId: string) => {
    try {
      await resetMemberTwoFactor(wsId as string, userId);
      toast.success('Segundo fator apagado. A pessoa cadastra de novo no proximo acesso.');
      queryClient.invalidateQueries({ queryKey: ['workspace_2fa_status'] });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Nao foi possivel apagar o segundo fator',
      );
    }
  };

  // Etapa 057: o seletor vem do catálogo `public.roles`, não de uma lista fixa.
  // `user_roles.role_key` tem FK para `roles(key)`: papel fora do catálogo dá erro de
  // integridade. Medido em 02/12 que o catálogo vivo não tem `agent_viewer`, que o tipo
  // `RoleKey` declara — uma lista fixa no código quebraria exatamente nesse item.
  const { data: assignableRoles = [] } = useQuery({
    queryKey: ['roles_catalog'],
    queryFn: listRoles,
  });

  // Pending invitations for the current user
  const { data: pendingInvites = [] } = useQuery({
    queryKey: ['pending_invites', user?.email],
    queryFn: () => getPendingInvites(user!.email!),
    enabled: !!user?.email,
  });

  const handleAcceptInvite = async (memberId: string) => {
    try {
      await acceptInvite(memberId);
      toast.success('Convite aceito!');
      queryClient.invalidateQueries({ queryKey: ['workspace_members'] });
      queryClient.invalidateQueries({ queryKey: ['pending_invites'] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro ao aceitar convite');
    }
  };

  const handleRoleChange = async (userId: string | null, newRole: string) => {
    if (!userId) {
      toast.error('Convite ainda não aceito', {
        description: 'O papel pode ser definido depois que o membro aceitar o convite.',
      });
      return;
    }
    try {
      const wsId = await getWorkspaceId();
      await setMemberRole(wsId, userId, newRole);
      toast.success(`Papel alterado para ${roleLabels[newRole] ?? newRole}`);
      queryClient.invalidateQueries({ queryKey: ['workspace_members'] });
      await refetch();
    } catch (e) {
      toast.error('Falha ao alterar o papel', {
        description: e instanceof Error ? e.message : 'Erro inesperado',
      });
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    try {
      const wsId = await getWorkspaceId();
      const member = members.find((m) => m.id === memberId);
      if (member?.user_id) await removeMember(wsId, member.user_id);
      toast.success('Membro removido');
      refetch();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Erro inesperado');
    }
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Equipe & Papéis"
        description="Gerencie membros, papéis e permissões do workspace"
        actions={<InviteMemberDialog onInvited={() => refetch()} />}
      />

      {/* Pending invitations banner */}
      {pendingInvites.length > 0 && (
        <div className="space-y-2">
          {pendingInvites.map((invite) => (
            <div
              key={invite.id}
              className="nexus-card border-primary/30 flex items-center justify-between"
            >
              <div>
                <p className="text-body-sm font-medium text-foreground">
                  Convite pendente para um workspace
                </p>
                <p className="text-meta text-muted-foreground">
                  Papel: {roleLabels[invite.role || 'editor'] || invite.role}
                </p>
              </div>
              <Button
                onClick={() => handleAcceptInvite(invite.id)}
                className="nexus-gradient-bg text-primary-foreground gap-1.5"
              >
                <CheckCircle className="h-4 w-4" /> Aceitar
              </Button>
            </div>
          ))}
        </div>
      )}

      {isLoading ? (
        <TableSkeleton rows={5} cols={4} />
      ) : members.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Users className="h-12 w-12 text-muted-foreground mb-4" />
          <h2 className="text-title-sm font-semibold text-foreground mb-1">Nenhum membro</h2>
          <p className="text-body-sm text-muted-foreground">
            Convide membros para colaborar no workspace.
          </p>
        </div>
      ) : (
        <div className="nexus-card overflow-x-auto p-0">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border/50 text-meta text-muted-foreground uppercase tracking-wider">
                <th className="text-left px-5 py-3 font-medium">Membro</th>
                <th className="text-left px-5 py-3 font-medium">Papel</th>
                <th className="text-left px-5 py-3 font-medium">Segundo fator</th>
                <th className="text-left px-5 py-3 font-medium">Status</th>
                <th className="text-right px-5 py-3 font-medium">Ações</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr
                  key={m.id}
                  className="border-b border-border/30 hover:bg-secondary/30 transition-colors"
                >
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <div className="h-8 w-8 rounded-full nexus-gradient-bg flex items-center justify-center text-meta font-semibold text-primary-foreground">
                        {(m.name || m.email || '?')[0].toUpperCase()}
                      </div>
                      <div>
                        <p className="text-body-sm font-medium text-foreground">
                          {m.name || 'Sem nome'}
                        </p>
                        <p className="text-meta text-muted-foreground">{m.email || '—'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <AccessControl
                      permission="team.roles"
                      fallback={
                        <span className="nexus-badge-primary">
                          {roleLabels[m.role ?? ''] ?? m.role ?? '—'}
                        </span>
                      }
                    >
                      {assignableRoles.length === 0 ? (
                        // Sem catálogo legível (a RLS de `public.roles` decide), mostra
                        // o papel em leitura em vez de um seletor vazio.
                        <span className="nexus-badge-primary">
                          {roleLabels[m.role ?? ''] ?? m.role ?? '—'}
                        </span>
                      ) : (
                        <Select
                          value={
                            assignableRoles.some((r) => r.key === m.role)
                              ? (m.role as string)
                              : undefined
                          }
                          onValueChange={(value) => handleRoleChange(m.user_id, value)}
                          disabled={m.user_id === user?.id}
                        >
                          <SelectTrigger
                            className="h-8 w-[200px] text-meta"
                            aria-label="Papel do membro"
                          >
                            <SelectValue
                              placeholder={roleLabels[m.role ?? ''] ?? m.role ?? 'Definir papel'}
                            />
                          </SelectTrigger>
                          <SelectContent>
                            {assignableRoles.map((role) => (
                              <SelectItem key={role.key} value={role.key} className="text-meta">
                                {roleLabels[role.key] ?? role.name ?? role.key}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </AccessControl>
                  </td>
                  <td className="px-5 py-3">
                    {(() => {
                      const fator = m.user_id ? doisFatores.get(m.user_id) : undefined;
                      if (!fator) {
                        return <span className="text-meta text-muted-foreground">—</span>;
                      }
                      return (
                        <div className="flex items-center gap-2">
                          <StatusBadge status={fator.enabled ? 'active' : 'pending'} />
                          {fator.enabled && m.user_id !== user?.id && (
                            <AccessControl permission="team.remove">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 text-meta text-destructive gap-1"
                                onClick={() => void handleResetTwoFactor(m.user_id as string)}
                                aria-label={`Apagar o segundo fator de ${m.email ?? 'membro'}`}
                              >
                                <KeyRound className="h-3 w-3" /> Apagar
                              </Button>
                            </AccessControl>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge status={m.accepted_at ? 'active' : 'invited'} />
                  </td>
                  <td className="px-5 py-3 text-right">
                    {m.user_id !== user?.id && (
                      <AccessControl permission="team.remove">
                        <DangerousActionDialog
                          trigger={
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-meta text-destructive gap-1"
                            >
                              <Trash2 className="h-3 w-3" /> Remover
                            </Button>
                          }
                          title="Remover membro do workspace"
                          description={
                            <>
                              <p>
                                O membro perderá imediatamente todos os acessos a este workspace.
                              </p>
                              <p>
                                Conteúdo criado por ele permanece, mas não poderá mais acessar
                                agentes, bases ou configurações.
                              </p>
                            </>
                          }
                          action="permission_revoke"
                          resourceType="workspace_member"
                          resourceId={m.id ?? undefined}
                          resourceName={m.email ?? m.user_id ?? 'membro'}
                          minReasonLength={10}
                          confirmLabel="Remover Membro"
                          metadata={{ user_id: m.user_id, role: m.role }}
                          onConfirm={async () => {
                            if (m.id) await handleRemoveMember(m.id);
                          }}
                        />
                      </AccessControl>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
