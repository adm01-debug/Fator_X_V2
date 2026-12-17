/**
 * Quatro capacidades de backend que o schema declarava sem nenhuma tela
 * (medidas em 17/12/2026 por alcance de import a partir de `src/App.tsx`).
 *
 * Ficam juntas porque são a mesma forma — ler tabela escopada por workspace e
 * distinguir ausente/sem permissão/vazio — e porque nenhuma delas tem domínio
 * grande o bastante para um service próprio:
 *
 * - `workflow_step_runs`   — passo a passo de uma execução de workflow;
 * - `knowledge_relations`  — arestas do grafo semântico (entidade → entidade);
 * - `agent_permissions`    — permissão concedida por agente, não por papel;
 * - `eval_runs`            — score por métrica de avaliação. **Não** é duplicata
 *   de `evaluation_runs`: aquela é execução de suíte (`name`, `pass_rate`,
 *   `test_cases`), esta é amostragem por métrica (`metric_type`, `scores`,
 *   `sample_count`).
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import {
  classificarErro,
  type DisponibilidadeObjeto,
} from '@/lib/postgrestAvailability';

export const PAGINA = 50;

export interface Leitura<T> {
  objeto: string;
  disponibilidade: DisponibilidadeObjeto;
  linhas: T[];
}

async function ler<T>(
  objeto: string,
  montar: () => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<Leitura<T>> {
  const { data, error } = await montar();
  const disponibilidade = classificarErro(error as { code?: string; message?: string } | null);
  if (disponibilidade === null) throw error;
  if (disponibilidade !== 'ok') return { objeto, disponibilidade, linhas: [] };
  return { objeto, disponibilidade: 'ok', linhas: (data ?? []) as T[] };
}

// ─── workflow_step_runs ───────────────────────────────────────

export interface PassoDeExecucao {
  id: string;
  workflow_run_id: string | null;
  workflow_step_id: string | null;
  step_order: number;
  status: string | null;
  latency_ms: number | null;
  tokens_used: number | null;
  cost_usd: number | null;
  error: string | null;
  started_at: string | null;
  completed_at: string | null;
}

/**
 * Passos de uma execução, em ordem.
 *
 * @param runId quando informado, restringe a uma execução; sem ele traz os
 *   passos mais recentes do workspace.
 */
export function listarPassosExecucao(
  workspaceId: string,
  runId?: string,
): Promise<Leitura<PassoDeExecucao>> {
  return ler<PassoDeExecucao>('workflow_step_runs', () => {
    if (runId) {
      return supabaseExternal
        .from('workflow_step_runs')
        .select(
          'id, workflow_run_id, workflow_step_id, step_order, status, latency_ms, tokens_used, cost_usd, error, started_at, completed_at',
        )
        .eq('workspace_id', workspaceId)
        .eq('workflow_run_id', runId)
        .order('step_order', { ascending: true })
        .limit(PAGINA);
    }
    return supabaseExternal
      .from('workflow_step_runs')
      .select(
        'id, workflow_run_id, workflow_step_id, step_order, status, latency_ms, tokens_used, cost_usd, error, started_at, completed_at',
      )
      .eq('workspace_id', workspaceId)
      .order('started_at', { ascending: false })
      .limit(PAGINA);
  });
}

/** `true` quando o passo terminou em erro — status varia por runner. */
export function passoFalhou(p: PassoDeExecucao): boolean {
  if (p.error) return true;
  const s = (p.status ?? '').toLowerCase();
  return s === 'failed' || s === 'error' || s === 'timeout';
}

// ─── knowledge_relations ──────────────────────────────────────

export interface RelacaoSemantica {
  id: string;
  relation_type: string | null;
  source_id: string | null;
  target_id: string | null;
  strength: number | null;
  created_at: string | null;
}

export interface EntidadeSemantica {
  id: string;
  name: string | null;
  entity_type: string | null;
  importance_score: number | null;
}

export function listarRelacoesSemanticas(
  workspaceId: string,
  tipo?: string,
): Promise<Leitura<RelacaoSemantica>> {
  return ler<RelacaoSemantica>('knowledge_relations', () => {
    let q = supabaseExternal
      .from('knowledge_relations')
      .select('id, relation_type, source_id, target_id, strength, created_at')
      .eq('workspace_id', workspaceId)
      .order('strength', { ascending: false, nullsFirst: false })
      .limit(PAGINA);
    if (tipo) q = q.eq('relation_type', tipo);
    return q;
  });
}

/**
 * Entidades pelos ids citados nas relações, para a tela mostrar nome em vez de
 * UUID. Lista vazia não vai ao banco.
 */
export function listarEntidadesPorId(
  workspaceId: string,
  ids: readonly string[],
): Promise<Leitura<EntidadeSemantica>> {
  const unicos = [...new Set(ids.filter(Boolean))];
  if (unicos.length === 0) {
    return Promise.resolve({
      objeto: 'knowledge_entities',
      disponibilidade: 'ok',
      linhas: [],
    });
  }
  return ler<EntidadeSemantica>('knowledge_entities', () =>
    supabaseExternal
      .from('knowledge_entities')
      .select('id, name, entity_type, importance_score')
      .eq('workspace_id', workspaceId)
      .in('id', unicos)
      .limit(PAGINA * 2),
  );
}

/** Nome da entidade, com o id encurtado como alternativa. */
export function rotuloEntidade(
  id: string | null,
  porId: ReadonlyMap<string, EntidadeSemantica>,
): string {
  if (!id) return 'sem origem';
  const e = porId.get(id);
  if (e?.name) return e.entity_type ? `${e.name} (${e.entity_type})` : e.name;
  return `${id.slice(0, 8)}…`;
}

// ─── agent_permissions ────────────────────────────────────────

export interface PermissaoDeAgente {
  id: string;
  agent_id: string | null;
  permission_level: string;
  granted_by: string | null;
  created_at: string | null;
}

export function listarPermissoesDeAgente(
  workspaceId: string,
): Promise<Leitura<PermissaoDeAgente>> {
  return ler<PermissaoDeAgente>('agent_permissions', () =>
    supabaseExternal
      .from('agent_permissions')
      .select('id, agent_id, permission_level, granted_by, created_at')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(PAGINA),
  );
}

// ─── eval_runs ────────────────────────────────────────────────

export interface AmostraDeMetrica {
  id: string;
  agent_id: string | null;
  metric_type: string | null;
  sample_count: number;
  scores: unknown;
  created_at: string | null;
}

export function listarAmostrasDeMetrica(
  workspaceId: string,
): Promise<Leitura<AmostraDeMetrica>> {
  return ler<AmostraDeMetrica>('eval_runs', () =>
    supabaseExternal
      .from('eval_runs')
      .select('id, agent_id, metric_type, sample_count, scores, created_at')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(PAGINA),
  );
}

/**
 * Média dos scores de uma amostra. `scores` é jsonb livre: aceita número,
 * lista de números ou objeto de números. Qualquer outra forma devolve `null`.
 */
export function mediaDosScores(scores: unknown): number | null {
  const numeros: number[] = [];
  const coletar = (v: unknown) => {
    if (typeof v === 'number' && Number.isFinite(v)) numeros.push(v);
  };
  if (typeof scores === 'number') coletar(scores);
  else if (Array.isArray(scores)) scores.forEach(coletar);
  else if (scores && typeof scores === 'object') {
    Object.values(scores as Record<string, unknown>).forEach(coletar);
  }
  if (numeros.length === 0) return null;
  return numeros.reduce((a, b) => a + b, 0) / numeros.length;
}
