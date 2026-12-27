/**
 * O conselho em três etapas: opiniões em paralelo, revisão entre pares e síntese do presidente. O mesmo
 * caminho atende a tela (com avisos de andamento) e a chamada síncrona: eram duas cópias, e a síncrona
 * sintetizava sem revisão, sem troca de modelo e sem dizer a persona de ninguém.
 *
 * Número que ninguém mediu é `null`. Antes, quando a revisão falhava, a tela recebia 85 de confiança e
 * 75 de consenso escritos no código.
 */

export interface Membro {
  model: string;
  persona?: string;
}

export interface PedidoAoGateway {
  model: string;
  messages: Array<{ role: string; content: string }>;
  temperature: number;
  max_tokens?: number;
}

export interface RespostaDoGateway {
  content: string;
  /** Modelo que respondeu, que pode não ser o pedido. */
  model: string;
  tokens: { total?: number };
  cost_usd: number | null;
}

/** Chama o gateway e devolve a resposta; recusa, erro ou texto vazio viram exceção. */
export type ChamarGateway = (
  pedido: PedidoAoGateway,
  timeoutMs: number,
) => Promise<RespostaDoGateway>;

export interface OpiniaoDoMembro {
  index: number;
  /** Modelo que respondeu. */
  model: string;
  original_model: string;
  persona: string;
  content: string;
  thinking: string;
  tokens: { total?: number };
  cost_usd: number | null;
  latency_ms: number;
  success: boolean;
  /** O modelo pedido falhou e o conselho chamou outro. */
  failover: boolean;
  /** O gateway atendeu com outro modelo (sem chave própria, tudo vai para o da plataforma). */
  model_replaced: boolean;
}

/** No formato que a matriz de consenso da tela desenha (`src/stores/types/oracleTypes.ts`). */
export interface PontoDeConsenso {
  id: string;
  claim: string;
  category: string;
  consensusLevel: string;
  modelPositions: Array<{ model: string; position: string; detail: string; confidence: number }>;
}

export interface Revisao {
  /** 0 a 100, medido pelo revisor. `null` = o revisor respondeu sem um número utilizável. */
  consensus_degree: number | null;
  consensus_points: PontoDeConsenso[];
  divergences: string[];
}

export interface Conselho {
  query: string;
  mode: string;
  members: Membro[];
  chairmanModel?: string;
  peerReview: boolean;
  thinking: boolean;
  guardrails?: string;
}

/** Por que não houve veredito. Texto fechado: o detalhe do provedor fica no log, não vai para a tela. */
export const MOTIVOS = {
  quorum: 'Membros insuficientes para quorum',
  sintese: 'O presidente do conselho não conseguiu sintetizar o veredito.',
} as const;

export class ConselhoFalhou extends Error {
  constructor(
    readonly motivo: keyof typeof MOTIVOS,
    readonly opinioes: OpiniaoDoMembro[],
  ) {
    super(MOTIVOS[motivo]);
  }
}

// Somados cabem no limite de uma resposta síncrona da plataforma (150 s sem enviar nada).
const PRAZO_MEMBRO_MS = 40_000;
const PRAZO_REVISAO_MS = 30_000;
const PRAZO_SINTESE_MS = 45_000;
const QUORUM = 2;

/** Mesmo porte, de provedores diferentes: se um provedor caiu, o próximo não é dele. */
const MODELOS_POR_PORTE: string[][] = [
  ['openai/gpt-5.2', 'anthropic/claude-opus-4.6', 'google/gemini-3.1-pro-preview'],
  ['openai/gpt-5-mini', 'anthropic/claude-haiku-4.5', 'google/gemini-3-flash-preview'],
];
const MODELO_LEVE = /mini|nano|lite|flash|haiku|small|scout/i;
const FAMILIAS: Array<[RegExp, string]> = [
  [/gpt|openai/i, 'openai'],
  [/claude|anthropic/i, 'anthropic'],
  [/gemini|google/i, 'google'],
];

/** Substituto do modelo que falhou: o primeiro do mesmo porte que é de outro provedor. */
export function proximoModelo(falhou: string): string {
  const porte = MODELOS_POR_PORTE[MODELO_LEVE.test(falhou) ? 1 : 0];
  const familia = FAMILIAS.find(([padrao]) => padrao.test(falhou))?.[1];
  return porte.find((m) => !familia || !m.startsWith(`${familia}/`)) ?? porte[0];
}

