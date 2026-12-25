import { useState } from 'react';
import { AlertTriangle, Building2, Check, ChevronsUpDown } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { getWorkspaceId, listUserWorkspaces, setActiveWorkspace } from '@/lib/agentService';
import { useToast } from '@/hooks/use-toast';

/**
 * Mostra em qual workspace a sessao esta operando. Com um unico vinculo e
 * apenas um rotulo (nao ha o que escolher); com dois ou mais vira seletor.
 * Sem isso, todas as telas que chamam getWorkspaceId agem sobre um workspace
 * que o usuario nao tem como verificar.
 */
export function WorkspaceSwitcher() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [switching, setSwitching] = useState(false);

  const workspacesQuery = useQuery({
    queryKey: ['user-workspaces'],
    queryFn: listUserWorkspaces,
    staleTime: 5 * 60 * 1000,
  });

  const activeQuery = useQuery({
    queryKey: ['active-workspace-id'],
    queryFn: getWorkspaceId,
    staleTime: 5 * 60 * 1000,
  });

  const workspaces = workspacesQuery.data ?? [];
  const active = workspaces.find((w) => w.id === activeQuery.data) ?? workspaces[0];
  if (!active) return null;

  const canSwitch = workspaces.length > 1;

  const handleSwitch = (workspaceId: string, name: string) => {
    if (workspaceId === active.id) return;
    setSwitching(true);
    setActiveWorkspace(workspaceId);
    queryClient.invalidateQueries();
    setSwitching(false);
    toast({
      title: 'Workspace ativo alterado',
      description: `Agora voc\u00ea est\u00e1 em ${name}.`,
    });
  };

  const label = (
    <>
      <Building2 className="h-4 w-4" className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <span className="truncate text-meta font-bold uppercase tracking-wider">{active.name}</span>
      {canSwitch && <ChevronsUpDown className="h-4 w-4" className="h-3 w-3 shrink-0 opacity-60" aria-hidden="true" />}
    </>
  );

  const buttonClass =
    'hidden md:inline-flex h-9 max-w-[14rem] gap-2 rounded-xl border-border/40 px-3';

  if (workspacesQuery.isError) {
    // Sem workspace não há como trocar o contexto: avisa em vez de sumir da tela.
    return (
      <button
        type="button"
        onClick={() => void workspacesQuery.refetch()}
        className={`${buttonClass} items-center border border-destructive/40 bg-destructive/5 text-destructive`}
        aria-label="Falha ao carregar workspaces. Tentar novamente"
      >
        <AlertTriangle className="h-4 w-4" className="h-3.5 w-3.5" />
        Workspace indisponível
      </button>
    );
  }
  if (!canSwitch) {
    return (
      <span
        aria-label={`Workspace ativo: ${active.name}`}
        className={`${buttonClass} items-center border bg-secondary/20 text-foreground`}
      >
        {label}
      </span>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          disabled={switching}
          aria-label={`Workspace ativo: ${active.name}. Trocar workspace`}
          className={buttonClass}
        >
          {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-64 rounded-2xl border-border/40 shadow-nexus-2xl p-2"
      >
        <DropdownMenuLabel className="px-4 py-2 text-meta font-bold uppercase tracking-wider text-muted-foreground">
          Workspaces
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="h-4 w-4" className="bg-border/40" />
        {workspaces.map((workspace) => (
          <DropdownMenuItem
            key={workspace.id}
            onClick={() => handleSwitch(workspace.id, workspace.name)}
            className="gap-3 cursor-pointer rounded-xl py-2.5 text-meta font-bold uppercase tracking-wider"
          >
            <Check className="h-4 w-4"
              className={`h-4 w-4 ${workspace.id === active.id ? 'text-nexus-emerald opacity-100' : 'opacity-0'}`}
              aria-hidden="true"
            />
            <span className="truncate">{workspace.name}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
