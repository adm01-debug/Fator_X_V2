import { logger } from '@/lib/logger';
import { useState } from 'react';
import { MaintenanceRoutinesPanel } from '@/components/admin/MaintenanceRoutinesPanel';
import { PageHeader } from '@/components/shared/PageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import {
  Search,
  Trash2,
  RefreshCw,
  Loader2,
  Database,
  Bot,
  Activity,
  BookOpen,
  FileText,
  History,
  Eye,
  Shield,
  Wrench,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { listAdminRows, deleteAdminRow } from '@/services/adminCrudService';
import { AccessControl, DangerousActionDialog } from '@/components/rbac';
import { AuditTrailPanel } from '@/components/admin/AuditTrailPanel';
import { toast } from 'sonner';
import { format } from 'date-fns';
import type { DbRow } from '@/types/dbRow';
import { useDebounce } from '@/hooks/use-debounce';
import { QueryErrorState } from '@/components/shared/QueryErrorState';

/** Linhas trazidas por vez em cada tabela. */
const RECORTE = 200;

type TableName =
  | 'agents'
  | 'agent_traces'
  | 'knowledge_bases'
  | 'prompt_versions'
  | 'evaluation_runs'
  | 'oracle_history';

const TABLE_CONFIG: {
  key: TableName;
  label: string;
  icon: React.ElementType;
  /** Colunas de texto em que a busca procura, no banco. */
  busca: string[];
  columns: { key: string; label: string }[];
}[] = [
  {
    key: 'agents',
    label: 'Agentes',
    icon: Bot,
    busca: ['name', 'model', 'status'],
    columns: [
      { key: 'name', label: 'Nome' },
      { key: 'model', label: 'Modelo' },
      { key: 'status', label: 'Status' },
      { key: 'version', label: 'Versão' },
      { key: 'updated_at', label: 'Atualizado' },
    ],
  },
  {
    key: 'agent_traces',
    label: 'Traces',
    icon: Activity,
    busca: ['event', 'level'],
    columns: [
      { key: 'event', label: 'Evento' },
      { key: 'level', label: 'Nível' },
      { key: 'latency_ms', label: 'Latência (ms)' },
      { key: 'tokens_used', label: 'Tokens' },
      { key: 'created_at', label: 'Data' },
    ],
  },
  {
    key: 'knowledge_bases',
    label: 'Bases de Conhecimento',
    icon: BookOpen,
    busca: ['name', 'vector_db', 'status'],
    columns: [
      { key: 'name', label: 'Nome' },
      { key: 'vector_db', label: 'Vector DB' },
      { key: 'document_count', label: 'Docs' },
      { key: 'chunk_count', label: 'Chunks' },
      { key: 'status', label: 'Status' },
    ],
  },
  {
    key: 'prompt_versions',
    label: 'Prompt Versions',
    icon: FileText,
    busca: ['change_summary'],
    columns: [
      { key: 'version', label: 'Versão' },
      { key: 'change_summary', label: 'Resumo' },
      { key: 'is_active', label: 'Ativo' },
      { key: 'created_at', label: 'Data' },
    ],
  },
  {
    key: 'evaluation_runs',
    label: 'Avaliações',
    icon: Eye,
    busca: ['name', 'status'],
    columns: [
      { key: 'name', label: 'Nome' },
      { key: 'status', label: 'Status' },
      { key: 'test_cases', label: 'Casos' },
      { key: 'pass_rate', label: 'Taxa' },
      { key: 'created_at', label: 'Data' },
    ],
  },
  {
    key: 'oracle_history',
    label: 'Oracle History',
    icon: History,
    busca: ['query', 'mode'],
    columns: [
      { key: 'query', label: 'Query' },
      { key: 'mode', label: 'Modo' },
      { key: 'models_used', label: 'Modelos' },
      { key: 'total_tokens', label: 'Tokens' },
      { key: 'created_at', label: 'Data' },
    ],
  },
];

function formatCell(value: DbRow, key: string): string {
  if (value === null || value === undefined) return '—';
  if (key.includes('_at') || key === 'created_at' || key === 'updated_at') {
    try {
      return format(new Date(String(value)), 'dd/MM/yy HH:mm');
    } catch (err) {
      logger.error('Operation failed:', err);
      return String(value);
    }
  }
  if (typeof value === 'boolean') return value ? '✓' : '✗';
  if (typeof value === 'object') return JSON.stringify(value).slice(0, 60);
  const str = String(value);
  return str.length > 80 ? str.slice(0, 77) + '…' : str;
}