export function promptDoMembro(conselho: Conselho, persona?: string): string {
  const { mode, thinking, guardrails } = conselho;
  const thinkingInstructions = thinking
    ? '\n\nAntes de dar sua resposta final, pense passo a passo:\n💭 Passo 1: Quais são os fatos relevantes?\n💭 Passo 2: Quais são as possíveis abordagens?\n💭 Passo 3: Quais são os riscos?\n💭 Passo 4: Minha recomendação e por quê?\n\nSepare claramente o raciocínio da resposta final usando "## Resposta" antes da resposta.'
    : '';

  const baseGuards = guardrails
    ? `\n\nDiretrizes Específicas do Projeto:\n${guardrails}`
    : '\n\nSiga estas regras rigorosamente:\n- Não forneça conselhos médicos, jurídicos ou financeiros sem ressalvas.\n- Mantenha tom profissional e objetivo.\n- Cite fontes sempre que possível.';

  const modeInstructions: Record<string, string> = {
    council: `Você é ${persona || 'um especialista'}. Seu objetivo é fornecer uma perspectiva única e técnica para um conselho de IAs. Responda de forma completa e fundamentada.${thinkingInstructions}${baseGuards}`,
    researcher: `Você é ${persona || 'um pesquisador sênior'}. Analise a questão com rigor acadêmico, cite dados, tendências e possíveis fontes de evidência. Estruture a resposta com seções claras.${thinkingInstructions}\n- Foco em objetividade, profundidade técnica e exaustão informativa.${baseGuards}`,
    validator: `Você é ${persona || 'um auditor de integridade'}. Verifique a veracidade da afirmação/pergunta. Classifique as alegações como: CONFIRMADO, DISPUTADO ou NÃO VERIFICADO. Apresente evidências a favor e contra cada ponto.${thinkingInstructions}\n- Seja extremamente cético, rigoroso e procure por vieses ou falácias.${baseGuards}`,
    executor: `Você é ${persona || 'um estrategista operacional'}. Decomponha a tarefa em sub-tarefas concretas, acionáveis e técnicas. Para cada sub-tarefa, indique: perfil executor sugerido, complexidade (1-10), e dependências críticas.${thinkingInstructions}\n- Foco total em pragmatismo, viabilidade e roadmap de execução.${baseGuards}`,
    advisor: `Você é ${persona || 'um conselheiro estratégico'}. Analise os trade-offs da decisão. Liste prós e contras multicritério (custo, tempo, risco, qualidade). Forneça uma recomendação clara com score de confiança.${thinkingInstructions}\n- Foco em análise multivariada, mitigação de riscos e visão de longo prazo.${baseGuards}`,
  };
  return modeInstructions[mode] || modeInstructions.council;
}

const NIVEIS = ['strong', 'partial', 'disputed', 'unique'];
const POSICOES = ['agree', 'disagree', 'partially_agree', 'not_mentioned'];
const lista = (v: unknown): Array<Record<string, unknown>> =>
  Array.isArray(v) ? v.filter((i) => i && typeof i === 'object') : [];
const umDe = (v: unknown, aceitos: string[], padrao: string): string =>
  aceitos.includes(String(v)) ? String(v) : padrao;

/**
 * Lê o JSON do revisor. `null` = não há revisão; número fora de 0 a 100 é número nenhum. `nomes` são
 * os membros na ordem das letras (Resposta A, B, ...), para a tela dizer quem pensou o quê.
 */
export function lerRevisao(texto: string, nomes: string[]): Revisao | null {
  try {
    const bruto = JSON.parse(/\{[\s\S]*\}/.exec(texto)?.[0] ?? '') as Record<string, unknown>;
    const grau = bruto.consensus_degree;
    return {
      consensus_degree:
        typeof grau === 'number' && grau >= 0 && grau <= 100 ? Math.round(grau) : null,
      consensus_points: lista(bruto.consensus_points)
        .filter((p) => typeof p.claim === 'string' && p.claim.trim())
        .map((p, i) => ({
          id: `ponto-${i + 1}`,
          claim: String(p.claim),
          category: umDe(
            p.category,
            ['fact', 'opinion', 'recommendation', 'risk', 'number'],
            'opinion',
          ),
          consensusLevel: umDe(p.consensusLevel, NIVEIS, 'partial'),
          modelPositions: lista(p.positions).flatMap((pos) => {
            const model = nomes[String(pos.response).trim().toUpperCase().charCodeAt(0) - 65];
            if (!model) return [];
            return [
              {
                model,
                position: umDe(pos.position, POSICOES, 'not_mentioned'),
                detail: typeof pos.detail === 'string' ? pos.detail : '',
                confidence: 0,
              },
            ];
          }),
        })),
      divergences: (Array.isArray(bruto.divergences) ? bruto.divergences : []).map(String),
    };
  } catch {
    return null;
  }
}

