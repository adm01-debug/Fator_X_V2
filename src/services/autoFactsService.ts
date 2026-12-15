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
 * aceita 5 chamadas por minuto por usuario (`RATE_LIMITS.heavy`), e uma chamada
 * por fato garantia ao menos um "indisponivel" (429) em toda abertura da aba.
 * `list_entities` devolve 0 tambem quando a leitura falha sem lancar, entao zero
 * e reconfirmado por `query_entity`, que devolve o erro real; -1 e falha de conexao.
 *
 * Nada e inventado: entidade que nao responde vira `indisponivel` com o erro
 * real, e o catalogo de `config_regras_negocio` permanece como pendencia de
 * fonte (a tabela nao esta exposta pelo DataHub).
 */
import { listDatahubEntities, queryEntity, readConfigRegrasNegocio } from '@/services/datahubService';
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

type ContarEntidades = () => Promise<{ entities?: Record<string, number> } | null | undefined>;

const consultarEntidadePadrao: ConsultarEntidade = (entity) => queryEntity(entity);
const contarEntidadesPadrao: ContarEntidades = async () => {
  const resposta: unknown = await listDatahubEntities();
  const entities = (resposta as { entities?: unknown } | null)?.entities;
  return entities && typeof entities === 'object'
    ? { entities: entities as Record<string, number> }
    : null;
};

export async function consultarFatosInstitucionais(
  definicoes: AutoFactCalculated[] = AUTO_FACTS_CALCULATED,
  consultar: ConsultarEntidade = consultarEntidadePadrao,
  contarTodas: ContarEntidades = contarEntidadesPadrao,
): Promise<FatoInstitucional[]> {
  let contagens: Record<string, number> = {};
  try {
    contagens = (await contarTodas())?.entities ?? {};
  } catch {
    // Sem a contagem em lote, cada fato cai na consulta individual (que mostra o erro real).
  }
  return Promise.all(
    definicoes.map(async (def) => {
      const origem = `DataHub \u00b7 ${def.entity}`;
      try {
        const emLote = contagens[def.entity];
        if (emLote === -1)
          throw new Error('Falha de conexão do DataHub com o banco desta entidade');
        let total = typeof emLote === 'number' && emLote > 0 ? emLote : null;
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

type LerConfig = (chaves: string[]) => Promise<{ regras: Record<string, string> }>;

const lerConfigPadrao: LerConfig = (chaves) => readConfigRegrasNegocio(chaves);

/**
 * Fatos derivados de `config_regras_negocio` (conexao `bancodadosclientes`), com o valor real
 * da regra substituido no lugar de `{value}`. Uma chamada so para as 15 chaves.
 *
 * Chave ausente e leitura falha viram `indisponivel` com o motivo medido: nenhum valor e
 * inventado e o catalogo de `config/auto-facts.ts` continua sendo a fonte dos textos.
 */
export async function consultarFatosDeConfiguracoes(
  definicoes: AutoFactFromConfig[] = AUTO_FACTS_FROM_CONFIG,
  ler: LerConfig = lerConfigPadrao,
): Promise<FatoInstitucional[]> {
  const chaves = definicoes.map((d) => d.source);
  let regras: Record<string, string> = {};
  let erroLeitura: string | null = null;
  try {
    const resposta = await ler(chaves);
    regras = resposta?.regras ?? {};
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
    const numero = Number(String(bruto).replace(',', '.'));
    const valor = Number.isFinite(numero) ? numero : null;
    return {
      domain: def.domain,
      template: def.fact,
      fact:
        valor !== null
          ? resolverFato(def.fact, valor)
          : def.fact.replace(/\{value\}/g, String(bruto)),
      status: 'ok' as const,
      valor,
      origem: `${origem} = ${bruto}`,
    };
  });
}
