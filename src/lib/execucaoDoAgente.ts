/**
 * O que o Builder grava no agente, na forma que o `llm-gateway` recebe. Fonte única das telas que
 * conversam com um agente: cada uma montando o seu, a pessoa configurava um agente e falava com outro.
 * Skills, skillbook e memória não entram aqui: o gateway anexa a partir do `agent_id`.
 */
export interface AgenteExecutavel {
  name: string;
  mission?: string | null;
  persona?: string | null;
  reasoning?: string | null;
  config?: Record<string, unknown> | null;
}

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** System prompt: o texto salvo no Builder ou, sem ele, nome e missão; mais persona e diretrizes. */
export function promptDeSistema(agent: AgenteExecutavel): string {
  const cfg = agent.config ?? {};
  const parts: string[] = [
    texto(cfg.system_prompt) || `Voce e ${agent.name}. ${agent.mission ?? ''}`.trim(),
  ];
  const persona = texto(agent.persona);
  if (persona) parts.push(`Persona: ${persona}`);
  const reasoning = texto(agent.reasoning);
  if (reasoning) parts.push(`Diretrizes de raciocinio: ${reasoning}`);
  const guidelines = Array.isArray(cfg.guidelines)
    ? cfg.guidelines.map(texto).filter(Boolean)
    : [];
  if (guidelines.length) parts.push(`Diretrizes:\n- ${guidelines.join('\n- ')}`);
  return parts.filter(Boolean).join('\n\n');
}

/** Temperatura e teto de resposta do Builder; fora da faixa do gateway vale o padrão da tela. */
export function parametrosDoModelo(
  config: Record<string, unknown> | null | undefined,
  padrao: { temperature: number; max_tokens: number } = { temperature: 0.7, max_tokens: 1024 },
): { temperature: number; max_tokens: number } {
  const temperature = config?.temperature;
  const maxTokens = config?.max_tokens;
  return {
    temperature:
      typeof temperature === 'number' && temperature >= 0 && temperature <= 2
        ? temperature
        : padrao.temperature,
    max_tokens:
      typeof maxTokens === 'number' && Number.isInteger(maxTokens) && maxTokens >= 1
        ? Math.min(maxTokens, 128_000)
        : padrao.max_tokens,
  };
}
