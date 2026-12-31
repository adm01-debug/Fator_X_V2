/**
 * Etapa 447: teste diario das chaves de provedor na porta, com aviso ao gestor de TI.
 *
 * Medido em 31/12/2026 (D237): tres chaves recusadas em dois sistemas sem ninguem tratar
 * (no Gifts, uma chave invalida parou 13 funcoes por cinco meses; no Singu 19.569 chamadas
 * perdidas contra modelo retirado em 14 dias). A porta ja cobra a chave a cada chamada, mas
 * so quem chamou fica sabendo. Esta rotina pergunta ao provedor de cada chave configurada
 * se ela ainda vale, se a conta tem credito e se o modelo configurado ainda existe.
 *
 * Nao guarda valor de chave: so o nome do segredo do servidor e o resultado.
 * Reutiliza `classificarFalha` e o canal `ia_credito_avisar_gestor` (que nao repete o mesmo
 * `origem`, entao a chave recusada avisa uma vez por dia).
 */

import { classificarFalha, diaDoAviso } from './falhasDeProvedor.ts';

/** Segredo do servidor -> provedor e URL de consulta `/models` do provedor. */
export interface ChaveDoServidor {
  env: string;
  provedor: string;
  /** URL da lista de modelos (GET); serve para 401/402/403 e 404 de modelo. */
  url: string;
}

/**
 * As chaves que a porta usa de verdade: a da plataforma (`CHAVE_DA_PLATAFORMA` em
 * carteira.ts) e as BYO que o gateway aceita por workspace (`providerMap` no index.ts).
 * `hermes` so entra se tiver chave e base configurada (etapa 105: nao provisionado).
 */
export const CHAVES_DA_PORTA: ChaveDoServidor[] = [
  { env: 'DEEPSEEK_API_KEY', provedor: 'deepseek', url: 'https://api.deepseek.com/models' },
  { env: 'OPENROUTER_API_KEY', provedor: 'openrouter', url: 'https://openrouter.ai/api/v1/models' },
  { env: 'OPENAI_API_KEY', provedor: 'openai', url: 'https://api.openai.com/v1/models' },
  { env: 'ANTHROPIC_API_KEY', provedor: 'anthropic', url: 'https://api.anthropic.com/v1/models' },
  {
    env: 'GOOGLE_AI_API_KEY',
    provedor: 'google',
    url: 'https://generativelanguage.googleapis.com/v1beta/models',
  },
  {
    env: 'HF_API_TOKEN',
    provedor: 'huggingface',
    url: 'https://router.huggingface.co/v1/models',
  },
];

export type SituacaoDaChave =
  | 'chave_recusada'
  | 'sem_credito'
  | 'modelo_retirado'
  | 'faltando'
  | 'ok';

export interface VereditoDaChave {
  provedor: string;
  /** Nome do segredo, nunca o valor. */
  env: string;
  situacao: SituacaoDaChave;
  status: number | null;
  mensagem: string;
}

/** O que a varredura precisa; o index liga isso a `Deno.env` e ao provedor. */
export interface AmbienteDeChaves {
  lerEnv: (nome: string) => string | undefined;
  /** GET autenticado na URL; devolve status e corpo (texto). */
  pedir: (
    url: string,
    cabecalhos: Record<string, string>,
  ) => Promise<{ status: number; corpo: string }>;
}

/** Cabecalhos que cada provedor aceita para autenticar. */
export function cabecalhosDoProvedor(provedor: string, chave: string): Record<string, string> {
  if (provedor === 'anthropic') {
    return { 'x-api-key': chave, 'anthropic-version': '2023-06-01' };
  }
  if (provedor === 'google') {
    return { 'x-goog-api-key': chave };
  }
  return { Authorization: `Bearer ${chave}` };
}

/**
 * Pergunta ao provedor se a chave vale. Sem chave configurada a situacao e `faltando`
 * (o plano pede para avisar quando a chave "faltar" tambem). Falha de rede e 5xx nao viram
 * falha permanente: fica `ok` com a mensagem do status para a telemetria — nao ha o que o
 * gestor conserte.
 */
