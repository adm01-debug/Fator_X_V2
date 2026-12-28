/**
 * useSlackConfig — Slack integration config (Módulo 1)
 *
 * Reads/writes:
 *  - slack_workspace_config (workspace-scoped, one row per workspace)
 *  - slack_channel_routes   (list of routes)
 *
 * All queries are workspace-scoped and rely on RLS for admin gating.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { useCurrentWorkspace } from './useCurrentWorkspace';
import { toast } from 'sonner';
import { logger } from '@/lib/logger';
import { carimboDoInquilino } from '@/lib/inquilino';

export type SlackSeverity = 'info' | 'warning' | 'error' | 'critical';
export type SlackCategory =
  | 'security_alert'
  | 'partition_automation_failure'
  | 'circuit_breaker'
  | 'high_cost'
  | 'agent_failure'
  | 'system_error'
  | 'custom';

export interface SlackWorkspaceConfig {
  id: string;
  workspace_id: string;
  slack_team_id: string;
  slack_team_name: string | null;
  bot_user_id: string;
  bot_display_name: string | null;
  installed_at: string;
  last_verified_at: string | null;
  is_active: boolean;
}

export interface SlackChannelRoute {
  id: string;
  workspace_id: string;
  category: SlackCategory;
  category_label: string | null;
  channel_id: string;
  channel_name: string | null;
  min_severity: SlackSeverity;
  enabled: boolean;
  mention_users: string[];
  created_at: string;
  updated_at: string;
}

/**
 * Etapa 143 do `docs/qa/04-PLANO.md` (achado HK-UPSERT-01) — com correção ao
 * diagnóstico, medida no banco de produção em 02/12.
 *
 * O plano (e o achado) partem de que as tabelas de Slack têm `UNIQUE` na chave
 * natural e que só falta declarar `onConflict`. **Não têm.** Medido em
 * `pg_indexes` e `pg_constraint`: `slack_agent_notifications`,
 * `slack_rag_sources`, `slack_bot_bindings` e `slack_channel_routes` têm
 * EXATAMENTE um índice único cada — a própria primary key `(id)`. A migration
 * `20260722112903_…sql`, que cria esses `UNIQUE`, não está aplicada.
 *
 * Isso inverte o sintoma e invalida o conserto sugerido:
 *  - `upsert` SEM `onConflict` e sem `id` não falha: é INSERT puro e DUPLICA a
 *    linha a cada gravação (o plano previa erro 23505, que não acontece);
 *  - `upsert` COM `onConflict` numa coluna sem índice único falha com 42P10
 *    ("no unique or exclusion constraint matching the ON CONFLICT
 *    specification") — é o caso de `slack_bot_bindings`, que o plano aponta
 *    como "o padrão correto da casa, copie-o". Hoje ele não salva nada.
 *
 * Então cada gravação procura a linha pela chave natural e decide entre
 * `update` e `insert`. Funciona com ou sem o `UNIQUE`, e continua correta se a
 * migration for aplicada depois. Criar os índices únicos é DDL em produção
 * (decisão do dono); com eles, isto pode voltar a ser `upsert` + `onConflict`.
 *
 * Limite honesto: sem `UNIQUE`, duas gravações simultâneas da mesma chave ainda
 * podem inserir duas linhas. O índice único é o que fecha a corrida; este
 * caminho fecha a duplicação do uso normal, que é o que acontece hoje.
 */
async function acharIdPorChaveNatural(
  tabela:
    | 'slack_agent_notifications'
    | 'slack_rag_sources'
    | 'slack_bot_bindings'
    | 'slack_channel_routes',
  chave: Record<string, string>,
): Promise<string | null> {
  let busca = supabaseExternal.from(tabela).select('id');
  for (const [coluna, valor] of Object.entries(chave)) {
    busca = busca.eq(coluna, valor);
  }
  // `order` + `limit(1)`: sem índice único pode haver duplicata herdada, e a
  // escolha não pode depender do plano do Postgres.
  const { data, error } = await busca.order('id', { ascending: true }).limit(1).maybeSingle();
  if (error) throw error;
  return (data?.id as string | undefined) ?? null;
}