/** Confiança = consenso medido, ajustado por quantos membros responderam. Sem consenso não há conta. */
export function confianca(
  consenso: number | null,
  responderam: number,
  convidados: number,
): number | null {
  return consenso === null ? null : Math.round(consenso * 0.9 + (responderam / convidados) * 10);
}

function separarRaciocinio(content: string, thinking: boolean) {
  const corte = thinking && content.includes('💭') ? content.indexOf('## Resposta') : -1;
  return corte > -1
    ? { thinking: content.slice(0, corte).trim(), content: content.slice(corte).trim() }
    : { thinking: '', content };
}

async function ouvirMembro(
  conselho: Conselho,
  chamar: ChamarGateway,
  index: number,
): Promise<OpiniaoDoMembro> {
  const membro = conselho.members[index];
  const inicio = Date.now();
  const perguntar = (model: string) =>
    chamar(
      {
        model,
        messages: [
          { role: 'system', content: promptDoMembro(conselho, membro.persona) },
          { role: 'user', content: conselho.query },
        ],
        temperature: conselho.mode === 'validator' ? 0.3 : 0.7,
        max_tokens: 3000,
      },
      PRAZO_MEMBRO_MS,
    );
  const base = { index, original_model: membro.model, persona: membro.persona || 'General' };

  let pedido = membro.model;
  let resposta: RespostaDoGateway;
  try {
    try {
      resposta = await perguntar(pedido);
    } catch (err) {
      pedido = proximoModelo(membro.model);
      console.error(`oracle-council: ${membro.model} falhou, tentando ${pedido}:`, err);
      resposta = await perguntar(pedido);
    }
  } catch (err) {
    console.error(`oracle-council: substituto ${pedido} também falhou:`, err);
    return {
      ...base,
      model: membro.model,
      content: 'Este membro não respondeu, nem com o modelo substituto.',
      thinking: '',
      tokens: { total: 0 },
      cost_usd: 0,
      latency_ms: Date.now() - inicio,
      success: false,
      failover: true,
      model_replaced: false,
    };
  }
  return {
    ...base,
    ...separarRaciocinio(resposta.content, conselho.thinking),
    model: resposta.model,
    tokens: resposta.tokens,
    cost_usd: resposta.cost_usd,
    latency_ms: Date.now() - inicio,
    success: true,
    failover: pedido !== membro.model,
    model_replaced: resposta.model !== pedido,
  };
}

/**
 * Realiza o conselho. `avisar` recebe o andamento (a tela acompanha por SSE); falha dele não para o
 * trabalho, que já está pago. Sem quorum ou sem síntese lança `ConselhoFalhou` com o que foi respondido.
 */
