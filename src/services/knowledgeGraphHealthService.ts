/**
 * Saúde do grafo de conhecimento (`knowledge_graph_health_v`).
 *
 * A view é recalculada por `refresh_knowledge_graph_health`, que esta sessão
 * expôs na aba Rotinas de `/system-jobs`. Sem esta leitura, o recálculo
 * atualizaria um número que ninguém consegue ver — meia ligação, que é
 * justamente o que o AGENTS.md proíbe.
 *
 * As cinco dimensões (cobertura, frescor, deduplicação, órfãos, links quebrados)
 * e o total vêm prontas do banco; a tela não recalcula nada.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import {
  classificarErro,
  type DisponibilidadeObjeto,
} from '@/lib/postgrestAvailability';

export interface SaudeGrafo {
  total_score: number | null;
  coverage_score: number | null;
  freshness_score: number | null;
  dedup_score: number | null;
  orphans_score: number | null;
  broken_links_score: number | null;
  computed_at: string | null;
}

export interface LeituraSaudeGrafo {
  objeto: string;
  disponibilidade: DisponibilidadeObjeto;
  /** `null` quando a view existe e ainda não há cálculo para o workspace. */
  saude: SaudeGrafo | null;
}

export async function lerSaudeGrafo(workspaceId: string): Promise<LeituraSaudeGrafo> {
  const objeto = 'knowledge_graph_health_v';
  const { data, error } = await supabaseExternal
    .from(objeto)
    .select(
      'total_score, coverage_score, freshness_score, dedup_score, orphans_score, broken_links_score, computed_at',
    )
    .eq('workspace_id', workspaceId)
    .maybeSingle();

  const disponibilidade = classificarErro(error);
  if (disponibilidade === null) throw error;
  if (disponibilidade !== 'ok') return { objeto, disponibilidade, saude: null };
  return { objeto, disponibilidade: 'ok', saude: (data as SaudeGrafo | null) ?? null };
}

/** Dimensões na ordem em que a tela as apresenta. */
export const DIMENSOES_SAUDE = [
  { chave: 'coverage_score', rotulo: 'Cobertura', explica: 'quanto do conteúdo está no grafo' },
  { chave: 'freshness_score', rotulo: 'Frescor', explica: 'há quanto tempo foi atualizado' },
  { chave: 'dedup_score', rotulo: 'Deduplicação', explica: 'quanto há de nó repetido' },
  { chave: 'orphans_score', rotulo: 'Órfãos', explica: 'nós sem nenhuma ligação' },
  { chave: 'broken_links_score', rotulo: 'Links quebrados', explica: 'arestas apontando para nada' },
] as const satisfies readonly { chave: keyof SaudeGrafo; rotulo: string; explica: string }[];

/** Faixa de leitura de um score 0–100. `null` quando não há número. */
export type FaixaSaude = 'boa' | 'atencao' | 'ruim' | 'sem_dado';

export function faixaSaude(score: number | null | undefined): FaixaSaude {
  if (score === null || score === undefined || Number.isNaN(score)) return 'sem_dado';
  if (score >= 80) return 'boa';
  if (score >= 50) return 'atencao';
  return 'ruim';
}
