import { DEFAULT_AGENT } from '@/data/agentBuilderData';
import type { AgentTemplate } from '@/data/agentTemplates';
import { ferramentasDoAgente } from '@/data/ferramentasDoMotor';
import type { AgentConfig, AgentPersona, GuardrailConfig, LLMModel } from '@/types/agentTypes';

const PERSONAS: Record<string, AgentPersona> = {
  assistant: 'assistant',
  specialist: 'specialist',
  coordinator: 'coordinator',
  analyst: 'analyst',
  creative: 'creative',
  autonomous: 'autonomous',
  auditor: 'analyst',
  researcher: 'analyst',
  mentor: 'assistant',
  salesperson: 'specialist',
  orchestrator: 'coordinator',
};

type Trava = Omit<GuardrailConfig, 'enabled'>;

const INJECAO: Trava = {
  id: 'input_injection',
  category: 'input_validation',
  name: 'Detecção de Injection',
  description: 'Detecta tentativas de prompt injection.',
  severity: 'block',
};
const DADO_PESSOAL: Trava = {
  id: 'input_pii',
  category: 'input_validation',
  name: 'Detecção de PII',
  description: 'Detecta dados pessoais sensíveis no input.',
  severity: 'warn',
};
const TOXICIDADE: Trava = {
  id: 'output_toxicity',
  category: 'output_safety',
  name: 'Filtro de Toxicidade',
  description: 'Bloqueia respostas com conteúdo tóxico ou ofensivo.',
  severity: 'block',
};
const SEGREDO: Trava = {
  id: 'output_secrets',
  category: 'output_safety',
  name: 'Vazamento de Secrets',
  description: 'Bloqueia chave de API, token e senha na saída.',
  severity: 'block',
};
const CUSTO: Trava = {
  id: 'op_budget',
  category: 'operational',
  name: 'Budget por Sessão',
  description: 'Limita tokens/custo por sessão.',
  severity: 'block',
};

/** Rótulos curtos dos modelos (código e banco) → trava com o mesmo id que o construtor usa. */
const TRAVAS: Record<string, Trava> = {
  prompt_injection: INJECAO,
  input_validation: INJECAO,
  pii_detection: DADO_PESSOAL,
  pii_redaction: DADO_PESSOAL,
  toxicity: TOXICIDADE,
  output_review: TOXICIDADE,
  secret_leakage: SEGREDO,
  cost_limit_per_session: CUSTO,
};

/** `claude-sonnet-4-6` e `claude-haiku-4-5-20251001` são o mesmo modelo que o construtor lista com ponto. */
function modeloDoConstrutor(modelo: string): LLMModel {
  return modelo.replace(/^(claude-(?:opus|sonnet|haiku)-\d)-(\d)(?:-\d{8})?$/, '$1.$2') as LLMModel;
}

function travas(t: AgentTemplate): GuardrailConfig[] {
  const curtas = (t.config.guardrails ?? []).flatMap((nome) => TRAVAS[nome] ?? []);
  const unicas = new Map([INJECAO, ...curtas].map((g) => [g.id, g]));
  const detalhadas = (t.config.detailed_guardrails ?? []).map((g) => ({
    ...g,
    id: crypto.randomUUID(),
  }));
  return [...unicas.values(), ...detalhadas].map((g) => ({ ...g, enabled: true }));
}

/**
 * Agente pronto para gravar a partir de um modelo da galeria.
 *
 * O resultado é plano, como o construtor e as edges leem (`agents.config.system_prompt`). A versão
 * anterior punha tudo em um `config` dentro do `config`, e o agente respondia com o prompt genérico.
 */
export function agenteDoModelo(t: AgentTemplate): AgentConfig {
  const cfg = t.config;
  const memoria = new Set(cfg.memory_types ?? []);
  const gatilhos = cfg.human_in_loop_triggers ?? [];

  return {
    ...DEFAULT_AGENT,
    name: t.name,
    mission: t.description,
    persona: PERSONAS[cfg.persona] ?? 'specialist',
    model: modeloDoConstrutor(cfg.model),
    avatar_emoji: t.emoji,
    reasoning: cfg.reasoning ?? DEFAULT_AGENT.reasoning,
    // O modelo usa 0–1; o construtor, 0–100.
    temperature: Math.round((cfg.temperature ?? 0.3) * 100),
    tags: [...(t.tags ?? [])],
    status: 'draft',
    version: 1,
    template_id: t.id,

    system_prompt: cfg.system_prompt,
    output_format: cfg.output_format ?? DEFAULT_AGENT.output_format,
    few_shot_examples: (cfg.few_shot_examples ?? []).map((e) => ({
      ...e,
      id: crypto.randomUUID(),
    })),
    test_cases: (cfg.test_cases ?? []).map((c) => ({
      ...c,
      id: crypto.randomUUID(),
      status: 'pending',
    })),

    tools: ferramentasDoAgente(cfg.tools ?? []),
    guardrails: travas(t),
    human_in_loop: gatilhos.length > 0,
    human_in_loop_triggers: [...gatilhos],

    memory_short_term: true,
    memory_episodic: memoria.has('episodic'),
    memory_semantic: memoria.has('semantic'),
    memory_procedural: memoria.has('procedural'),
    memory_profile: memoria.has('user_profile') || memoria.has('profile'),
    memory_shared: memoria.has('shared') || memoria.has('organizational'),
  };
}