function AdminTable({ config }: { config: (typeof TABLE_CONFIG)[0] }) {
  const [search, setSearch] = useState('');
  const queryClient = useQueryClient();
  const termo = useDebounce(search.trim(), 300);

  const {
    data: filtered = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['admin', config.key, termo],
    queryFn: () => listAdminRows(config.key, RECORTE, { termo, colunas: config.busca }),
  });

  const handleDelete = async (id: string) => {
    try {
      await deleteAdminRow(config.key, id);
      toast.success('Registro removido');
      refetch();
      queryClient.invalidateQueries({ queryKey: [config.key] });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Erro desconhecido';
      toast.error(`Erro ao deletar: ${msg}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={`Buscar em ${config.label}...`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 bg-secondary/50 border-border/50"
          />
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-1.5">
          <RefreshCw className="h-3.5 w-3.5" /> Atualizar
        </Button>
        <Badge variant="secondary" className="text-meta">
          {isError
            ? 'Sem leitura'
            : filtered.length >= RECORTE
              ? `${RECORTE} mais recentes${termo ? ' da busca' : ''}`
              : `${filtered.length} registro${filtered.length !== 1 ? 's' : ''}`}
        </Badge>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : isError ? (
        <QueryErrorState
          error={error}
          onRetry={() => void refetch()}
          title="Não foi possível carregar os registros"
        />
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Database className="h-10 w-10 text-muted-foreground mb-3" />
          <p className="text-body-sm text-muted-foreground">Nenhum registro encontrado</p>
        </div>
      ) : (
        <div className="rounded-lg border border-border/50 overflow-hidden">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-secondary/30">
                  {config.columns.map((col) => (
                    <TableHead key={col.key} className="text-meta font-semibold whitespace-nowrap">
                      {col.label}
                    </TableHead>
                  ))}
                  <TableHead className="text-meta font-semibold w-[60px]">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((row: Record<string, unknown>) => (
                  <TableRow key={String(row.id)} className="hover:bg-secondary/20">
                    {config.columns.map((col) => (
                      <TableCell key={col.key} className="text-meta py-2.5 max-w-[200px] truncate">
                        {col.key === 'status' || col.key === 'level' ? (
                          <Badge variant="outline" className="text-meta">
                            {formatCell(row[col.key], col.key)}
                          </Badge>
                        ) : col.key === 'is_active' ? (
                          <span
                            className={
                              row[col.key] ? 'text-nexus-emerald' : 'text-muted-foreground'
                            }
                          >
                            {row[col.key] ? '✓ Ativo' : 'Inativo'}
                          </span>
                        ) : (
                          formatCell(row[col.key], col.key)
                        )}
                      </TableCell>
                    ))}
                    <TableCell className="py-2.5">
                      <AccessControl permission="team.roles">
                        <DangerousActionDialog
                          trigger={
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          }
                          title={`Excluir registro de ${config.label}`}
                          description={
                            <>
                              <p>
                                Este registro será removido permanentemente da tabela{' '}
                                <code>{config.key}</code>.
                              </p>
                              <p>
                                Esta ação não pode ser desfeita e pode quebrar referências em outras
                                tabelas.
                              </p>
                            </>
                          }
                          action="delete"
                          resourceType={config.key}
                          resourceId={String(row.id)}
                          resourceName={String((row as Record<string, unknown>).name ?? row.id)}
                          minReasonLength={10}
                          requirePassword={true}
                          confirmLabel="Excluir Registro"
                          metadata={{ table: config.key }}
                          onConfirm={async () => {
                            await handleDelete(String(row.id));
                          }}
                        />
                      </AccessControl>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminPage() {
  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Administração do Banco"
        description="Visualize e gerencie todos os dados do sistema: consulta, busca e exclusão de registros"
      />

      <div>
        <Tabs defaultValue="agents" className="space-y-4">
          <TabsList className="bg-secondary/50 flex-wrap h-auto gap-1 p-1">
            {TABLE_CONFIG.map((t) => (
              <TabsTrigger
                key={t.key}
                value={t.key}
                className="gap-1.5 text-meta data-[state=active]:bg-primary/10 data-[state=active]:text-primary"
              >
                <t.icon className="h-3.5 w-3.5" />
                {t.label}
              </TabsTrigger>
            ))}
            <TabsTrigger
              value="audit_trail"
              className="gap-1.5 text-meta data-[state=active]:bg-primary/10 data-[state=active]:text-primary"
            >
              <Shield className="h-3.5 w-3.5" />
              Audit Trail
            </TabsTrigger>
            <TabsTrigger
              value="maintenance"
              className="gap-1.5 text-meta data-[state=active]:bg-primary/10 data-[state=active]:text-primary"
            >
              <Wrench className="h-3.5 w-3.5" />
              Manutenção
            </TabsTrigger>
          </TabsList>

          {TABLE_CONFIG.map((t) => (
            <TabsContent key={t.key} value={t.key}>
              <AdminTable config={t} />
            </TabsContent>
          ))}
          <TabsContent value="audit_trail">
            <AuditTrailPanel />
          </TabsContent>
          <TabsContent value="maintenance">
            <MaintenanceRoutinesPanel />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
