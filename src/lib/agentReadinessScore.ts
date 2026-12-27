import type { ReadinessScore, ReadinessItem, AgentConfig } from '@/types/agentTypes';

/**
 * Score de prontidao do agente, usado pela aba Prontidao e pelo gate de
 * publicacao no Deploy. Mora aqui (e nao no componente) para que os dois
 * lados calculem exatamente o mesmo numero.
 */
export const PRODUCTION_READY_THRESHOLD = 80;

export interface DetailedReadinessScore extends Omit<ReadinessScore, 'recommendations'> {
  recommendations: { label: string; tabId: string }[];
}

export function computeReadiness(agent: AgentConfig): DetailedReadinessScore {
  const categories: ReadinessScore['categories'] = {};
  const blockers: string[] = [];
  const recommendations: { label: string; tabId: string }[] = [];

  // Identity (max 10)
  const identityItems: ReadinessItem[] = [
    { label: 'Nome definido', passed: !!agent.name, weight: 3, is_blocker: false },
    { label: 'Missão definida', passed: !!agent.mission, weight: 3, is_blocker: false },
    { label: 'Persona selecionada', passed: !!agent.persona, weight: 2, is_blocker: false },
    {
      label: 'Escopo definido (>50 chars)',
      passed: (agent.scope || '').length > 50,
      weight: 2,
      is_blocker: false,
    },
  ];
  categories.identity = {
    score: identityItems.filter((i) => i.passed).reduce((s, i) => s + i.weight, 0),
    max: 10,
    items: identityItems,
  };
  if (!agent.name)
    recommendations.push({ label: '💡 Defina um nome para o agente', tabId: 'identity' });
  if ((agent.scope || '').length <= 50)
    recommendations.push({
      label: '💡 Detalhe o escopo do agente (>50 chars) para +2 pontos',
      tabId: 'identity',
    });

  // Brain (max 12)
  const brainItems: ReadinessItem[] = [
    { label: 'Modelo selecionado', passed: !!agent.model, weight: 5, is_blocker: false },
    { label: 'Fallback configurado', passed: !!agent.model_fallback, weight: 3, is_blocker: false },
    { label: 'Raciocínio definido', passed: !!agent.reasoning, weight: 4, is_blocker: false },
  ];
  categories.brain = {
    score: brainItems.filter((i) => i.passed).reduce((s, i) => s + i.weight, 0),
    max: 12,
    items: brainItems,
  };
  if (!agent.model_fallback)
    recommendations.push({
      label: '💡 Configurar modelo fallback aumentaria +3 pontos',
      tabId: 'brain',
    });

  // Memory (max 12)
  const longTermCount = [
    agent.memory_episodic,
    agent.memory_semantic,
    agent.memory_procedural,
    agent.memory_profile,
    agent.memory_shared,
  ].filter(Boolean).length;
  const memoryItems: ReadinessItem[] = [
    { label: 'Short-term ativo', passed: agent.memory_short_term, weight: 3, is_blocker: false },
    {
      label: '≥2 memórias de longo prazo',
      passed: longTermCount >= 2,
      weight: 4,
      is_blocker: false,
    },
    { label: 'Governança configurada', passed: longTermCount > 0, weight: 3, is_blocker: false },
    {
      label: 'Consolidação definida',
      passed: !!agent.memory_consolidation,
      weight: 2,
      is_blocker: false,
    },
  ];
  categories.memory = {
    score: memoryItems.filter((i) => i.passed).reduce((s, i) => s + i.weight, 0),
    max: 12,
    items: memoryItems,
  };
  if (longTermCount < 2)
    recommendations.push({
      label: '💡 Ativar memória episódica ou semântica aumentaria o score em +4',
      tabId: 'memory',
    });

  // RAG (max 12)
  const ragItems: ReadinessItem[] = [
    {
      label: 'Arquitetura selecionada',
      passed: !!agent.rag_architecture,
      weight: 3,
      is_blocker: false,
    },
    { label: 'Vector DB selecionado', passed: !!agent.rag_vector_db, weight: 3, is_blocker: false },
    {
      label: '≥1 fonte de conhecimento',
      passed: (agent.rag_sources || []).length > 0,
      weight: 3,
      is_blocker: false,
    },
    { label: 'Reranker ativo', passed: agent.rag_reranker, weight: 1, is_blocker: false },
    { label: 'Hybrid search ativo', passed: agent.rag_hybrid_search, weight: 2, is_blocker: false },
  ];
  categories.rag = {
    score: ragItems.filter((i) => i.passed).reduce((s, i) => s + i.weight, 0),
    max: 12,
    items: ragItems,
  };

  // Tools (max 8)
  const activeTools = (agent.tools || []).filter((t) => t.enabled);
  const toolsItems: ReadinessItem[] = [
    {
      label: '≥3 ferramentas ativas',
      passed: activeTools.length >= 3,
      weight: 3,
      is_blocker: false,
    },
    {
      label: 'Governança configurada',
      passed: activeTools.length > 0,
      weight: 3,
      is_blocker: false,
    },
    {
      label: 'MCP server configurado',
      passed: (agent.mcp_servers || []).length > 0,
      weight: 2,
      is_blocker: false,
    },
  ];
  categories.tools = {
    score: toolsItems.filter((i) => i.passed).reduce((s, i) => s + i.weight, 0),
    max: 8,
    items: toolsItems,
  };

  // Prompt (max 15)
  const promptItems: ReadinessItem[] = [
    {
      label: 'System prompt >200 chars',
      passed: (agent.system_prompt || '').length > 200,
      weight: 5,
      is_blocker: false,
    },
    {
      label: '≥2 técnicas de prompt',
      passed: (agent.prompt_techniques || []).filter((t) => t.enabled).length >= 2,
      weight: 3,
      is_blocker: false,
    },
    {
      label: '≥2 few-shot examples',
      passed: (agent.few_shot_examples || []).length >= 2,
      weight: 4,
      is_blocker: false,
    },
    {
      label: 'Output format definido',
      passed: !!agent.output_format,
      weight: 3,
      is_blocker: false,
    },
  ];
  categories.prompt = {
    score: promptItems.filter((i) => i.passed).reduce((s, i) => s + i.weight, 0),
    max: 15,
    items: promptItems,
  };
  if ((agent.system_prompt || '').length <= 200)
    recommendations.push({
      label: '💡 Expandir o system prompt (>200 chars) para +5 pontos',
      tabId: 'prompt',
    });

  // Guardrails (max 15)
  const hasPI = (agent.guardrails || []).some(
    (g) => g.name.toLowerCase().includes('injection') && g.enabled,
  );
  const hasPII = (agent.guardrails || []).some(
    (g) => g.name.toLowerCase().includes('pii') && g.enabled,
  );
  // Trilha de auditoria: o log do agente ligado e nenhuma memória ativa sem `audit_trail`.
  const memorias: Array<[boolean, { audit_trail: boolean } | undefined]> = [
    [agent.memory_episodic, agent.memory_episodic_config],
    [agent.memory_semantic, agent.memory_semantic_config],
    [agent.memory_procedural, agent.memory_procedural_config],
    [agent.memory_profile, agent.memory_profile_config],
    [agent.memory_shared, agent.memory_shared_config],
  ];
  const hasAuditTrail =
    !!agent.logging_enabled && memorias.every(([ativa, cfg]) => !ativa || !!cfg?.audit_trail);
  const activeGuardrailsCount = (agent.guardrails || []).filter((g) => g.enabled).length;
  const guardrailItems: ReadinessItem[] = [
    {
      label: 'Prompt injection ativo',
      passed: hasPI,
      weight: 5,
      is_blocker: true,
      fix_hint: 'Ative o guardrail Prompt Injection Detection na aba Guardrails',
    },
    {
      label: '≥5 guardrails ativos',
      passed: activeGuardrailsCount >= 5,
      weight: 4,
      is_blocker: false,
    },
    { label: 'PII redaction ativo', passed: hasPII, weight: 3, is_blocker: false },
    {
      label: 'Audit trail ativo',
      passed: hasAuditTrail,
      weight: 3,
      is_blocker: false,
      fix_hint: 'Ative o logging e o audit trail das memórias ligadas',
    },
  ];
  categories.guardrails = {
    score: guardrailItems.filter((i) => i.passed).reduce((s, i) => s + i.weight, 0),
    max: 15,
    items: guardrailItems,
  };
  if (!hasPI) blockers.push('⛔ Prompt Injection Detection não está ativo');

  // Testing (max 10)
  const testItems: ReadinessItem[] = [
    {
      label: '≥3 cenários de teste',
      passed: (agent.test_cases || []).length >= 3,
      weight: 4,
      is_blocker: true,
      fix_hint: 'Crie cenários de teste na aba Avaliação & Testes',
    },
    {
      label: '≥1 bateria executada',
      passed: !!agent.last_test_results,
      weight: 3,
      is_blocker: false,
    },
    {
      label: 'Accuracy >80%',
      passed: (agent.last_test_results?.accuracy ?? 0) > 80,
      weight: 3,
      is_blocker: false,
    },
  ];
  categories.testing = {
    score: testItems.filter((i) => i.passed).reduce((s, i) => s + i.weight, 0),
    max: 10,
    items: testItems,
  };
  if ((agent.test_cases || []).length < 3)
    blockers.push('⛔ Nenhum cenário de teste criado (mínimo 3)');

  // Observability (max 6)
  const obsItems: ReadinessItem[] = [
    {
      label: 'Logging ativo',
      passed: agent.logging_enabled,
      weight: 3,
      is_blocker: true,
      fix_hint: 'Ative logging na aba Traces & Observabilidade',
    },
    { label: 'Alerting ativo', passed: agent.alerting_enabled, weight: 3, is_blocker: false },
  ];
  categories.observability = {
    score: obsItems.filter((i) => i.passed).reduce((s, i) => s + i.weight, 0),
    max: 6,
    items: obsItems,
  };
  if (!agent.logging_enabled) blockers.push('⛔ Logging não está habilitado');

  const total = Object.values(categories).reduce((s, c) => s + c.score, 0);
  const maxTotal = Object.values(categories).reduce((s, c) => s + c.max, 0);
  const totalNum = Number(total);
  const maxTotalNum = Number(maxTotal);
  const pct = Math.round((totalNum / maxTotalNum) * 100);

  let maturity_level: DetailedReadinessScore['maturity_level'] = 'prototype';
  if (pct >= 80) maturity_level = 'production_ready';
  else if (pct >= 60) maturity_level = 'staging';
  else if (pct >= 40) maturity_level = 'tested';

  return { total: pct, categories, blockers, recommendations, maturity_level };
}

