import { useState } from 'react';
import { TableSkeleton } from '@/components/shared/PageSkeleton';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import { Users, Trash2, CheckCircle } from 'lucide-react';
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
} from '@/services/teamsService';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { listRoles } from '@/services/rbacService';
import { QueryErrorState } from '@/components/shared/QueryErrorState';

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

interface ConvitesPendentesProps {
  invites: { id: string; role: string | null; workspace_name?: string | null }[];
  onAccept: (id: string) => void;
}

/** Faixa recolhivel: fechada quando ha mais de dois convites para nao empurrar os membros. */
function ConvitesPendentes({ invites, onAccept }: ConvitesPendentesProps) {
  const [aberto, setAberto] = useState(false);
  const recolhido = invites.length > 2 && !aberto;
  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
        aria-expanded={!recolhido}
        onClick={() => setAberto((v: boolean) => !v)}
      >
        <span className="text-body-sm font-medium text-foreground">
          {invites.length} {invites.length === 1 ? 'convite' : 'convites'} para você
        </span>
        {invites.length > 2 && (
          <span className="text-meta text-muted-foreground">
            {recolhido ? 'Mostrar' : 'Ocultar'}
          </span>
        )}
      </button>
      {!recolhido && (
        <div className="space-y-2 px-4 pb-3">
          {invites.map((invite) => (
            <div key={invite.id} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-body-sm font-medium text-foreground">
                  Convite para {invite.workspace_name ?? 'um workspace'}
                </p>
                <p className="text-meta text-muted-foreground">
                  Papel: {roleLabels[invite.role || 'editor'] || invite.role}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => onAccept(invite.id)}>
                <CheckCircle className="h-4 w-4" /> Aceitar
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function TeamPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const {
    data: members = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['workspace_members'],
    queryFn: async () => {
      const wsId = await getWorkspaceId();
      return listMembersForTeam(wsId);
    },
  });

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

      {pendingInvites.length > 0 && (
        <ConvitesPendentes invites={pendingInvites} onAccept={handleAcceptInvite} />
      )}

      {isLoading ? (
        <TableSkeleton rows={5} cols={4} />
      ) : isError ? (
        <QueryErrorState
          error={error}
          onRetry={() => refetch()}
          title="Não foi possível carregar os membros"
        />
      ) : members.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <Users className="h-12 w-12 text-muted-foreground mb-4" />
          <h2 className="text-title-sm font-semibold text-foreground mb-1">Nenhum membro</h2>
          <p className="text-body-sm text-muted-foreground">
            Convide membros para colaborar no workspace.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto p-0">
          <Table className="w-full">
            <TableHeader>
              <TableRow className="border-b border-border/50 text-meta text-muted-foreground uppercase tracking-wider">
                <TableHead className="text-left px-5 py-3 font-medium">Membro</TableHead>
                <TableHead className="text-left px-5 py-3 font-medium">Papel</TableHead>
                <TableHead className="text-left px-5 py-3 font-medium">Status</TableHead>
                <TableHead className="text-right px-5 py-3 font-medium">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((m) => (
                <TableRow
                  key={m.id}
                  className="border-b border-border/30 hover:bg-secondary/30 transition-colors"
                >
                  <TableCell className="px-5 py-3">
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
                  </TableCell>
                  <TableCell className="px-5 py-3">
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
                  </TableCell>
                  <TableCell className="px-5 py-3">
                    <StatusBadge status={m.accepted_at ? 'active' : 'invited'} />
                  </TableCell>
                  <TableCell className="px-5 py-3 text-right">
                    {m.user_id !== user?.id && (
                      <AccessControl permission="team.remove">
                        <DangerousActionDialog
                          trigger={
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 text-meta text-destructive gap-1"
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
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
