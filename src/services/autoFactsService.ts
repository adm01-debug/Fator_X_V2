/**
 * Fatos institucionais do Super Cerebro.
 *
 * Existia apenas o catalogo (`src/config/auto-facts.ts`): os fatos calculados
 * apontavam para SQL livre nos bancos externos, caminho que nao existe no app.
 * O DataHub ja expoe contagens reais por entidade (`datahub-query`), que e o
 * unico caminho homologado de leitura externa, entao os fatos calculados passam a
 * ser resolvidos por ali.
 *
 * Uma chamada so (`list_entities`) para todas as contagens: o `datahub-query`
 * limita as leituras por usuario, e uma chamada por fato garantia ao menos um
 * "indisponivel" (429) em toda abertura da aba. Cliente, fornecedor e
 * transportadora vem da RPC `fator_x_resumo_institucional` do Singu (so totais).
 * -1 e falha, com o motivo em `erros`. Quando a resposta traz `zero_confiavel`,
 * 0 e medicao; sem a marca (edge antiga), zero ainda e reconfirmado por
 * `query_entity`, que devolve o erro real.
 *
 * Nada e inventado: entidade que nao responde vira `indisponivel` com o erro
 * real. As regras de `config_regras_negocio` vem da mesma RPC (`read_config`).
 */
import {
  listDatahubEntities,
  queryEntity,
  readConfigRegrasNegocio,
} from '@/services/datahubService';
import {
  AUTO_FACTS_CALCULATED,
  AUTO_FACTS_FROM_CONFIG,
  type AutoFactCalculated,
  type AutoFactFromConfig,
} from '@/config/auto-facts';

export type FatoStatus = 'ok' | 'indisponivel';

export interface FatoInstitucional {
  domain: string;
  template: string;
  fact: string;
  status: FatoStatus;
  valor: number | null;
  origem: string;
  erro?: string;
}

export interface FatoAguardandoFonte {
  source: string;
  template: string;
  domain: string;
}

export const ROTULOS_DOMINIO: Record<string, string> = {
  comercial: 'Comercial',
  compras: 'Compras',
  logistica: 'Logística',
  rh: 'RH',
  produtos: 'Produtos',
  financeiro: 'Financeiro',
};

export function resolverFato(template: string, valor: number | null): string {
  if (valor === null) return template.replace(/\{value\}/g, '\u2014');
  return template.replace(/\{value\}/g, valor.toLocaleString('pt-BR'));
}

type ConsultarEntidade = (entity: string) => Promise<{ total?: number } | null | undefined>;

type ContagemEmLote = {
  entities?: Record<string, number>;
  /** Motivo por entidade quando a contagem veio -1. */
  erros?: Record<string, string>;
  /** A edge devolve -1 em erro, entao 0 e medicao (nao precisa reconfirmar). */
  zero_confiavel?: boolean;
};

type ContarEntidades = () => Promise<ContagemEmLote | null | undefined>;

const consultarEntidadePadrao: ConsultarEntidade = (entity) => queryEntity(entity);
const contarEntidadesPadrao: ContarEntidades = async () => {
  const resposta = (await listDatahubEntities()) as {
    entities?: unknown;
    erros?: unknown;
    zero_confiavel?: unknown;
  } | null;
  const entities = resposta?.entities;
  if (!entities || typeof entities !== 'object') return null;
  const erros = resposta?.erros;
  return {
    entities: entities as Record<string, number>,
    erros: erros && typeof erros === 'object' ? (erros as Record<string, string>) : undefined,
    zero_confiavel: resposta?.zero_confiavel === true,
  };
};

