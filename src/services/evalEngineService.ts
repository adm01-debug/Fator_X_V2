/**
 * Nexus — Eval Engine Service (RAGAS metrics)
 * Connects to eval-engine-v2 for RAG quality evaluation.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { logger } from '@/lib/logger';

export interface RAGASResult {
  /** `null` = a métrica não pôde ser medida com os dados do caso. */
  faithfulness: number | null;
  answer_relevancy: number | null;
  context_precision: number | null;
  context_recall: number | null;
  answer_correctness: number | null;
  overall_score: number;
  sample_count: number;
}

/** Quem pontuou: o juiz LLM, a heurística lexical (Jaccard) ou os dois. */
export interface EvalJudge {
  method: 'llm_judge' | 'lexical' | 'mixed';
  llm_cases: number;
  lexical_cases: number;
}

export interface EvalTestCase {
  query: string;
  answer: string;
  contexts: string[];
  expected_answer?: string;
}

export async function runRAGASEvaluation(
  workspaceId: string,
  agentId: string,
  testCases: EvalTestCase[]
): Promise<{ ragas: RAGASResult; judge?: EvalJudge }> {
  const { data, error } = await supabaseExternal.functions.invoke('eval-engine-v2', {
    body: { workspace_id: workspaceId, agent_id: agentId, test_cases: testCases, run_ragas: true },
  });
  if (error) {
    logger.error('RAGAS evaluation failed', { error: error.message, agentId });
    throw new Error(`Eval error: ${error.message}`);
  }
  return data as { ragas: RAGASResult; judge?: EvalJudge };
}

export async function getAgentRAGASAverage(agentId: string) {
  const { data, error } = await (supabaseExternal.rpc as (fn: string, params: Record<string, unknown>) => ReturnType<typeof supabaseExternal.rpc>)('get_ragas_avg', { p_agent_id: agentId });
  if (error) {
    logger.error('RAGAS avg query failed', { error: error.message, agentId });
    throw new Error(`RAGAS avg error: ${error.message}`);
  }
  return (data as Record<string, unknown>[])?.[0] ?? null;
}