export interface UpsertRouteInput {
  id?: string;
  category: SlackCategory;
  category_label?: string;
  channel_id: string;
  channel_name?: string;
  min_severity: SlackSeverity;
  enabled: boolean;
  mention_users?: string[];
}

const CONFIG_KEY = (ws: string | null) => ['slack', 'config', ws] as const;
const ROUTES_KEY = (ws: string | null) => ['slack', 'routes', ws] as const;

export function useSlackConfig() {
  const { workspaceId, loading: carregandoWorkspace } = useCurrentWorkspace();
  const qc = useQueryClient();

  const configQuery = useQuery({
    queryKey: CONFIG_KEY(workspaceId),
    enabled: !!workspaceId,
    queryFn: async (): Promise<SlackWorkspaceConfig | null> => {
      const { data, error } = await supabaseExternal
        .from('slack_workspace_config')
        .select('*')
        .eq('workspace_id', workspaceId!)
        .maybeSingle();
      if (error) throw error;
      return (data as SlackWorkspaceConfig) ?? null;
    },
  });

  const routesQuery = useQuery({
    queryKey: ROUTES_KEY(workspaceId),
    enabled: !!workspaceId,
    queryFn: async (): Promise<SlackChannelRoute[]> => {
      const { data, error } = await supabaseExternal
        .from('slack_channel_routes')
        .select('*')
        .eq('workspace_id', workspaceId!)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data as SlackChannelRoute[]) ?? [];
    },
  });

  const upsertRoute = useMutation({
    mutationFn: async (input: UpsertRouteInput) => {
      if (!workspaceId) throw new Error('Workspace não identificado');
      const { id: idDoFormulario, ...camposDaRota } = input;
      const payload = {
        ...camposDaRota,
        workspace_id: workspaceId,
        mention_users: input.mention_users ?? [],
      };
      // `input.id` vem do formulário de edição e tem precedência sobre a chave
      // natural: editando uma rota e trocando a categoria ou o canal, a busca
      // pela chave natural não acha nada e isto cairia no `insert`, criando uma
      // segunda linha em vez de alterar a que o usuário abriu.
      const existenteId =
        idDoFormulario ??
        (await acharIdPorChaveNatural('slack_channel_routes', {
          workspace_id: workspaceId,
          category: input.category,
          channel_id: input.channel_id,
        }));
      const consulta = existenteId
        ? supabaseExternal.from('slack_channel_routes').update(payload).eq('id', existenteId)
        : supabaseExternal
            .from('slack_channel_routes')
            .insert({ ...payload, ...(await carimboDoInquilino(workspaceId)) });
      const { data, error } = await consulta.select().single();
      if (error) throw error;
      return data as SlackChannelRoute;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ROUTES_KEY(workspaceId) });
      toast.success('Rota Slack salva');
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Falha ao salvar rota';
      logger.error('upsertRoute failed', { error: msg });
      toast.error(msg);
    },
  });

  const deleteRoute = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabaseExternal
        .from('slack_channel_routes')
        .delete()
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('A rota não foi removida: sem permissão ou já removida.');
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ROUTES_KEY(workspaceId) });
      toast.success('Rota removida');
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Falha ao remover rota';
      toast.error(msg);
    },
  });

  const testRoute = useMutation({
    mutationFn: async (route: SlackChannelRoute) => {
      if (!workspaceId) throw new Error('Workspace não identificado');
      const { data, error } = await supabaseExternal.functions.invoke('slack-alert-dispatcher', {
        body: {
          test: true,
          alert: {
            workspace_id: workspaceId,
            category: route.category,
            severity: route.min_severity,
            title: `Teste de alerta — ${route.category_label ?? route.category}`,
            description:
              'Este é um alerta de teste enviado pelo Nexus para validar a rota configurada.',
            metadata: { origin: 'manual_test', route_id: route.id },
          },
        },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => toast.success('Mensagem de teste enviada ao Slack'),
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Falha no teste';
      toast.error(msg);
    },
  });

  const verifyConnection = useMutation({
    mutationFn: async () => {
      if (!workspaceId) throw new Error('Workspace não identificado');
      const { data, error } = await supabaseExternal.functions.invoke('slack-verify-connection', {
        body: { workspace_id: workspaceId },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: CONFIG_KEY(workspaceId) });
      toast.success('Conexão Slack verificada');
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Falha na verificação';
      toast.error(msg);
    },
  });

  const semWorkspace =
    !workspaceId && !carregandoWorkspace
      ? new Error('Não foi possível identificar o seu workspace. Recarregue a página.')
      : null;

  return {
    workspaceId,
    config: configQuery.data ?? null,
    isConfigured: !!configQuery.data?.is_active,
    routes: routesQuery.data ?? [],
    loading: carregandoWorkspace || configQuery.isLoading || routesQuery.isLoading,
    // Sem workspace as consultas nem começam: é "não sei", nunca "nada configurado".
    configError: configQuery.error ?? semWorkspace,
    routesError: routesQuery.error ?? semWorkspace,
    refetch: () => {
      void configQuery.refetch();
      void routesQuery.refetch();
    },
    upsertRoute,
    deleteRoute,
    testRoute,
    verifyConnection,
  };
}

// ============================================================
// Módulo 2 — Agent notifications
// ============================================================

export interface SlackAgentNotification {
  id: string;
  workspace_id: string;
  agent_id: string;
  channel_id: string;
  channel_name: string | null;
  notify_on: 'success' | 'failure' | 'both';
  template: string | null;
  enabled: boolean;
}

const AGENT_NOTIF_KEY = (ws: string | null) => ['slack', 'agent_notifications', ws] as const;

export function useSlackAgentNotifications() {
  const { workspaceId } = useCurrentWorkspace();
  const qc = useQueryClient();

  const list = useQuery({
    queryKey: AGENT_NOTIF_KEY(workspaceId),
    enabled: !!workspaceId,
    queryFn: async (): Promise<SlackAgentNotification[]> => {
      const { data, error } = await supabaseExternal
        .from('slack_agent_notifications')
        .select('*')
        .eq('workspace_id', workspaceId!)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data as SlackAgentNotification[]) ?? [];
    },
  });

  const upsert = useMutation({
    mutationFn: async (
      input: Partial<SlackAgentNotification> & {
        agent_id: string;
        channel_id: string;
        notify_on: 'success' | 'failure' | 'both';
      },
    ) => {
      if (!workspaceId) throw new Error('Workspace não identificado');
      const { id: idDoFormulario, ...camposDaNotificacao } = input;
      const payload = { ...camposDaNotificacao, workspace_id: workspaceId };
      // Mesma precedência da rota: trocar o agente ou o canal de uma
      // notificação existente não pode criar uma segunda linha.
      const existenteId =
        idDoFormulario ??
        (await acharIdPorChaveNatural('slack_agent_notifications', {
          workspace_id: workspaceId,
          agent_id: input.agent_id,
          channel_id: input.channel_id,
        }));
      const consulta = existenteId
        ? supabaseExternal.from('slack_agent_notifications').update(payload).eq('id', existenteId)
        : supabaseExternal
            .from('slack_agent_notifications')
            .insert({ ...payload, ...(await carimboDoInquilino(workspaceId)) });
      const { data, error } = await consulta.select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: AGENT_NOTIF_KEY(workspaceId) });
      toast.success('Notificação salva');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Falha ao salvar'),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabaseExternal
        .from('slack_agent_notifications')
        .delete()
        .eq('id', id)
        .select('id');
      if (error) throw error;
      // A RLS filtra a linha sem devolver erro: zero linhas = nada foi removido.
      if (!data?.length) throw new Error('Sem permissão para remover esta notificação');
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: AGENT_NOTIF_KEY(workspaceId) });
      toast.success('Notificação removida');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Falha ao remover'),
  });

  return {
    items: list.data ?? [],
    loading: list.isLoading,
    erro: list.error,
    recarregar: list.refetch,
    upsert,
    remove,
  };
}