export async function realizarConselho(
  conselho: Conselho,
  chamar: ChamarGateway,
  avisar: (tipo: string, dados: unknown) => Promise<void> = async () => undefined,
) {
  const { members, query } = conselho;
  const inicio = Date.now();
  const informar = (tipo: string, dados: unknown) => avisar(tipo, dados).catch(() => undefined);

  await informar('stage', { stage: 1, label: 'Coletando opiniões...' });
  const opinioes = await Promise.all(
    members.map(async (_m, i) => {
      const opiniao = await ouvirMembro(conselho, chamar, i);
      await informar('member_response', opiniao);
      return opiniao;
    }),
  );
  const fimOpinioes = Date.now();
  const ouvidos = opinioes.filter((o) => o.success);
  const degraded = ouvidos.length < members.length;
  // Quorum antes de pagar a revisão e a síntese.
  if (ouvidos.length < QUORUM) {
    throw new ConselhoFalhou('quorum', opinioes);
  }
  if (degraded) await informar('degraded', { successful: ouvidos.length, total: members.length });

  // O modelo pedido, não o que respondeu: com chave própria do workspace é ele que atende.
  const presidente =
    conselho.chairmanModel ||
    (ouvidos.find((o) => !o.failover)?.original_model ?? proximoModelo(ouvidos[0].original_model));
  const gastos: RespostaDoGateway[] = [];

  let revisao: Revisao | null = null;
  if (conselho.peerReview) {
    await informar('stage', { stage: 2, label: 'Realizando Peer-Review...' });
    const anonimas = ouvidos
      .map((r, i) => `## Resposta ${String.fromCharCode(65 + i)}\n${r.content}`)
      .join('\n\n---\n\n');
    try {
      const resposta = await chamar(
        {
          model: presidente,
          messages: [
            {
              role: 'system',
              content: 'Você é um avaliador imparcial e crítico. Responda SOMENTE em JSON.',
            },
            {
              role: 'user',
              content: `Pergunta: "${query}"\n\nRespostas anônimas recebidas:\n\n${anonimas}\n\nAvalie as respostas anônimas acima. Identifique pontos de consenso e divergências. Cite especificamente "Resposta A", "Resposta B", etc.\n\nconsensus_degree vai de 0 (discordam de tudo) a 100 (dizem o mesmo).\n\nResponda APENAS em JSON válido com este formato: {"consensus_degree": number, "consensus_points": [{"claim": string, "category": "fact"|"opinion", "consensusLevel": "strong"|"partial"|"disputed", "positions": [{"response": "A", "position": "agree"|"disagree"|"partially_agree"|"not_mentioned", "detail": string}]}], "divergences": [string]}`,
            },
          ],
          temperature: 0.2,
        },
        PRAZO_REVISAO_MS,
      );
      gastos.push(resposta);
      revisao = lerRevisao(
        resposta.content,
        ouvidos.map((o) => `Membro ${o.index + 1} · ${o.persona}`),
      );
      if (!revisao) console.error('oracle-council: o revisor não devolveu JSON');
    } catch (err) {
      // Sem revisão o conselho ainda serve; o consenso é que fica sem medir.
      console.error('oracle-council: revisão falhou:', err);
    }
    if (revisao) await informar('review_complete', revisao);
  }
  const fimRevisao = Date.now();

  await informar('stage', { stage: 3, label: 'Presidente sintetizando veredito...' });
  let sintese: RespostaDoGateway;
  try {
    sintese = await chamar(
      {
        model: presidente,
        messages: [
          {
            role: 'system',
            content:
              'Você é o Chairman do Oráculo. Sua missão é criar um veredito equilibrado e fundamentado.',
          },
          {
            role: 'user',
            content: `Pergunta: "${query}"\n\nRespostas do Conselho:\n${ouvidos.map((r) => `[Membro ${r.index + 1} (${r.persona})]: ${r.content}`).join('\n\n---\n\n')}\n\nAnálise de Consenso:\n${revisao ? JSON.stringify(revisao) : 'não realizada'}\n\nSintetize a resposta final. Use citações inline como [Membro ${ouvidos[0].index + 1}] para atribuir ideias. Garanta que divergências sejam apresentadas de forma neutra. Use Markdown estruturado.`,
          },
        ],
        temperature: 0.4,
      },
      PRAZO_SINTESE_MS,
    );
  } catch (err) {
    console.error('oracle-council: síntese falhou:', err);
    throw new ConselhoFalhou('sintese', opinioes);
  }
  gastos.push(sintese);

  const consenso = revisao?.consensus_degree ?? null;
  const modelos = [...new Set(ouvidos.map((r) => r.model))];
  const custos = [...ouvidos, ...gastos].map((g) => g.cost_usd);
  const soma = (valores: Array<number | null | undefined>) =>
    valores.reduce<number>((total, v) => total + (v ?? 0), 0);
  return {
    final_response: sintese.content,
    confidence_score: confianca(consenso, ouvidos.length, members.length),
    consensus_degree: consenso,
    consensus_points: revisao?.consensus_points ?? [],
    stage1_results: opinioes,
    degraded,
    /** Preenchido quando todas as "vozes" vieram do mesmo modelo: são personas, não IAs diferentes. */
    single_model: modelos.length === 1 ? modelos[0] : null,
    metrics: {
      total_latency_ms: Date.now() - inicio,
      stage1_latency_ms: fimOpinioes - inicio,
      stage2_latency_ms: fimRevisao - fimOpinioes,
      stage3_latency_ms: Date.now() - fimRevisao,
      total_cost_usd: soma(custos),
      calls_without_known_price: custos.filter((c) => c === null).length,
      total_tokens: soma([...ouvidos, ...gastos].map((g) => g.tokens?.total)),
      models_used: ouvidos.length,
      distinct_models: modelos.length,
      models_failed: members.length - ouvidos.length,
    },
  };
}