export async function verificarChave(
  chave: ChaveDoServidor,
  ambiente: AmbienteDeChaves,
): Promise<VereditoDaChave> {
  const valor = ambiente.lerEnv(chave.env);
  if (!valor) {
    return {
      provedor: chave.provedor,
      env: chave.env,
      situacao: 'faltando',
      status: null,
      mensagem: 'segredo do servidor ausente',
    };
  }
  try {
    const { status, corpo } = await ambiente.pedir(
      chave.url,
      cabecalhosDoProvedor(chave.provedor, valor),
    );
    const tipo = classificarFalha(chave.provedor, status, corpo);
    if (tipo) return { provedor: chave.provedor, env: chave.env, situacao: tipo, status, mensagem: corpo.slice(0, 300) };
    // Deu para autenticar e consultar; o modelo configurado ainda existe.
    const modelos = /"id"\s*:\s*"([^"]+)"/g;
    if (status === 200 && !modelos.test(corpo)) {
      // Lista vazia nao e falha; so nao ha o que conferir.
      return { provedor: chave.provedor, env: chave.env, situacao: 'ok', status, mensagem: 'lista de modelos vazia' };
    }
    return { provedor: chave.provedor, env: chave.env, situacao: 'ok', status, mensagem: '' };
  } catch (e) {
    return {
      provedor: chave.provedor,
      env: chave.env,
      situacao: 'ok',
      status: null,
      mensagem: `sem resposta: ${e instanceof Error ? e.message : String(e)}`,
    };
  }
}

const ASSUNTO: Record<Exclude<SituacaoDaChave, 'ok'>, string> = {
  chave_recusada: 'IA: chave de provedor recusada',
  sem_credito: 'IA: provedor sem credito',
  modelo_retirado: 'IA: modelo retirado pelo provedor',
  faltando: 'IA: chave de provedor faltando',
};

/**
 * Roda a varredura inteira, avisa o gestor de TI de cada chave ruim (uma vez por dia e
 * por chave, porque o `origem` e `provedor_chave:<provedor>:<situacao>:<AAAA-MM-DD>`)
 * e devolve os vereditos. Aviso que falhar nao derruba a varredura dos demais.
 */
export async function testarChavesDeProvedor(
  ambiente: AmbienteDeChaves,
  avisarGestor: (assunto: string, texto: string, origem: string) => Promise<void>,
  agora: Date = new Date(),
  chaves: ChaveDoServidor[] = CHAVES_DA_PORTA,
): Promise<VereditoDaChave[]> {
  const dia = diaDoAviso(agora);
  const vereditos: VereditoDaChave[] = [];
  for (const chave of chaves) {
    const veredito = await verificarChave(chave, ambiente);
    vereditos.push(veredito);
    if (veredito.situacao === 'ok') continue;
    const origem = `provedor_chave:${chave.provedor}:${veredito.situacao}:${dia}`;
    const texto =
      veredito.situacao === 'faltando'
        ? `A chave ${chave.provedor} (segredo ${chave.env}) nao esta configurada no servidor. ` +
          `Sem ela as chamadas de IA do provedor caem para a reserva.`
        : `O teste diario das chaves de IA achou ${chave.provedor} (segredo ${chave.env}) ` +
          `em ${veredito.situacao} (HTTP ${veredito.status}). Troque a chave ou o modelo para a porta voltar ` +
          `a usar esse provedor. Detalhe: ${veredito.mensagem.slice(0, 180)}`;
    try {
      await avisarGestor(ASSUNTO[veredito.situacao], texto, origem);
    } catch (e) {
      console.error(
        JSON.stringify({
          event: 'aviso_de_chave_nao_enviado',
          origem,
          detail: e instanceof Error ? e.message : String(e),
        }),
      );
    }
  }
  return vereditos;
}