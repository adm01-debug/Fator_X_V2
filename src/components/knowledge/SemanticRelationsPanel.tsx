/**
 * SemanticRelationsPanel — arestas do grafo semântico
 * (`knowledge_relations` + `knowledge_entities`), tabela declarada no schema e
 * que nenhuma página lia (medido em 17/12/2026).
 *
 * `/knowledge-graph` monta topologia de **sistema** a partir de
 * `agents`/`knowledge_bases`/`tool_integrations`
 * (`supabase/functions/cerebro-brain/index.ts:126-150`). O grafo de
 * conhecimento propriamente dito — entidade ligada a entidade, com tipo de
 * relação e força — não aparecia em lugar nenhum.
 */
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { GitBranch, Loader2, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EstadoObjetoBanco } from '@/components/shared/EstadoObjetoBanco';
import { useWorkspaceId } from '@/hooks/use-data';
import {
  listarEntidadesPorId,
  listarRelacoesSemanticas,
  rotuloEntidade,
} from '@/services/backendGapsService';

export function SemanticRelationsPanel() {
  const { data: workspaceId } = useWorkspaceId();
  const [tipo, setTipo] = useState('');

  const relacoes = useQuery({
    queryKey: ['knowledge-relations', workspaceId, tipo.trim()],
    queryFn: () => listarRelacoesSemanticas(workspaceId as string, tipo.trim() || undefined),
    enabled: Boolean(workspaceId),
    retry: false,
  });

  const ids = useMemo(() => {
    const linhas = relacoes.data?.linhas ?? [];
    return linhas.flatMap((r) => [r.source_id, r.target_id]).filter((v): v is string => Boolean(v));
  }, [relacoes.data]);

  const entidades = useQuery({
    queryKey: ['knowledge-entities', workspaceId, ids.join(',')],
    queryFn: () => listarEntidadesPorId(workspaceId as string, ids),
    enabled: Boolean(workspaceId) && ids.length > 0,
    retry: false,
  });

  const porId = useMemo(
    () => new Map((entidades.data?.linhas ?? []).map((e) => [e.id, e])),
    [entidades.data],
  );

  const { error } = relacoes;
  const linhas = relacoes.data?.linhas ?? [];
  const temDado = relacoes.data?.disponibilidade === 'ok' && linhas.length > 0;
  // Falha ao resolver nomes não esconde as arestas: a lista cai para id curto.
  const nomesIndisponiveis = entidades.isError || entidades.data?.disponibilidade === 'ausente';

  return (
    <div className="nexus-card">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-body-sm font-heading font-semibold text-foreground flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-nexus-orange" /> Relações semânticas
          {temDado && (
            <Badge variant="outline" className="text-meta">
              {linhas.length}
            </Badge>
          )}
        </h3>
        <div className="flex items-center gap-3">
          <Input
            value={tipo}
            onChange={(e) => setTipo(e.target.value)}
            placeholder="filtrar por tipo de relação"
            className="h-8 w-[220px] text-meta"
            aria-label="Filtrar por tipo de relação"
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void relacoes.refetch()}
            disabled={relacoes.isFetching}
            aria-label="Recarregar relações semânticas"
          >
            {relacoes.isFetching ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </Button>
        </div>
      </div>

      <EstadoObjetoBanco
        objeto={relacoes.data?.objeto ?? 'knowledge_relations'}
        carregando={!workspaceId || relacoes.isLoading}
        erro={error}
        disponibilidade={relacoes.data?.disponibilidade}
        vazio={relacoes.data?.disponibilidade === 'ok' && linhas.length === 0}
        acao="ler as relações"
        textoVazio={
          tipo.trim()
            ? `Nenhuma relação do tipo "${tipo.trim()}".`
            : 'Nenhuma relação entre entidades registrada. A extração semântica alimenta esta lista.'
        }
      />

      {temDado && nomesIndisponiveis && (
        <p className="text-meta text-muted-foreground mb-2">
          Não foi possível ler <code className="text-meta">knowledge_entities</code>: as arestas
          aparecem com o id curto no lugar do nome.
        </p>
      )}

      {temDado && (
        <ul className="divide-y divide-border">
          {linhas.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-body-sm font-medium text-foreground break-words">
                  {rotuloEntidade(r.source_id, porId)} → {rotuloEntidade(r.target_id, porId)}
                </p>
                <p className="text-meta text-muted-foreground">
                  {r.relation_type ?? 'tipo não informado'}
                  {r.strength !== null ? ` · força ${r.strength}` : ''}
                </p>
              </div>
              {r.strength !== null && (
                <Badge
                  variant={r.strength >= 0.7 ? 'outline' : 'secondary'}
                  className="text-meta shrink-0"
                >
                  {r.strength.toFixed(2)}
                </Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