export async function consultarFatosInstitucionais(
  definicoes: AutoFactCalculated[] = AUTO_FACTS_CALCULATED,
  consultar: ConsultarEntidade = consultarEntidadePadrao,
  contarTodas: ContarEntidades = contarEntidadesPadrao,
): Promise<FatoInstitucional[]> {
  let contagens: Record<string, number> = {};
  let errosLote: Record<string, string> = {};
  let zeroConfiavel = false;
  try {
    const lote = await contarTodas();
    contagens = lote?.entities ?? {};
    errosLote = lote?.erros ?? {};
    zeroConfiavel = lote?.zero_confiavel === true;
  } catch {
    // Sem a contagem em lote, cada fato cai na consulta individual (que mostra o erro real).
  }
  return Promise.all(
    definicoes.map(async (def) => {
      const origem = `DataHub \u00b7 ${def.entity}`;
      try {
        const emLote = contagens[def.entity];
        if (emLote === -1)
          throw new Error(
            errosLote[def.entity] ?? 'Falha de conexão do DataHub com o banco desta entidade',
          );
        let total =
          typeof emLote === 'number' && (emLote > 0 || (emLote === 0 && zeroConfiavel))
            ? emLote
            : null;
        if (total === null) {
          const resposta = await consultar(def.entity);
          total = resposta && typeof resposta.total === 'number' ? resposta.total : null;
        }
        if (total === null) throw new Error('Resposta do DataHub sem contagem (total)');
        return {
          domain: def.domain,
          template: def.fact,
          fact: resolverFato(def.fact, total),
          status: 'ok' as const,
          valor: total,
          origem,
        };
      } catch (error) {
        const mensagem = error instanceof Error ? error.message : String(error);
        return {
          domain: def.domain,
          template: def.fact,
          fact: resolverFato(def.fact, null),
          status: 'indisponivel' as const,
          valor: null,
          origem,
          erro: mensagem,
        };
      }
    }),
  );
}

export function fatosAguardandoFonte(): FatoAguardandoFonte[] {
  return AUTO_FACTS_FROM_CONFIG.map((f) => ({
    source: f.source,
    template: f.fact,
    domain: f.domain,
  }));
}

type LerConfig = (
  chaves: string[],
) => Promise<{ regras: Record<string, string>; descricoes?: Record<string, string> }>;

const lerConfigPadrao: LerConfig = (chaves) => readConfigRegrasNegocio(chaves);

/**
 * Fatos derivados de `config_regras_negocio` (conexao `bancodadosclientes`, lida pela RPC
 * `fator_x_resumo_institucional`), com o valor real da regra no lugar de `{value}`. Uma
 * chamada so para todas as chaves do catalogo.
 *
 * Chave ausente, leitura falha, regra com descricao "SEM USO" e valor nao numerico viram
 * `indisponivel` com o motivo medido: nenhum valor e inventado e o catalogo de
 * `config/auto-facts.ts` continua sendo a fonte dos textos.
 */
export async function consultarFatosDeConfiguracoes(
  definicoes: AutoFactFromConfig[] = AUTO_FACTS_FROM_CONFIG,
  ler: LerConfig = lerConfigPadrao,
): Promise<FatoInstitucional[]> {
  const chaves = definicoes.map((d) => d.source);
  let regras: Record<string, string> = {};
  let descricoes: Record<string, string> = {};
  let erroLeitura: string | null = null;
  try {
    const resposta = await ler(chaves);
    regras = resposta?.regras ?? {};
    descricoes = resposta?.descricoes ?? {};
  } catch (error) {
    erroLeitura = error instanceof Error ? error.message : String(error);
  }

  return definicoes.map((def) => {
    const origem = `config_regras_negocio \u00b7 ${def.source}`;
    const bruto = regras[def.source];
    if (bruto === undefined || bruto === null) {
      return {
        domain: def.domain,
        template: def.fact,
        fact: resolverFato(def.fact, null),
        status: 'indisponivel' as const,
        valor: null,
        origem,
        erro: erroLeitura ?? `Chave ${def.source} n\u00e3o cadastrada em config_regras_negocio`,
      };
    }
    const motivoInvalido = /^\s*SEM USO/i.test(descricoes[def.source] ?? '')
      ? 'Regra marcada como sem uso no Singu'
      : !/^\s*-?\d+([.,]\d+)?\s*$/.test(String(bruto))
        ? `Valor não numérico: "${String(bruto)}"`
        : null;
    if (motivoInvalido) {
      return {
        domain: def.domain,
        template: def.fact,
        fact: resolverFato(def.fact, null),
        status: 'indisponivel' as const,
        valor: null,
        origem,
        erro: motivoInvalido,
      };
    }
    const valor = Number(String(bruto).trim().replace(',', '.'));
    return {
      domain: def.domain,
      template: def.fact,
      fact: resolverFato(def.fact, valor),
      status: 'ok' as const,
      valor,
      origem: `${origem} = ${bruto}`,
    };
  });
}
