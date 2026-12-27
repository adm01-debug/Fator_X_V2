import { useQuery } from '@tanstack/react-query';
import { Database, AlertTriangle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/shared/PageHeader';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { listOwnedWorkspaces } from '@/services/settingsService';

export default function DataResidencyPage() {
  const {
    data: workspaces = [],
    isLoading,
    error,
    refetch,
  } = useQuery({ queryKey: ['data-residency-workspaces'], queryFn: listOwnedWorkspaces });
  const semDado = isLoading || !!error;

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Data Residency & Multi-Tenant"
        description="Onde os seus workspaces ficam e como são isolados."
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="text-meta text-muted-foreground">Seus workspaces</div>
            <div className="text-2xl font-bold">{semDado ? '—' : workspaces.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-meta text-muted-foreground">Membros</div>
            <div className="text-2xl font-bold">
              {semDado ? '—' : workspaces.reduce((soma, w) => soma + w.members, 0)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-meta text-muted-foreground">Isolamento</div>
            <div className="text-title-sm font-bold mt-1">
              Row-Level Security (banco compartilhado)
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-title-sm flex items-center gap-2">
            <Database className="h-4 w-4" />
            Workspaces
          </CardTitle>
          <CardDescription>Workspaces dos quais você é dono</CardDescription>
        </CardHeader>
        <CardContent>
          {error ? (
            <QueryErrorState error={error} onRetry={refetch} />
          ) : isLoading ? (
            <p className="text-meta text-muted-foreground">Carregando…</p>
          ) : workspaces.length === 0 ? (
            <p className="text-meta text-muted-foreground">Você não é dono de nenhum workspace.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-body-sm">
                <thead>
                  <tr className="border-b border-border/40 text-left text-meta text-muted-foreground">
                    <th className="pb-2 pr-4">Workspace</th>
                    <th className="pb-2 pr-4">Plano</th>
                    <th className="pb-2">Membros</th>
                  </tr>
                </thead>
                <tbody>
                  {workspaces.map((w) => (
                    <tr key={w.id} className="border-b border-border/20">
                      <td className="py-3 pr-4">
                        <div className="font-medium">{w.name}</div>
                        <div className="text-meta text-muted-foreground font-mono">{w.id}</div>
                      </td>
                      <td className="py-3 pr-4">
                        {w.plan ? (
                          <Badge variant="outline" className="text-meta">
                            {w.plan}
                          </Badge>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3">{w.members}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-nexus-amber/30 bg-nexus-amber/5">
        <CardContent className="p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-nexus-amber shrink-0 mt-0.5" />
          <div>
            <div className="text-body-sm font-medium">Sem controles de residência nesta versão</div>
            <div className="text-meta text-muted-foreground mt-1">
              Todos os workspaces usam o mesmo banco. Escolha de região, chave própria (BYOK),
              bloqueio de exportação e isolamento por schema ou banco não são configuráveis aqui, e
              o app não lê a região do projeto.
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
