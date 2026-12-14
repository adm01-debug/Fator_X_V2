/**
 * Fatos institucionais do Super Cerebro.
 *
 * Existia apenas o catalogo (`src/config/auto-facts.ts`): os fatos calculados
 * apontavam para SQL livre nos bancos externos, caminho que nao existe no app.
 * O DataHub ja expoe contagens reais por entidade (`datahub-query`,
 * `query_entity`), que e o unico caminho homologado de leitura externa, entao os
 * fatos calculados passam a ser resolvidos por ali.
 *
 * Nada e inventado: entidade que nao responde vira `indisponivel` com o erro
 * real, e o catalogo de `config_regras_negocio` permanece como pendencia de
 * fonte (a tabela nao esta exposta pelo DataHub).
 */
import { queryEntity } from '@/services/datahubService';
import {
  AUTO_FACTS_CALCULATED,
  AUTO_FACTS_FROM_CONFIG,
  type AutoFactCalculated,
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
  logistica: 'Logistica',
  rh: 'RH',
  produtos: 'Produtos',
  financeiro: 'Financeiro',
};

export function resolverFato(template: string, valor: number | null): string {
  if (valor === null) return template.replace(/\{value\}/g, '\u2014');
  return template.replace(/\{value\}/g, valor.toLocaleString('pt-BR'));
}

type ConsultarEntidade = (entity: string) => Promise<{ total?: number } | null | undefined>;

const consultarEntidadePadrao: ConsultarEntidade = (entity) => queryEntity(entity);

export async function consultarFatosInstitucionais(
  definicoes: AutoFactCalculated[] = AUTO_FACTS_CALCULATED,
  consultar: ConsultarEntidade = consultarEntidadePadrao,
): Promise<FatoInstitucional[]> {
  return Promise.all(
    definicoes.map(async (def) => {
      const origem = `DataHub \u00b7 ${def.entity}`;
      try {
        const resposta = await consultar(def.entity);
        const total = resposta && typeof resposta.total === 'number' ? resposta.total : null;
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
