/**
 * RestoreHistorySection — Lê todas as versões do agente e extrai as que foram
 * geradas via rollback (têm `config.restore_metadata`). Exibe um log compacto
 * com data, origem, opções restauradas e link para a versão criada.
 *
 * Cada entrada também expõe um botão "Desfazer" que cria uma NOVA versão
 * copiando os mesmos campos da versão imediatamente anterior ao rollback
 * (a versão de referência), revertendo o efeito sem apagar histórico.
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Undo2,
  FileText,
  Wrench,
  Cpu,
  ArrowRight,
  Clock,
  Loader2,
  AlertTriangle,
  TimerOff,
  Plus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { restoreAgentVersion, type AgentVersion } from '@/services/agentsService';
import { summarizeRestoreOptions } from './restoreHelpers';
import { supabaseExternal } from '@/integrations/supabase/externalClient';

/**
 * Fallback: busca uma versão específica do agente direto do servidor.
 *
 * Usado quando o `entry.preRollback` não está presente no estado local
 * (ex.: a lista `versions` é uma janela paginada / cacheada que não inclui
 * versões muito antigas, ou a query do React Query ainda não revalidou após
 * uma mudança em outra aba). Sem esse fallback, o "Desfazer" falharia com
 * "Sem versão de referência" mesmo quando a versão existe no banco.
 */
async function fetchAgentVersionById(versionId: string): Promise<AgentVersion | null> {
  const { data, error } = await supabaseExternal
    .from('agent_versions')
    .select('*')
    .eq('id', versionId)
    .maybeSingle();
  if (error) throw error;
  return (data as AgentVersion | null) ?? null;
}

interface RestoreMetadata {
  restored_from_version: number;
  restored_from_version_id: string;
  restored_at: string;
  options: { copyPrompt: boolean; copyTools: boolean; copyModel: boolean };
  custom_summary: string | null;
  config_overrides?: Record<string, unknown> | null;
  model_override?: string | null;
}

interface Props {
  agentId: string;
  versions: AgentVersion[];
}

interface RestoreEntry {
  versionId: string;
  versionNumber: number;
  changeSummary: string | null;
  meta: RestoreMetadata;
  /**
   * Versão imediatamente anterior ao rollback (a "referência" para desfazer).
   * Se for `null`, o rollback foi a primeira versão do agente e não há
   * referência para restaurar — botão Desfazer fica indisponível.
   */
  preRollback: AgentVersion | null;
}

function extractRestoreMeta(v: AgentVersion): RestoreMetadata | null {
  const cfg = v.config;
  if (!cfg || typeof cfg !== 'object') return null;
  const raw = (cfg as Record<string, unknown>).restore_metadata;
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.restored_from_version !== 'number') return null;
  const opts = (m.options ?? {}) as Record<string, unknown>;
  return {
    restored_from_version: m.restored_from_version,
    restored_from_version_id: String(m.restored_from_version_id ?? ''),
    restored_at: String(m.restored_at ?? v.created_at ?? ''),
    options: {
      copyPrompt: !!opts.copyPrompt,
      copyTools: !!opts.copyTools,
      copyModel: !!opts.copyModel,
    },
    custom_summary: typeof m.custom_summary === 'string' ? m.custom_summary : null,
    config_overrides: m.config_overrides as Record<string, unknown> | null,
    model_override: typeof m.model_override === 'string' ? m.model_override : null,
  };
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

const FIELD_LABELS = {
  copyPrompt: 'Prompt + missão',
  copyTools: 'Ferramentas',
  copyModel: 'Modelo + reasoning',
} as const;

// summarizeRestoreOptions movida para ./restoreHelpers.ts para reuso no AgentDetailPage.

/**
 * Janela após a qual o "Desfazer rollback" expira automaticamente.
 * 5 minutos é uma janela curta o suficiente para forçar uma decisão rápida
 * sobre o rollback recém-aplicado, e longa o suficiente para uma sanidade
 * mínima (revisar diff, abrir gráficos, etc.).
 */
const UNDO_WINDOW_MS = 5 * 60 * 1000;