// ============================================================
// Módulo 4 — RAG sources
// ============================================================

export interface SlackRagSource {
  id: string;
  workspace_id: string;
  channel_id: string;
  channel_name: string | null;
  oldest_ts: string | null;
  last_synced_at: string | null;
  last_sync_status: string | null;
  last_sync_error: string | null;
  message_count: number;
  enabled: boolean;
}

const RAG_KEY = (ws: string | null) => ['slack', 'rag_sources', ws] as const;

export function useSlackRagSources() {
  const { workspaceId } = useCurrentWorkspace();
  const qc = useQueryClient();

  const list = useQuery({
    queryKey: RAG_KEY(workspaceId),
    enabled: !!workspaceId,
    queryFn: async (): Promise<SlackRagSource[]> => {
      const { data, error } = await supabaseExternal
        .from('slack_rag_sources')
        .select('*')
        .eq('workspace_id', workspaceId!)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return (data as SlackRagSource[]) ?? [];
    },
  });

  const upsert = useMutation({
    mutationFn: async (input: {
      id?: string;
      channel_id: string;
      channel_name?: string;
      enabled: boolean;
    }) => {
      if (!workspaceId) throw new Error('Workspace não identificado');
      const { id: idDoFormulario, ...camposDaFonte } = input;
      const payload = { ...camposDaFonte, workspace_id: workspaceId };
      const existenteId =
        idDoFormulario ??
        (await acharIdPorChaveNatural('slack_rag_sources', {
          workspace_id: workspaceId,
          channel_id: input.channel_id,
        }));
      const consulta = existenteId
        ? supabaseExternal.from('slack_rag_sources').update(payload).eq('id', existenteId)
        : supabaseExternal
            .from('slack_rag_sources')
            .insert({ ...payload, ...(await carimboDoInquilino(workspaceId)) });
      const { data, error } = await consulta.select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: RAG_KEY(workspaceId) });
      toast.success('Fonte RAG salva');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Falha ao salvar'),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabaseExternal
        .from('slack_rag_sources')
        .delete()
        .eq('id', id)
        .select('id');
      if (error) throw error;
      // A RLS filtra a linha sem devolver erro: zero linhas = nada foi removido.
      if (!data?.length) throw new Error('Sem permissão para remover esta fonte');
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: RAG_KEY(workspaceId) });
      toast.success('Fonte removida');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Falha ao remover'),
  });

  const sync = useMutation({
    mutationFn: async (source_id?: string) => {
      if (!workspaceId) throw new Error('Workspace não identificado');
      const { data, error } = await supabaseExternal.functions.invoke('slack-rag-sync', {
        body: source_id ? { source_id } : { workspace_id: workspaceId },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: RAG_KEY(workspaceId) });
      toast.success('Sincronização iniciada');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Falha na sincronização'),
  });

  return { items: list.data ?? [], loading: list.isLoading, upsert, remove, sync };
}

