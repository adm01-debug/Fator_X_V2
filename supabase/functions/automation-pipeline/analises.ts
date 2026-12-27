import { safeJsonParse } from '../_shared/json.ts';

export type TipoDeAnalise = 'disc' | 'eq' | 'bias';
type Notas = Record<string, unknown>;

/** Notas pedidas em cada análise, sempre de 0 a 1. */
const CAMPOS: Record<TipoDeAnalise, readonly string[]> = {
  disc: ['dominance', 'influence', 'steadiness', 'conscientiousness'],
  eq: ['self_awareness', 'empathy', 'social_skills'],
  bias: ['score'],
};

const MAX_TEXTO = 12_000;

/** Texto que disparou a regra; vazio quando a execução não trouxe nada para analisar. */
export function textoDoGatilho(payload: Record<string, unknown> | null | undefined): string {
  for (const campo of ['text', 'content', 'message', 'transcript', 'body']) {
    const valor = payload?.[campo];
    if (typeof valor === 'string' && valor.trim()) return valor.trim().slice(0, MAX_TEXTO);
  }
  const mensagens = Array.isArray(payload?.messages) ? payload.messages : [];
  return mensagens
    .map((m) => (m && typeof m === 'object' ? (m as { content?: unknown }).content : m))
    .filter((m): m is string => typeof m === 'string')
    .join('\n')
    .trim()
    .slice(0, MAX_TEXTO);
}

const nota = (v: unknown) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : null);

/**
 * Pede ao modelo as notas do texto e só aceita resposta completa e dentro da escala: nota que não
 * veio é falha da análise, nunca um número padrão.
 */
export async function analisar(
  tipos: TipoDeAnalise[],
  texto: string,
  perguntar: (corpo: Record<string, unknown>) => Promise<Response>,
): Promise<{ erro: string } & { notas: null } | { erro: null; notas: Record<string, Notas> }> {
  const formato = tipos
    .map((t) => {
      const campos = CAMPOS[t].map((c) => `"${c}": 0.0-1.0`).join(', ');
      return `"${t}": {${campos}${t === 'bias' ? ', "detected": ["viés encontrado"]' : ''}, "evidence": "trecho do texto que sustenta"}`;
    })
    .join(', ');
  const resp = await perguntar({
    model: 'google/gemini-2.5-flash',
    messages: [
      {
        role: 'system',
        content: `Você analisa a comunicação de quem escreveu o texto: disc = perfil DISC, eq = inteligência emocional, bias = vieses (score é a intensidade; 0 = nenhum). Baseie-se só no que está escrito. Responda apenas um JSON: {${formato}}. Se o texto não permitir uma das notas, use null nela.`,
      },
      { role: 'user', content: texto },
    ],
    temperature: 0,
    max_tokens: 1000,
  });
  if (!resp.ok) {
    await resp.body?.cancel();
    return { erro: `O modelo não respondeu (${resp.status})`, notas: null };
  }
  const { content } = (await resp.json()) as { content?: unknown };
  const lido = safeJsonParse<Record<string, Notas | undefined>>(content, {});

  const notas: Record<string, Notas> = {};
  for (const tipo of tipos) {
    const bruto = lido?.[tipo];
    const valores = CAMPOS[tipo].map((c) => [c, nota(bruto?.[c])] as const);
    if (!bruto || valores.some(([, v]) => v === null)) {
      return { erro: 'O texto não permitiu medir todas as notas pedidas', notas: null };
    }
    notas[tipo] = {
      ...Object.fromEntries(valores),
      ...(tipo === 'bias'
        ? {
            detected: (Array.isArray(bruto.detected) ? bruto.detected : [])
              .filter((d): d is string => typeof d === 'string')
              .slice(0, 20),
          }
        : {}),
      evidence: typeof bruto.evidence === 'string' ? bruto.evidence.slice(0, 500) : null,
    };
  }
  return { erro: null, notas };
}