/**
 * Formata o tempo restante (em ms) como `m:ss` para exibição no contador.
 * Valores ≤0 retornam "0:00" — o componente já trata isso como expirado.
 */
function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/**
 * Hook leve que retorna o "agora" e dispara re-render a cada segundo,
 * mas APENAS enquanto `active` for `true`. Quando todas as entradas já
 * expiraram, o intervalo é desligado e o componente para de re-renderizar.
 */
function useTickingNow(active: boolean): number {
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

export function RestoreHistorySection({ agentId, versions }: Props) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [undoTarget, setUndoTarget] = useState<RestoreEntry | null>(null);
  const [filter, setFilter] = useState<'all' | 'prompt' | 'tools' | 'model'>('all');

  // Re-uses overrides from a history entry for a NEW rollback
  const handleReuseOverrides = (entry: RestoreEntry) => {
    // This communicates with the parent (AgentDetailPage) via a custom event
    // or we could just trigger the rollback dialog with pre-filled state.
    // Since we are in the same component tree, we'll dispatch a custom event
    // that AgentDetailPage can listen to, or better, we'll just show a toast
    // with instructions for now if the parent state is hard to reach.
    // BETTER: we'll add a state in AgentDetailPage to handle "Pending Overrides".
    window.dispatchEvent(
      new CustomEvent('nexus:apply-rollback-overrides', {
        detail: {
          options: entry.meta.options,
          configOverrides: entry.meta.config_overrides,
          modelOverride: entry.meta.model_override,
        },
      }),
    );
    toast.info(`Configurações de v${entry.versionNumber} preparadas para um novo rollback.`);
  };

  // versions vem ordenado do mais recente para o mais antigo. A versão
  // imediatamente posterior na lista (índice maior) é a "pré-rollback".
  const entries = useMemo<RestoreEntry[]>(() => {
    const result: RestoreEntry[] = [];
    versions.forEach((v, idx) => {
      const meta = extractRestoreMeta(v);
      if (!meta) return;

      // Aplicar filtro
      if (filter === 'prompt' && !meta.options.copyPrompt) return;
      if (filter === 'tools' && !meta.options.copyTools) return;
      if (filter === 'model' && !meta.options.copyModel) return;

      result.push({
        versionId: v.id,
        versionNumber: v.version,
        changeSummary: v.change_summary,
        meta,
        preRollback: versions[idx + 1] ?? null,
      });
    });
    return result.sort(
      (a, b) => new Date(b.meta.restored_at).getTime() - new Date(a.meta.restored_at).getTime(),
    );
  }, [versions, filter]);

  // A "versão atual" é sempre a primeira (mais recente) — usada como base do
  // merge ao desfazer, garantindo que campos não restaurados sejam preservados.
  const currentVersion = versions[0];

  // Maior `restored_at` entre todas as entradas — usado para decidir se ainda
  // vale a pena ligar o intervalo de tick. Se nem o rollback mais recente
  // estiver dentro da janela, ninguém estará e podemos parar de re-renderizar.
  const latestRestoredAt = useMemo<number>(() => {
    let max = 0;
    for (const e of entries) {
      const ts = new Date(e.meta.restored_at).getTime();
      if (Number.isFinite(ts) && ts > max) max = ts;
    }
    return max;
  }, [entries]);

  // Liga o tick somente enquanto pelo menos uma entrada ainda está na janela.
  const tickActive = latestRestoredAt > 0 && Date.now() - latestRestoredAt < UNDO_WINDOW_MS;
  const now = useTickingNow(tickActive);

  const undoMut = useMutation({
    mutationFn: async (entry: RestoreEntry) => {
      // 0. Pre-flight: garante que NÃO foi criada uma versão posterior ao
      //    rollback que estamos prestes a desfazer. Se existir, abortar e
      //    pedir reload — desfazer cegamente sobrescreveria o trabalho novo.
      const { data: latest, error: latestErr } = await supabaseExternal
        .from('agent_versions')
        .select('version, id, change_summary, created_at')
        .eq('agent_id', agentId)
        .order('version', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestErr) {
        throw new Error(`Não foi possível verificar a versão mais recente: ${latestErr.message}`);
      }
      if (latest && typeof latest.version === 'number' && latest.version > entry.versionNumber) {
        // Marcador especial para o onError exibir o toast com ação "Recarregar".
        const err = new Error(
          `Uma versão nova foi criada simultaneamente. ` +
            `Por favor, recarregue a página antes de tentar desfazer o rollback.`,
        );
        (err as Error & { stale?: boolean; latestVersion?: number }).stale = true;
        (err as Error & { stale?: boolean; latestVersion?: number }).latestVersion = latest.version;
        throw err;
      }

      // 1. Tenta usar a versão de referência já presente no estado local.
      let preRollback: AgentVersion | null = entry.preRollback;

      // 2. Fallback: se o estado local não tem a versão (lista paginada,
      //    cache desatualizado, etc.), busca direto do servidor usando o
      //    `restored_from_version_id` que o próprio rollback registrou.
      if (!preRollback && entry.meta.restored_from_version_id) {
        try {
          preRollback = await fetchAgentVersionById(entry.meta.restored_from_version_id);
          // Revalida a lista para que próximas interações já tenham o estado correto.
          if (preRollback) {
            queryClient.invalidateQueries({ queryKey: ['agent_versions', agentId] });
            queryClient.invalidateQueries({ queryKey: ['agent-versions', agentId] });
          }
        } catch (err) {
          throw new Error(
            `Falha ao recarregar a versão de referência (v${entry.meta.restored_from_version}) do servidor: ${
              err instanceof Error ? err.message : 'erro desconhecido'
            }`,
          );
        }
      }

      if (!preRollback) {
        throw new Error(
          `Versão de referência (v${entry.meta.restored_from_version}) não encontrada — pode ter sido apagada.`,
        );
      }

      return restoreAgentVersion(agentId, preRollback, currentVersion, {
        copyPrompt: entry.meta.options.copyPrompt,
        copyTools: entry.meta.options.copyTools,
        copyModel: entry.meta.options.copyModel,
        customSummary: `Desfazer rollback v${entry.versionNumber} → restaurado de v${preRollback.version}`,
        configOverrides: entry.meta.config_overrides as Record<string, unknown>,
        modelOverride: entry.meta.model_override,
      });
    },
    onSuccess: (data, entry) => {
      queryClient.invalidateQueries({ queryKey: ['agent_versions', agentId] });
      queryClient.invalidateQueries({ queryKey: ['agent', agentId] });
      setUndoTarget(null);
      // summary unused after description change
      const shortSummary = summarizeRestoreOptions(entry.meta.options);
      toast.success(`Desfazer rollback: ${shortSummary}`, {
        description: `v${data.version} criada a partir de v${entry.preRollback?.version ?? entry.meta.restored_from_version}.`,
        action: {
          label: 'Ver na timeline',
          onClick: () => navigate(`/agents/${agentId}/versions/v/${data.id}`),
        },
        duration: 6000,
      });
    },
    onError: (e: Error) => {
      const stale = (e as Error & { stale?: boolean }).stale;
      if (stale) {
        // Caso "drift": já existe versão mais nova no servidor. Toast com
        // ação para revalidar as queries — depois disso o componente
        // re-renderiza com o estado correto e o usuário decide se ainda
        // quer desfazer (provavelmente não, sem antes revisar a v nova).
        setUndoTarget(null);
        toast.error(e.message, {
          duration: 10000,
          action: {
            label: 'Recarregar',
            onClick: () => {
              queryClient.invalidateQueries({ queryKey: ['agent_versions', agentId] });
              queryClient.invalidateQueries({ queryKey: ['agent-versions', agentId] });
              queryClient.invalidateQueries({ queryKey: ['agent', agentId] });
            },
          },
        });
        return;
      }
      toast.error(e.message || 'Falha ao desfazer rollback');
    },
  });

  if (entries.length === 0) return null;

  const nextVersionNumber = (currentVersion?.version ?? 0) + 1;

  return (
    <div className="nexus-card mt-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Undo2 className="h-4 w-4" className="h-3.5 w-3.5 text-nexus-amber" aria-hidden />
          <h3 className="text-body-sm font-heading font-semibold text-foreground">
            Histórico de Restaurações
          </h3>
          <span className="text-meta font-mono text-muted-foreground bg-secondary/50 px-1.5 py-0.5 rounded">
            {entries.length}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <FilterButton active={filter === 'all'} onClick={() => setFilter('all')} label="Tudo" />
          <FilterButton
            active={filter === 'prompt'}
            onClick={() => setFilter('prompt')}
            label="Prompt"
          />
          <FilterButton
            active={filter === 'tools'}
            onClick={() => setFilter('tools')}
            label="Tools"
          />
          <FilterButton
            active={filter === 'model'}
            onClick={() => setFilter('model')}
            label="Modelo"
          />
        </div>
      </div>

      <ol className="space-y-2 max-h-[280px] overflow-y-auto">
        {entries.length === 0 && (
          <li className="flex flex-col items-center justify-center py-8 text-center bg-secondary/10 rounded-lg border border-dashed border-border/40">
            <Clock className="h-4 w-4" className="h-6 w-6 text-muted-foreground/40 mb-2" />
            <p className="text-meta text-muted-foreground">
              Nenhum rollback encontrado para este filtro.
            </p>
            {filter !== 'all' && (
              <Button
                variant="link"
                size="sm"
                className="text-meta h-auto p-0 mt-1"
                onClick={() => setFilter('all')}
              >
                Limpar filtros
              </Button>
            )}
          </li>
        )}
        {entries.map((entry) => {
          const restoredAtMs = new Date(entry.meta.restored_at).getTime();
          const expiresAt = Number.isFinite(restoredAtMs) ? restoredAtMs + UNDO_WINDOW_MS : 0;
          const remainingMs = expiresAt - now;
          const expired = !Number.isFinite(restoredAtMs) || remainingMs <= 0;
          // Aviso visual quando faltar < 1 min — destaca a urgência da decisão.
          const urgent = !expired && remainingMs < 60 * 1000;
          // Pode desfazer se temos a versão de referência localmente OU
          // pelo menos o id dela (fallback recarrega do servidor on-click).
          // hasReference removido.
          // "Stale": existe versão local mais nova que a deste rollback.
          // Bloqueia o undo até o usuário recarregar e revisar.
          const stale = !!currentVersion && currentVersion.version > entry.versionNumber;
          // const canUndo removido pois o onClick agora lida com stale separadamente.
          const isUndoingThis = undoMut.isPending && undoTarget?.versionId === entry.versionId;
          return (
            <li
              key={entry.versionId}
              className="rounded-lg border border-border/60 bg-secondary/20 hover:bg-secondary/30 transition-colors px-3 py-2.5"
            >
              {/* Linha principal: v{src} → v{new} + data */}
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5 text-meta font-mono">
                  <span className="text-muted-foreground">v{entry.meta.restored_from_version}</span>
                  <ArrowRight className="h-4 w-4" className="h-3 w-3 text-nexus-amber" aria-hidden />
                  <button
                    type="button"
                    onClick={() => navigate(`/agents/${agentId}/versions/v/${entry.versionId}`)}
                    className="font-bold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded"
                    title={`Abrir v${entry.versionNumber} no gerenciador de versões`}
                  >
                    v{entry.versionNumber}
                  </button>
                </div>
                <div className="flex items-center gap-1 text-meta text-muted-foreground">
                  <Clock className="h-4 w-4" className="h-2.5 w-2.5" aria-hidden />
                  <time dateTime={entry.meta.restored_at}>
                    {formatDate(entry.meta.restored_at)}
                  </time>
                </div>
              </div>

              {/* Summary (custom ou auto) */}
              {entry.changeSummary && (
                <p className="text-meta text-foreground mb-1 truncate" title={entry.changeSummary}>
                  {entry.changeSummary}
                </p>
              )}

              {/* Resumo curto das opções (sempre presente, complementa os badges) */}
              <p className="text-meta text-muted-foreground italic mb-1.5">
                {summarizeRestoreOptions(entry.meta.options, {
                  config: entry.meta.config_overrides as Record<string, unknown>,
                  model: entry.meta.model_override,
                })}
              </p>

              {/* Badges das opções restauradas + ações */}
              <div className="flex items-center gap-1 flex-wrap">
                <RestoreOptionBadge
                  active={entry.meta.options.copyPrompt}
                  icon={<FileText className="h-4 w-4" className="h-2.5 w-2.5" aria-hidden />}
                  label="prompt"
                />
                <RestoreOptionBadge
                  active={entry.meta.options.copyTools}
                  icon={<Wrench className="h-4 w-4" className="h-2.5 w-2.5" aria-hidden />}
                  label="ferramentas"
                />
                <RestoreOptionBadge
                  active={entry.meta.options.copyModel}
                  icon={<Cpu className="h-4 w-4" className="h-2.5 w-2.5" aria-hidden />}
                  label="modelo"
                />
                {entry.meta.custom_summary && (
                  <span className="text-caption uppercase tracking-wider text-primary bg-primary/10 px-1.5 py-0.5 rounded font-semibold">
                    personalizado
                  </span>
                )}
                {entry.meta.config_overrides && (
                  <span
                    className="text-caption uppercase tracking-wider text-nexus-amber bg-nexus-amber/10 px-1.5 py-0.5 rounded font-semibold border border-nexus-amber/20"
                    title={`Ajustes manuais: ${Object.entries(entry.meta.config_overrides)
                      .map(([k, v]) => `${k}=${v}`)
                      .join(', ')}`}
                  >
                    ajustes manuais
                  </span>
                )}
                {entry.meta.model_override && (
                  <span
                    className="text-caption uppercase tracking-wider text-nexus-emerald bg-nexus-emerald/10 px-1.5 py-0.5 rounded font-semibold border border-nexus-emerald/20"
                    title={`Modelo alterado para: ${entry.meta.model_override}`}
                  >
                    modelo novo
                  </span>
                )}
                {(entry.meta.config_overrides || entry.meta.model_override) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-5 px-1.5 text-caption gap-1 text-nexus-amber hover:bg-nexus-amber/10 border border-nexus-amber/20"
                    onClick={() => handleReuseOverrides(entry)}
                    title="Reutilizar estas mesmas configurações em um novo rollback"
                  >
                    <Plus className="h-4 w-4" className="h-2.5 w-2.5" /> Reutilizar ajustes
                  </Button>
                )}
                <div className="ml-auto flex items-center gap-1">
                  {/* Contador da janela de undo. Mostra mm:ss enquanto ativo,
                      pisca em vermelho no último minuto, e vira "expirado"
                      (com ícone de timer riscado) depois que a janela acaba. */}
                  {expired ? (
                    <span
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-meta font-mono bg-muted/40 text-muted-foreground border border-border/40"
                      title={`Janela de ${UNDO_WINDOW_MS / 60000} min para desfazer já expirou`}
                    >
                      <TimerOff className="h-4 w-4" className="h-2.5 w-2.5" aria-hidden />
                      expirado
                    </span>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-meta font-mono tabular-nums border ${
                        urgent
                          ? 'bg-destructive/10 text-destructive border-destructive/30 animate-pulse'
                          : 'bg-nexus-amber/10 text-nexus-amber border-nexus-amber/30'
                      }`}
                      title={`Você ainda pode desfazer este rollback por mais ${formatRemaining(remainingMs)} (janela total de ${UNDO_WINDOW_MS / 60000} min)`}
                      aria-live="polite"
                    >
                      <Clock className="h-4 w-4" className="h-2.5 w-2.5" aria-hidden />
                      {formatRemaining(remainingMs)}
                    </span>
                  )}
                  {/* Badge de "stale" — mostra quando há versão mais nova
                      que torna o undo cego perigoso. */}
                  {stale && (
                    <span
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-meta bg-destructive/10 text-destructive border border-destructive/30"
                      title={`Versão atual v${currentVersion?.version} é posterior — recarregue antes de desfazer`}
                    >
                      <AlertTriangle className="h-4 w-4" className="h-2.5 w-2.5" aria-hidden />
                      desatualizado
                    </span>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-5 px-1.5 text-meta gap-0.5 text-nexus-amber hover:text-nexus-amber hover:bg-nexus-amber/10 disabled:opacity-40"
                    onClick={() => {
                      if (stale) {
                        toast.error(
                          `Uma versão mais nova (v${currentVersion.version}) foi detectada. Recarregue para revisar antes de desfazer.`,
                          {
                            action: {
                              label: 'Recarregar',
                              onClick: () => {
                                queryClient.invalidateQueries({
                                  queryKey: ['agent_versions', agentId],
                                });
                                queryClient.invalidateQueries({ queryKey: ['agent', agentId] });
                              },
                            },
                          },
                        );
                        return;
                      }
                      setUndoTarget(entry);
                    }}
                    disabled={isUndoingThis || expired}
                    title={
                      expired
                        ? `Janela de ${UNDO_WINDOW_MS / 60000} min para desfazer expirou — restaure manualmente pelo gerenciador de versões`
                        : stale
                          ? `Versão mais nova (v${currentVersion?.version}) já existe — recarregue antes de desfazer`
                          : !entry.preRollback
                            ? 'Sem versão de referência anterior — não é possível desfazer'
                            : `Desfazer este rollback restaurando os mesmos campos de v${entry.preRollback?.version} (expira em ${formatRemaining(remainingMs)})`
                    }
                  >
                    {isUndoingThis ? (
                      <Loader2 className="h-4 w-4" className="h-2.5 w-2.5 animate-spin" />
                    ) : (
                      <Undo2 className="h-4 w-4" className="h-2.5 w-2.5" aria-hidden />
                    )}
                    Desfazer
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-5 px-1.5 text-meta gap-0.5"
                    onClick={() => navigate(`/agents/${agentId}/versions/v/${entry.versionId}`)}
                  >
                    Ver versão <ArrowRight className="h-4 w-4" className="h-2.5 w-2.5" aria-hidden />
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {/* Modal de confirmação do "Desfazer rollback".
          Mostra: o rollback alvo, a versão de referência (pré-rollback),
          os campos que serão restaurados e a nova versão que será criada. */}
      {(() => {
        // Estado da janela de undo para o alvo aberto no modal — recalculado
        // a cada tick para que o botão de confirmar fique desabilitado
        // automaticamente caso a janela expire enquanto o diálogo está aberto.
        const targetRestoredAt = undoTarget ? new Date(undoTarget.meta.restored_at).getTime() : 0;
        const targetExpiresAt =
          Number.isFinite(targetRestoredAt) && targetRestoredAt > 0
            ? targetRestoredAt + UNDO_WINDOW_MS
            : 0;
        const targetRemainingMs = targetExpiresAt - now;
        const targetExpired = !undoTarget || targetExpiresAt === 0 || targetRemainingMs <= 0;
        const targetUrgent = !targetExpired && targetRemainingMs < 60 * 1000;
        // "Stale" segundo o estado LOCAL: outra versão (manual ou outro
        // rollback) já foi criada depois deste rollback. Detectado pela
        // diferença entre versionNumber do rollback e a versão head local.
        // O check no servidor (no mutationFn) é o gate definitivo; este aqui
        // é só para sinalizar visualmente antes do clique.
        const targetStale =
          !!undoTarget && !!currentVersion && currentVersion.version > undoTarget.versionNumber;
        return (
          <AlertDialog
            open={!!undoTarget}
            onOpenChange={(open) => {
              if (!open && !undoMut.isPending) setUndoTarget(null);
            }}
          >
            <AlertDialogContent className="max-w-xl">
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center gap-2">
                  <Undo2 className="h-4 w-4" className="h-5 w-5 text-nexus-amber" aria-hidden />
                  Confirmar Desfazer Rollback
                </AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-3 text-body-sm">
                    <p>
                      Será criada uma nova versão{' '}
                      <span className="font-mono font-semibold text-foreground">
                        v{nextVersionNumber}
                      </span>{' '}
                      copiando os mesmos campos do rollback original — mas vindos da versão de
                      referência{' '}
                      <span className="font-mono font-semibold text-foreground">
                        v{undoTarget?.preRollback?.version}
                      </span>{' '}
                      (estado anterior ao rollback).
                    </p>

                    {/* Quadro comparativo: rollback alvo, referência e nova versão */}
                    <div className="rounded-lg bg-secondary/40 p-3 text-meta space-y-1.5">
                      <div className="flex justify-between gap-2">
                        <span className="text-muted-foreground">Rollback que será desfeito</span>
                        <span className="font-mono text-foreground">
                          v{undoTarget?.versionNumber}
                          {undoTarget?.meta.restored_from_version !== undefined && (
                            <span className="text-muted-foreground/70">
                              {' '}
                              (restaurado de v{undoTarget.meta.restored_from_version})
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-muted-foreground">Versão de referência</span>
                        <span className="font-mono text-foreground">
                          v{undoTarget?.preRollback?.version} ·{' '}
                          {String(undoTarget?.preRollback?.model ?? '—')}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-muted-foreground">Nova versão</span>
                        <span className="font-mono text-nexus-emerald">v{nextVersionNumber}</span>
                      </div>
                    </div>

                    {/* Lista de campos que serão restaurados — espelha o rollback original */}
                    <fieldset className="rounded-lg border border-border bg-card/40 p-3">
                      <legend className="text-meta font-semibold uppercase tracking-wider text-foreground px-1">
                        Campos que serão restaurados
                      </legend>
                      <ul className="space-y-1.5 mt-1">
                        {(['copyPrompt', 'copyTools', 'copyModel'] as const).map((key) => {
                          const active = !!undoTarget?.meta.options[key];
                          const Icon =
                            key === 'copyPrompt' ? FileText : key === 'copyTools' ? Wrench : Cpu;
                          return (
                            <li
                              key={key}
                              className={`flex items-center gap-2 text-meta ${
                                active ? 'text-foreground' : 'text-muted-foreground/50 line-through'
                              }`}
                            >
                              <Icon className="h-4 w-4"
                                className={`h-3 w-3 ${
                                  active ? 'text-primary' : 'text-muted-foreground/40'
                                }`}
                                aria-hidden
                              />
                              {FIELD_LABELS[key]}
                              {!active && (
                                <span className="text-meta uppercase tracking-wider text-muted-foreground/60">
                                  (não incluído)
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </fieldset>

                    {/* Banner do contador da janela de undo dentro do modal —
                    espelha o badge da lista para reforçar a urgência. */}
                    {undoTarget &&
                      (targetExpired ? (
                        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 text-meta text-destructive">
                          <AlertTriangle className="h-4 w-4" className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden />
                          <span>
                            A janela de <strong>{UNDO_WINDOW_MS / 60000} minutos</strong> para
                            desfazer este rollback expirou. Para reverter, abra o gerenciador de
                            versões e restaure manualmente a partir de v
                            {undoTarget.preRollback?.version ?? '—'}.
                          </span>
                        </div>
                      ) : (
                        <div
                          className={`flex items-center gap-2 rounded-lg border p-2.5 text-meta ${
                            targetUrgent
                              ? 'border-destructive/30 bg-destructive/5 text-destructive'
                              : 'border-nexus-amber/30 bg-nexus-amber/5 text-nexus-amber'
                          }`}
                          aria-live="polite"
                        >
                          <Clock className="h-4 w-4" className="h-3.5 w-3.5 shrink-0" aria-hidden />
                          <span>
                            Janela para desfazer expira em{' '}
                            <strong className="font-mono tabular-nums">
                              {formatRemaining(targetRemainingMs)}
                            </strong>
                            . Após esse prazo, o botão de confirmar será desabilitado.
                          </span>
                        </div>
                      ))}

                    {/* Aviso quando o rollback não tem nenhuma referência —
                    nem local nem id no metadata (caso muito raro: rollback
                    aplicado contra a primeira versão do agente). */}
                    {undoTarget &&
                      !undoTarget.preRollback &&
                      !undoTarget.meta.restored_from_version_id && (
                        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 text-meta text-destructive">
                          <AlertTriangle className="h-4 w-4" className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden />
                          <span>
                            Não há versão anterior ao rollback para usar como referência — não é
                            possível desfazer.
                          </span>
                        </div>
                      )}

                    {/* Aviso informativo: vamos recarregar do servidor on-confirm. */}
                    {undoTarget &&
                      !undoTarget.preRollback &&
                      undoTarget.meta.restored_from_version_id && (
                        <div className="flex items-start gap-2 rounded-lg border border-nexus-amber/30 bg-nexus-amber/5 p-2.5 text-meta text-nexus-amber">
                          <AlertTriangle className="h-4 w-4" className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden />
                          <span>
                            A versão de referência (v{undoTarget.meta.restored_from_version}) não
                            está carregada localmente — será recarregada do servidor ao confirmar.
                          </span>
                        </div>
                      )}

                    {/* Aviso de drift: versão mais nova já criada após o rollback. */}
                    {targetStale && undoTarget && (
                      <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 text-meta text-destructive">
                        <AlertTriangle className="h-4 w-4" className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden />
                        <span>
                          Foi criada uma versão mais nova (v{currentVersion?.version}) depois deste
                          rollback (v{undoTarget.versionNumber}). Recarregue antes de desfazer para
                          revisar o que mudou — desfazer agora pode sobrescrever essas mudanças.
                        </span>
                      </div>
                    )}

                    <p className="text-meta text-muted-foreground">
                      Nenhum histórico será apagado — desfazer o rollback é não destrutivo e cria
                      uma nova versão.
                    </p>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                {targetStale && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      queryClient.invalidateQueries({ queryKey: ['agent_versions', agentId] });
                      queryClient.invalidateQueries({ queryKey: ['agent-versions', agentId] });
                      queryClient.invalidateQueries({ queryKey: ['agent', agentId] });
                      setUndoTarget(null);
                    }}
                    disabled={undoMut.isPending}
                  >
                    Recarregar
                  </Button>
                )}
                <AlertDialogCancel disabled={undoMut.isPending}>Cancelar</AlertDialogCancel>
                <AlertDialogAction
                  onClick={(e) => {
                    e.preventDefault();
                    if (undoTarget && !targetExpired && !targetStale) undoMut.mutate(undoTarget);
                  }}
                  disabled={
                    undoMut.isPending ||
                    targetExpired ||
                    targetStale ||
                    (!undoTarget?.preRollback && !undoTarget?.meta.restored_from_version_id)
                  }
                  className="gap-1.5"
                  title={
                    targetExpired
                      ? `Janela de ${UNDO_WINDOW_MS / 60000} min para desfazer expirou`
                      : targetStale
                        ? 'Versão mais nova detectada — recarregue antes de desfazer'
                        : !undoTarget?.preRollback && !undoTarget?.meta.restored_from_version_id
                          ? 'Sem versão de referência anterior'
                          : `Confirmar — expira em ${formatRemaining(targetRemainingMs)}`
                  }
                >
                  {undoMut.isPending ? (
                    <Loader2 className="h-4 w-4" className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Undo2 className="h-4 w-4" className="h-3.5 w-3.5" aria-hidden />
                  )}
                  {targetExpired
                    ? 'Janela expirada'
                    : targetStale
                      ? 'Recarregue antes'
                      : 'Confirmar desfazer'}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        );
      })()}
    </div>
  );
}

function FilterButton({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-caption uppercase tracking-wider px-1.5 py-0.5 rounded transition-colors ${
        active
          ? 'bg-primary/20 text-primary font-bold border border-primary/30'
          : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground border border-transparent'
      }`}
    >
      {label}
    </button>
  );
}
function RestoreOptionBadge({
  active,
  icon,
  label,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-meta font-mono ${
        active
          ? 'bg-primary/10 text-primary border border-primary/20'
          : 'bg-muted/30 text-muted-foreground/50 border border-border/40 line-through'
      }`}
    >
      {icon}
      {label}
    </span>
  );
}
