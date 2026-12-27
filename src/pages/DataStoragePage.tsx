import { PageHeader } from '@/components/shared/PageHeader';
import { InfoHint } from '@/components/shared/InfoHint';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Database, Server, HardDrive, Cpu, Radio, FileText } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { getDataStorageStats } from '@/services/dataStorageService';
import { getSystemHealth } from '@/services/healthService';
import { QueryErrorState } from '@/components/shared/QueryErrorState';

/** `check` = a sonda do health-check que mede a peça; sem ela a tela não mostra latência. */
const stores: Array<{
  icon: typeof Database;
  name: string;
  type: string;
  status: 'active' | 'planned';
  desc: string;
  check?: string;
}> = [
  {
    icon: Database,
    name: 'pgvector',
    type: 'Vector DB',
    status: 'active',
    desc: 'Banco vetorial integrado via extensão PostgreSQL',
  },
  {
    icon: Server,
    name: 'PostgreSQL',
    type: 'Relational DB',
    status: 'active',
    check: 'database',
    desc: 'Banco principal para dados estruturados',
  },
  {
    icon: HardDrive,
    name: 'Object Storage',
    type: 'Files',
    status: 'active',
    check: 'storage',
    desc: 'Armazenamento de arquivos e artefatos',
  },
  {
    icon: Cpu,
    name: 'Redis Cache',
    type: 'Cache',
    status: 'planned',
    desc: 'Cache de sessão e estado do agente (requer Upstash ou similar)',
  },
  {
    icon: FileText,
    name: 'pgvector Store',
    type: 'Vector DB',
    status: 'active',
    desc: 'Chunks + embeddings para RAG e memória semântica',
  },
  {
    icon: Radio,
    name: 'Workflow Engine',
    type: 'Edge Functions',
    status: 'active',
    desc: 'Orquestração sequencial via Edge Functions',
  },
];

export default function DataStoragePage() {
  // Real counts from db
  const {
    data: stats,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['data_storage_stats'],
    queryFn: getDataStorageStats,
  });
  const { data: health } = useQuery({ queryKey: ['system_health'], queryFn: getSystemHealth });

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Dados & Armazenamento"
        description="Arquitetura de dados: bancos vetoriais, relacionais, cache e storage"
      />

      <InfoHint title="Por que banco vetorial?">
        Bancos vetoriais armazenam embeddings — representações numéricas de texto. Permitem busca
        semântica, onde o agente encontra informações por significado, não por palavras-chave
        exatas. Essencial para RAG de alta qualidade.
      </InfoHint>

      {isLoading && <p className="text-meta text-muted-foreground">Carregando contagens…</p>}
      {isError && <QueryErrorState error={error} onRetry={() => void refetch()} variant="inline" />}

      {/* Real usage stats */}
      {stats && (
        <div className="grid grid-cols-3 md:grid-cols-6 gap-3">
          {[
            { label: 'Agentes', value: stats.agents },
            { label: 'Knowledge Bases', value: stats.knowledgeBases },
            { label: 'Traces', value: stats.traces },
            { label: 'Avaliações', value: stats.evaluations },
            { label: 'Prompt Versions', value: stats.prompts },
            { label: 'Total de registros', value: stats.total },
          ].map((s) => (
            <div key={s.label} className="nexus-card text-center py-3">
              <p className="text-title-sm font-heading font-bold text-foreground">
                {s.value ?? 'Sem leitura'}
              </p>
              <p className="text-meta text-muted-foreground">{s.label}</p>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {stores.map((s) => {
          const latencia = s.check ? health?.checks?.[s.check]?.latency_ms : undefined;
          return (
            <div key={s.name} className="nexus-card">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
                    <s.icon className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-body-sm font-semibold text-foreground">{s.name}</h3>
                    <p className="text-meta text-muted-foreground">{s.type}</p>
                  </div>
                </div>
                <StatusBadge status={s.status} />
              </div>
              <p className="text-meta text-muted-foreground">{s.desc}</p>
              {s.check && (
                <div className="text-meta border-t border-border/50 pt-3 mt-3">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Latência na última checagem</span>
                    <span className="text-foreground font-mono">
                      {latencia == null ? '—' : `${latencia}ms`}
                    </span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
