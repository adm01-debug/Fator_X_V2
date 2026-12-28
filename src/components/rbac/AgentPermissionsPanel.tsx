/**
 * AgentPermissionsPanel — permissões concedidas por agente
 * (`agent_permissions`), tabela declarada no schema e que nenhuma página lia
 * (medido em 17/12/2026).
 *
 * `/rbac/permissions` cobre permissão por **papel** (`role_permissions`). Uma
 * concessão feita direto sobre um agente não aparecia em lugar nenhum — acesso
 * efetivo que ninguém conseguia auditar.
 */
import { useQuery } from '@tanstack/react-query';
import { Loader2, RefreshCw, UserCog } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EstadoObjetoBanco } from '@/components/shared/EstadoObjetoBanco';
import { useWorkspaceId } from '@/hooks/use-data';
import { listarPermissoesDeAgente } from '@/services/backendGapsService';
import { formatDateTimeCompact } from '@/lib/format';

function quando(iso: string | null): string {
  if (!iso) return '—';
  return formatDateTimeCompact(new Date(iso));
}

export function AgentPermissionsPanel() {
  const { data: workspaceId } = useWorkspaceId();

  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['agent-permissions', workspaceId],
    queryFn: () => listarPermissoesDeAgente(workspaceId as string),
    enabled: Boolean(workspaceId),
    retry: false,
  });

  const linhas = data?.linhas ?? [];
  const temDado = data?.disponibilidade === 'ok' && linhas.length > 0;

  return (
    <div className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <UserCog className="h-4 w-4 text-nexus-blue" /> Permissões por agente
          {temDado && (
            <Badge variant="outline" className="text-meta">
              {linhas.length}
            </Badge>
          )}
        </h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          aria-label="Recarregar permissões por agente"
        >
          {isFetching ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
        </Button>
      </div>

      <EstadoObjetoBanco
        objeto={data?.objeto ?? 'agent_permissions'}
        carregando={!workspaceId || isLoading}
        erro={error}
        disponibilidade={data?.disponibilidade}
        vazio={data?.disponibilidade === 'ok' && linhas.length === 0}
        acao="ler as permissões por agente"
        textoVazio="Nenhuma concessão direta sobre agente. O acesso está todo por papel, como esperado."
      />

      {temDado && (
        <ul className="divide-y divide-border">
          {linhas.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-body-sm font-medium text-foreground truncate">
                  Agente {p.agent_id ? `${p.agent_id.slice(0, 8)}…` : 'não identificado'}
                </p>
                <p className="text-meta text-muted-foreground">
                  concedido em {quando(p.created_at)}
                  {p.granted_by ? ` por ${p.granted_by.slice(0, 8)}…` : ''}
                </p>
              </div>
              <Badge variant="secondary" className="text-meta shrink-0">
                {p.permission_level}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
