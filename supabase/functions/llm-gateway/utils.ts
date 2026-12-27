// Shared utilities for the LLM Gateway

import type { ChamadaDeFerramenta, LLMResult } from './types.ts';

/** Erro HTTP do provedor vira exceção: o gateway passa para o próximo da cadeia. */
export async function assertProviderOk(response: Response, provider: string): Promise<void> {
  if (response.ok) return;
  const body = await response.text().catch(() => '');
  const { status } = response;
  // 4xx (fora 408/429) é o pedido ou a chave, não o provedor fora do ar: não conta no circuit breaker.
  const countsForBreaker = status < 400 || status >= 500 || status === 408 || status === 429;
  throw Object.assign(new Error(`${provider} HTTP ${status}: ${body.slice(0, 200)}`), {
    countsForBreaker,
  });
}

export function normalizeOpenAIResponse(result: Record<string, unknown>): LLMResult {
  const choices = result.choices as
    | Array<{
        message?: { content?: string | null; tool_calls?: ChamadaDeFerramenta[] };
        finish_reason?: string;
      }>
    | undefined;
  const chamadas = choices?.[0]?.message?.tool_calls;
  const usage = result.usage as
    { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | undefined;
  const error = result.error as { message?: string } | undefined;

  // Há provedor que devolve o erro com HTTP 200 e sem `choices`.
  if (!choices?.[0] && error) throw new Error(error.message || 'Erro do provedor sem mensagem');

  let content = choices?.[0]?.message?.content || '';
  content = content.replace(/<think>[\s\S]*?<\/think>\s*/g, '').trim();

  return {
    content,
    usage: {
      prompt_tokens: usage?.prompt_tokens || 0,
      completion_tokens: usage?.completion_tokens || 0,
      total_tokens:
        usage?.total_tokens || (usage?.prompt_tokens || 0) + (usage?.completion_tokens || 0),
    },
    finish_reason: choices?.[0]?.finish_reason || 'stop',
    ...(chamadas?.length ? { tool_calls: chamadas } : {}),
  };
}

export interface EntidadePiiML {
  entity_group?: string;
  score?: number;
  word?: string;
  start?: number;
  end?: number;
}

/**
 * Mascara no texto o que o detector de dado pessoal por ML apontou. Devolve só o TIPO de cada
 * achado: o trecho do dado nunca volta para o chamador nem vai para a trace.
 */
export function mascararPiiML(
  texto: string,
  entidades: EntidadePiiML[],
): { redacted: string; detected: string[] } {
  const validas = entidades.filter(
    (e) => (e.score ?? 0) > 0.85 && !!e.entity_group && e.entity_group !== 'O',
  );
  const trechos: Array<{ inicio: number; fim: number; tipo: string }> = [];
  const semPosicao: EntidadePiiML[] = [];
  for (const e of validas) {
    const { start, end } = e;
    if (typeof start === 'number' && typeof end === 'number' && start >= 0 && end > start)
      trechos.push({ inicio: start, fim: end, tipo: e.entity_group as string });
    else semPosicao.push(e);
  }
  trechos.sort((a, b) => a.inicio - b.inicio);
  let redacted = '';
  let lido = 0;
  for (const t of trechos) {
    // Trecho que começa dentro do anterior já está sob a máscara dele; só estende o que falta.
    if (t.inicio >= lido) redacted += `${texto.slice(lido, t.inicio)}[${t.tipo}]`;
    lido = Math.max(lido, t.fim);
  }
  redacted += texto.slice(lido);
  for (const e of semPosicao) {
    const palavra = (e.word ?? '').trim();
    if (palavra) redacted = redacted.split(palavra).join(`[${e.entity_group}]`);
  }
  return { redacted, detected: [...new Set(validas.map((e) => `ML:${e.entity_group}`))] };
}

/**
 * Redige PII em toda a conversa, não só na última pergunta: o histórico também vai para o
 * provedor. A mensagem de sistema fica de fora (é instrução escrita pelo operador).
 */
export function redactConversation<T extends { role: string; content: string }>(
  messages: T[],
  redact: (text: string) => string,
): T[] {
  return messages.map((m) => (m.role === 'system' ? m : { ...m, content: redact(m.content) }));
}

const BLOCOS_INTERNOS = [
  { abre: '<think>', fecha: '</think>' },
  { abre: '<tool_call>', fecha: '</tool_call>' },
];

/** Tamanho do maior fim de `texto` que ainda pode virar `marca` com o próximo pedaço. */
function inicioParcial(texto: string, marca: string): number {
  for (let n = Math.min(marca.length - 1, texto.length); n > 0; n--) {
    if (texto.endsWith(marca.slice(0, n))) return n;
  }
  return 0;
}

/**
 * Tira do stream os blocos internos do modelo (raciocínio e chamada de ferramenta) e deixa passar
 * o resto. A marca pode chegar partida entre dois pedaços, então o fim ambíguo espera o próximo.
 */
export function criarFiltroDeBlocos(): { push: (pedaco: string) => string; fim: () => string } {
  let pendente = '';
  let fecha: string | null = null;
  // O bloco costuma vir seguido de linhas em branco, que não são parte da resposta.
  let apararInicio = false;
  const visivel = (trecho: string): string => {
    if (!apararInicio) return trecho;
    const aparado = trecho.trimStart();
    if (aparado) apararInicio = false;
    return aparado;
  };
  const push = (pedaco: string): string => {
    pendente += pedaco;
    let saida = '';
    while (pendente) {
      if (fecha) {
        const pos = pendente.indexOf(fecha);
        if (pos === -1) {
          pendente = pendente.slice(pendente.length - inicioParcial(pendente, fecha));
          return saida;
        }
        pendente = pendente.slice(pos + fecha.length);
        fecha = null;
        apararInicio = true;
        continue;
      }
      const proximo = BLOCOS_INTERNOS.map((b) => ({ ...b, pos: pendente.indexOf(b.abre) }))
        .filter((b) => b.pos !== -1)
        .sort((a, b) => a.pos - b.pos)[0];
      if (proximo) {
        saida += visivel(pendente.slice(0, proximo.pos));
        pendente = pendente.slice(proximo.pos + proximo.abre.length);
        fecha = proximo.fecha;
        continue;
      }
      const guarda = Math.max(...BLOCOS_INTERNOS.map((b) => inicioParcial(pendente, b.abre)));
      saida += visivel(pendente.slice(0, pendente.length - guarda));
      pendente = pendente.slice(pendente.length - guarda);
      return saida;
    }
    return saida;
  };
  // Marca que nunca se completou era texto comum; bloco que nunca fechou continua escondido.
  const fim = (): string => {
    const resto = fecha ? '' : visivel(pendente);
    pendente = '';
    return resto;
  };
  return { push, fim };
}
