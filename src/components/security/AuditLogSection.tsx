import { getAuditLogPage } from '@/services/securityService';
import { ShieldCheck, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useState } from 'react';
import type { DbRow } from '@/types/dbRow';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import { PaginationControls } from '@/components/shared/PaginationControls';
import type { PaginationState } from '@/hooks/use-paginated-query';
import { formatDateTimeCompact } from '@/lib/format';

const PAGE_SIZE = 25;
// O export não pode continuar herdando o recorte da tela: a trilha de auditoria
// é prova, e um CSV com as 50 primeiras linhas passa por "trilha completa".
const EXPORT_LIMIT = 5000;

export function AuditLogSection() {
  const [page, setPage] = useState(1);
  // A lista cortava em 50 sem avisar: quem investigava via só o recorte mais
  // recente e não sabia que havia mais eventos atrás.
  const {
    data,
    isLoading,
    error: erroConsulta,
    refetch: recarregar,
  } = useQuery({
    queryKey: ['audit_log', page],
    queryFn: () => getAuditLogPage({ limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
  });
  const logs = (data?.rows ?? []) as DbRow[];
  const pagination: PaginationState = {
    page,
    pageSize: PAGE_SIZE,
    total: data?.total ?? 0,
    totalPages: Math.max(Math.ceil((data?.total ?? 0) / PAGE_SIZE), 1),
  };

  const handleExport = async (format: 'csv' | 'json') => {
    let rows: DbRow[];
    try {
      rows = (await getAuditLogPage({ limit: EXPORT_LIMIT })).rows as DbRow[];
    } catch (e) {
      toast.error(`Falha ao exportar a trilha: ${(e as Error).message}`);
      return;
    }
    if (rows.length === 0) return;
    let content: string;
    let mime: string;
    let ext: string;

    if (format === 'csv') {
      const headers = ['Data', 'Ação', 'Tipo', 'Entity ID', 'Metadata'];
      const linhas = rows.map((l: Record<string, unknown>) => [
        new Date(l.created_at as string).toISOString(),
        l.action,
        l.entity_type,
        l.entity_id || '',
        JSON.stringify(l.metadata || {}),
      ]);
      content = [
        headers.join(','),
        ...linhas.map((r: DbRow[]) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')),
      ].join('\n');
      mime = 'text/csv';
      ext = 'csv';
    } else {
      content = JSON.stringify(rows, null, 2);
      mime = 'application/json';
      ext = 'json';
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-log-${new Date().toISOString().split('T')[0]}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(
      rows.length >= EXPORT_LIMIT
        ? `${rows.length} eventos exportados como ${ext.toUpperCase()} (limite de ${EXPORT_LIMIT}; recorte mais antigo fica de fora)`
        : `${rows.length} evento(s) exportado(s) como ${ext.toUpperCase()}`,
    );
  };

  return (
    <div className="p-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-primary" /> Audit Trail
        </h3>
        {logs.length > 0 && (
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-meta gap-1"
              onClick={() => void handleExport('csv')}
            >
              Exportar CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-meta gap-1"
              onClick={() => void handleExport('json')}
            >
              Exportar JSON
            </Button>
          </div>
        )}
      </div>
      {erroConsulta ? (
        <QueryErrorState error={erroConsulta} onRetry={recarregar} />
      ) : isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : logs.length === 0 ? (
        <p className="text-meta text-muted-foreground py-4 text-center">Nenhum evento registrado</p>
      ) : (
        <>
          <div className="max-h-[60vh] space-y-1 overflow-y-auto">
            {logs.map((log: Record<string, unknown>, i: number) => (
              <div
                key={(log.id as string) || i}
                className="flex items-center gap-3 py-2 px-2 rounded hover:bg-secondary/30 text-meta"
              >
                <span className="text-muted-foreground w-[130px] shrink-0 font-mono text-meta">
                  {formatDateTimeCompact(new Date(log.created_at as string))}
                </span>
                <Badge variant="outline" className="text-meta shrink-0">
                  {(log.action as string) || 'action'}
                </Badge>
                <span className="text-foreground truncate">
                  {(log.description as string) ||
                    (log.details as string) ||
                    JSON.stringify(log.metadata || {}).substring(0, 100)}
                </span>
                <span className="text-muted-foreground ml-auto shrink-0">
                  {(log.user_email as string) || ''}
                </span>
              </div>
            ))}
          </div>
          <PaginationControls pagination={pagination} onPageChange={setPage} className="pt-2" />
        </>
      )}
    </div>
  );
}
