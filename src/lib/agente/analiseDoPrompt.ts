export interface AnaliseDoPrompt {
  problemas: string[];
  prompt: string;
}

/** Lê a análise do modelo. Sem a versão reescrita não há o que oferecer: é erro, não resultado vazio. */
export function lerAnalise(texto: string): AnaliseDoPrompt {
  let bruto: Record<string, unknown> = {};
  try {
    bruto = JSON.parse(/\{[\s\S]*\}/.exec(texto)?.[0] ?? '');
  } catch {
    // cai na conferência abaixo
  }
  const prompt = typeof bruto.prompt === 'string' ? bruto.prompt.trim() : '';
  if (!prompt) throw new Error('O modelo não devolveu uma versão melhorada. Tente de novo.');
  const problemas = Array.isArray(bruto.problemas) ? bruto.problemas.map(String) : [];
  return { problemas, prompt };
}
