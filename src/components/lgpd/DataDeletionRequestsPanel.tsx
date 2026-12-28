/**
 * DataDeletionRequestsPanel — histórico dos pedidos de exclusão de dado pessoal.
 *
 * Fecha a metade que faltava em `/lgpd`: a tela deixava **pedir** a exclusão e
 * não mostrava se ela aconteceu. Aqui aparecem status, itens removidos, erro e
 * há quantos dias o pedido está em aberto.
 */
import { useQuery } from '@tanstack/react-query';
import { Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EstadoObjetoBanco } from '@/components/shared/EstadoObjetoBanco';
import { useWorkspaceId } from '@/hooks/use-data';
import {
  diasEmAberto,
  listarSolicitacoesExclusao,
  situacaoExclusao,
  type SituacaoExclusao,
} from '@/services/dataDeletionRequestsService';
import { formatDateTimeCompact } from '@/lib/format';

const ROTULO: Record<SituacaoExclusao, string> = {
  concluida: 'concluída',
  falhou: 'falhou',
  em_andamento: 'em andamento',
};

function quando(iso: string | null): string {
  if (!iso) return '—';
  return formatDateTimeCompact(new Date(iso));
}

export function DataDeletionRequestsPanel() {
  const { data: workspaceId } = useWorkspaceId();

  const { data, isLoading, isFetching, refetch, error } = useQuery({
    queryKey: ['data-deletion-requests', workspaceId],
    queryFn: () => listarSolicitacoesExclusao(workspaceId as string),
    enabled: Boolean(workspaceId),
    retry: false,
  });

  const linhas = data?.linhas ?? [];
  const temDado = data?.disponibilidade === 'ok' && linhas.length > 0;
  const emAberto = linhas.filter((s) => situacaoExclusao(s) === 'em_andamento').length;

  return (
    <div className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <Trash2 className="h-4 w-4 text-nexus-amber" /> Histórico de exclusões
          {temDado && (
            <>
              <Badge variant="outline" className="text-meta">
                {linhas.length}
              </Badge>
              {emAberto > 0 && (
                <Badge variant="secondary" className="text-meta">
                  {emAberto} em aberto
                </Badge>
              )}
            </>
          )}
        </h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          aria-label="Recarregar histórico de exclusões"
        >
          {isFetching ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
        </Button>
      </div>

      <EstadoObjetoBanco
        objeto={data?.objeto ?? 'data_deletion_requests'}
        carregando={!workspaceId || isLoading}
        erro={error}
        disponibilidade={data?.disponibilidade}
        vazio={data?.disponibilidade === 'ok' && linhas.length === 0}
        acao="ler o histórico"
        textoVazio="Nenhum pedido de exclusão registrado. Todo pedido feito acima aparece aqui com o resultado."
      />

      {temDado && (
        <ul className="divide-y divide-border">
          {linhas.map((s) => {
            const situacao = situacaoExclusao(s);
            const dias = diasEmAberto(s);
            return (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-body-sm font-medium text-foreground truncate">
                    Escopo: {s.scope}
                    {s.items_deleted !== null ? ` · ${s.items_deleted} item(ns) removido(s)` : ''}
                  </p>
                  <p className="text-meta text-muted-foreground break-words">
                    pedido em {quando(s.requested_at ?? s.created_at)}
                    {s.completed_at ? ` · concluído em ${quando(s.completed_at)}` : ''}
                    {dias !== null ? ` · ${dias} dia(s) em aberto` : ''}
                    {s.reason ? ` · motivo: ${s.reason}` : ''}
                    {s.error ? ` · erro: ${s.error}` : ''}
                  </p>
                </div>
                <Badge
                  variant={situacao === 'falhou' ? 'destructive' : 'outline'}
                  className="text-meta shrink-0"
                >
                  {ROTULO[situacao]}
                </Badge>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
