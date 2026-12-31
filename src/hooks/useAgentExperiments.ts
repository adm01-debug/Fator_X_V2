import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import type { DbRow } from '@/types/dbRow';
import { asJson } from '@/lib/supabaseExtended';

export type ExperimentStatus = 'draft' | 'running' | 'paused' | 'completed';
export type ExperimentVariant = 'a' | 'b';

export interface AgentExperiment {
  id: string;
  agent_id: string;
  workspace_id: string;
  created_by: string;
  name: string;
  description: string;
  status: ExperimentStatus;
  variant_a_config: Record<string, unknown>;
  variant_b_config: Record<string, unknown>;
  traffic_split: number;
  winner: ExperimentVariant | null;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExperimentRun {
  id: string;
  experiment_id: string;
  variant: ExperimentVariant;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  latency_ms: number | null;
  tokens_input: number;
  tokens_output: number;
  cost_usd: number;
  score: number | null;
  feedback: string | null;
  created_at: string;
}

export interface VariantStats {
  runs: number;
  avgLatency: number;
  avgCost: number;
  avgScore: number;
  totalTokens: number;
}

export function useExperiments(agentId: string | undefined) {
  return useQuery({
    queryKey: ['agent_experiments', agentId],
    queryFn: async (): Promise<AgentExperiment[]> => {
      if (!agentId) return [];
      const { data, error } = await supabaseExternal
        .from('agent_experiments')
        .select('*')
        .eq('agent_id', agentId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as AgentExperiment[];
    },
    enabled: !!agentId,
  });
}

export function useExperimentRuns(experimentId: string | undefined) {
  return useQuery({
    queryKey: ['agent_experiment_runs', experimentId],
    queryFn: async (): Promise<ExperimentRun[]> => {
      if (!experimentId) return [];
      const { data, error } = await supabaseExternal
        .from('agent_experiment_runs')
        .select('*')
        .eq('experiment_id', experimentId)
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as ExperimentRun[];
    },
    enabled: !!experimentId,
    refetchInterval: 10000,
  });
}

export function computeVariantStats(
  runs: ExperimentRun[],
  variant: ExperimentVariant,
): VariantStats {
  const filtered = runs.filter((r) => r.variant === variant);
  if (filtered.length === 0) {
    return { runs: 0, avgLatency: 0, avgCost: 0, avgScore: 0, totalTokens: 0 };
  }
  const latencies = filtered.filter((r) => r.latency_ms != null).map((r) => r.latency_ms ?? 0);
  const costs = filtered.map((r) => Number(r.cost_usd) || 0);
  const scores = filtered.filter((r) => r.score != null).map((r) => Number(r.score));
  const tokens = filtered.reduce((s, r) => s + (r.tokens_input || 0) + (r.tokens_output || 0), 0);
  return {
    runs: filtered.length,
    avgLatency: latencies.length
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : 0,
    avgCost: costs.length ? costs.reduce((a, b) => a + b, 0) / costs.length : 0,
    avgScore: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0,
    totalTokens: tokens,
  };
}

export function useCreateExperiment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: DbRow) => {
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData.user?.id;
      if (!userId) throw new Error('Não autenticado');
      const { data, error } = await supabaseExternal
        .from('agent_experiments')
        .insert({ ...input, user_id: userId, created_by: userId, status: 'draft' })
        .select()
        .single();
      if (error) throw error;
      return data as AgentExperiment;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['agent_experiments', vars.agent_id] });
      toast.success('Experimento criado');
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useUpdateExperimentStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      status,
      agent_id,
    }: {
      id: string;
      status: ExperimentStatus;
      agent_id: string;
    }) => {
      const patch: Record<string, unknown> = { status };
      if (status === 'running') patch.started_at = new Date().toISOString();
      if (status === 'completed') patch.ended_at = new Date().toISOString();
      const { error } = await supabaseExternal
        .from('agent_experiments')
        .update(asJson(patch))
        .eq('id', id);
      if (error) throw error;
      return { id, agent_id };
    },
    onSuccess: ({ agent_id }) => {
      qc.invalidateQueries({ queryKey: ['agent_experiments', agent_id] });
      toast.success('Status atualizado');
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDeclareWinner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      winner,
      agent_id,
    }: {
      id: string;
      winner: ExperimentVariant;
      agent_id: string;
    }) => {
      const { error } = await supabaseExternal
        .from('agent_experiments')
        .update({ winner, status: 'completed', ended_at: new Date().toISOString() })
        .eq('id', id);
      if (error) throw error;
      return { id, agent_id };
    },
    onSuccess: ({ agent_id }) => {
      qc.invalidateQueries({ queryKey: ['agent_experiments', agent_id] });
      toast.success('Vencedor declarado!');
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDeleteExperiment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, agent_id }: { id: string; agent_id: string }) => {
      const { error } = await supabaseExternal.from('agent_experiments').delete().eq('id', id);
      if (error) throw error;
      return { agent_id };
    },
    onSuccess: ({ agent_id }) => {
      qc.invalidateQueries({ queryKey: ['agent_experiments', agent_id] });
      toast.success('Experimento removido');
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useLogRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: DbRow) => {
      const { data: userData } = await supabase.auth.getUser();
      // A RLS de INSERT exige `user_id` do próprio usuário (ou admin do workspace).
      const { error } = await supabaseExternal.from('agent_experiment_runs').insert({
        ...input,
        user_id: userData.user?.id ?? null,
        created_by: userData.user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['agent_experiment_runs', vars.experiment_id] });
    },
  });
}

