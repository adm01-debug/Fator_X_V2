/**
 * Types for Evaluations Service (CLEAR Framework)
 */

export interface TestCase {
  id: string;
  input: string;
  expected_output: string;
  rubric?: string;
  tags: string[];
  weight: number;
}

/** Linha de `test_cases` como vem do banco (peso e dataset podem estar nulos). */
export interface TestCaseRow extends Partial<Pick<TestCase, 'weight'>> {
  id: string;
  dataset_id: string | null;
  input: string;
  expected_output: string | null;
  tags: string[] | null;
  created_at: string;
}

export interface EvaluationDataset {
  id: string;
  name: string;
  description: string | null;
  case_count: number | null;
  created_at: string;
}

export interface EvaluationRun {
  id: string;
  name: string;
  agent_id: string | null;
  status: string | null;
  test_cases: number | null;
  pass_rate: number | null;
  results: unknown;
  created_at: string | null;
  [key: string]: unknown;
}

export interface EvalResult {
  test_case_id: string;
  input: string;
  expected: string;
  actual: string;
  scores: {
    deterministic: number;
    statistical: number;
    /** `null` quando o juiz não deu nota (falha ou caso sem resposta esperada). */
    llm_judge: number | null;
    combined: number;
  };
  latency_ms: number;
  tokens_used: number;
  cost_usd: number;
  status: 'pass' | 'fail' | 'partial';
}

export interface CLEARScore {
  cost: number;
  latency: number;
  efficiency: number;
  /** `null` quando nenhum caso foi julgado. */
  assurance: number | null;
  reliability: number;
  overall: number;
}