// ============================================================
// Módulo 3 — Bot bindings
// ============================================================

export interface SlackBotBinding {
  id: string;
  workspace_id: string;
  default_agent_id: string | null;
  channel_overrides: Record<string, string>;
  enabled: boolean;
}

const BOT_KEY = (ws: string | null) => ['slack', 'bot_binding', ws] as const;

export function useSlackBotBinding() {
  const { workspaceId } = useCurrentWorkspace();
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: BOT_KEY(workspaceId),
    enabled: !!workspaceId,
    queryFn: async (): Promise<SlackBotBinding | null> => {
      const { data, error } = await supabaseExternal
        .from('slack_bot_bindings')
        .select('*')
        .eq('workspace_id', workspaceId!)
        .maybeSingle();
      if (error) throw error;
      return (data as SlackBotBinding) ?? null;
    },
  });

  const upsert = useMutation({
    mutationFn: async (input: {
      default_agent_id: string | null;
      channel_overrides?: Record<string, string>;
      enabled: boolean;
    }) => {
      if (!workspaceId) throw new Error('Workspace não identificado');
      // `onConflict: "workspace_id"` falhava com 42P10 neste banco: não existe
      // índice único em `workspace_id` (medido em `pg_indexes` em 02/12).
      const payload = { ...input, workspace_id: workspaceId };
      const existenteId = await acharIdPorChaveNatural('slack_bot_bindings', {
        workspace_id: workspaceId,
      });
      const consulta = existenteId
        ? supabaseExternal.from('slack_bot_bindings').update(payload).eq('id', existenteId)
        : supabaseExternal
            .from('slack_bot_bindings')
            .insert({ ...payload, ...(await carimboDoInquilino(workspaceId)) });
      const { data, error } = await consulta.select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: BOT_KEY(workspaceId) });
      toast.success('Bot configurado');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Falha ao salvar'),
  });

  return { binding: query.data ?? null, loading: query.isLoading, upsert };
}