/** O que uma variante pode mudar em relação ao agente. */
export const VARIANT_KEYS = ['model', 'system_prompt', 'temperature', 'max_tokens'] as const;

/**
 * Executa uma entrada real no agente: sorteia a variante pela divisão de tráfego,
 * chama o gateway (sem fallback de modelo, que contaminaria a comparação) e grava o run.
 */
export function useRunExperiment() {
  const logRun = useLogRun();
  return useMutation({
    mutationFn: async ({ experiment, input }: { experiment: AgentExperiment; input: string }) => {
      // 32 bits / 100: o resto do modulo tem vies desprezivel para divisao de
      // trafego, mas o CodeQL barra a forma; rejeitar a faixa sobra mantem o
      // sorteio uniforme e o alerta some.
      const LIMITE = Math.floor(0xffffffff / 100) * 100;
      let bruto: number;
      do {
        bruto = crypto.getRandomValues(new Uint32Array(1))[0];
      } while (bruto >= LIMITE);
      const sorteio = bruto % 100;
      const variant: ExperimentVariant = sorteio < experiment.traffic_split ? 'a' : 'b';
      const overrides = variant === 'a' ? experiment.variant_a_config : experiment.variant_b_config;

      const { data: agent, error: agentError } = await supabaseExternal
        .from('agents')
        .select('model, config, workspace_id, name, mission, persona, reasoning')
        .eq('id', experiment.agent_id)
        .single();
      if (agentError) throw agentError;

      const config: Record<string, unknown> = {
        ...((agent.config ?? {}) as Record<string, unknown>),
        model: agent.model,
        ...overrides,
      };
      if (typeof config.model !== 'string' || !config.model) {
        throw new Error('Agente sem modelo configurado');
      }
      // Mesma base do chat: sem isto, agente sem `system_prompt` seria testado sem identidade.
      const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
      const guidelines = Array.isArray(config.guidelines)
        ? config.guidelines.map(text).filter(Boolean)
        : [];
      const system = [
        text(config.system_prompt) || `Voce e ${agent.name}. ${agent.mission ?? ''}`.trim(),
        text(agent.persona) && `Persona: ${text(agent.persona)}`,
        text(agent.reasoning) && `Diretrizes de raciocinio: ${text(agent.reasoning)}`,
        guidelines.length > 0 && `Diretrizes:\n- ${guidelines.join('\n- ')}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const { data, error } = await supabaseExternal.functions.invoke('llm-gateway', {
        body: {
          model: config.model,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: input },
          ],
          temperature: typeof config.temperature === 'number' ? config.temperature : undefined,
          max_tokens: typeof config.max_tokens === 'number' ? config.max_tokens : undefined,
          agent_id: experiment.agent_id,
          workspace_id: agent.workspace_id,
        },
      });
      if (error) throw error;
      const reply = data as {
        content?: string;
        model?: string;
        tokens?: { prompt?: number; completion?: number };
        cost_usd?: number | null;
        latency_ms?: number;
      } | null;
      if (typeof reply?.content !== 'string') throw new Error('O gateway não devolveu resposta');

      await logRun.mutateAsync({
        experiment_id: experiment.id,
        agent_id: experiment.agent_id,
        workspace_id: experiment.workspace_id,
        variant,
        input: { message: input },
        output: { content: reply.content, model: reply.model ?? null },
        latency_ms: reply.latency_ms ?? null,
        tokens_input: reply.tokens?.prompt ?? 0,
        tokens_output: reply.tokens?.completion ?? 0,
        cost_usd: reply.cost_usd ?? null,
      });
      return { variant, content: reply.content };
    },
    onSuccess: ({ variant }) =>
      toast.success(`Execução registrada na variante ${variant.toUpperCase()}`),
    onError: (e: Error) => toast.error(e.message),
  });
}
