/**
 * Fatos Institucionais auto-gerados para o Super Cérebro.
 * Baseado nas 19 regras de config_regras_negocio + queries calculadas.
 */

export interface AutoFactFromConfig {
  source: string;
  fact: string;
  domain: string;
}

export interface AutoFactCalculated {
  /** Entidade do DataHub consultada (mesmo vocabulario de `query_entity`). */
  entity: string;
  fact: string;
  domain: string;
}

/**
 * Fatos derivados de config_regras_negocio (bancodadosclientes).
 * O placeholder {value} e substituido pelo valor real da configuracao.
 *
 * Lidos pela action `read_config` do `datahub-query`, que chama a RPC
 * `fator_x_resumo_institucional` do Singu. A RPC so devolve uma lista fixa de
 * chaves: incluir chave aqui que nao esteja nela exige migration no Singu.
 */
export const AUTO_FACTS_FROM_CONFIG: AutoFactFromConfig[] = [
  {
    source: 'DIAS_PARA_INATIVACAO',
    fact: 'Cliente é considerado inativo após {value} dias sem compra',
    domain: 'comercial',
  },
  {
    source: 'DIAS_ALERTA_INATIVACAO',
    fact: 'Alerta de risco de inativação é emitido aos {value} dias sem compra',
    domain: 'comercial',
  },
  {
    source: 'DIAS_ALERTA_CRITICO',
    fact: 'Alerta crítico de inativação aos {value} dias sem compra',
    domain: 'comercial',
  },
  {
    source: 'PESO_SCORE_QUALIDADE',
    fact: 'Qualidade pesa {value}% no score de fornecedor',
    domain: 'compras',
  },
  {
    source: 'PESO_SCORE_PRECO',
    fact: 'Preço pesa {value}% no score de fornecedor',
    domain: 'compras',
  },
  {
    source: 'PESO_SCORE_PRAZO',
    fact: 'Prazo pesa {value}% no score de fornecedor',
    domain: 'compras',
  },
  {
    source: 'PESO_SCORE_RAPIDEZ',
    fact: 'Rapidez de resposta pesa {value}% no score de fornecedor',
    domain: 'compras',
  },
  {
    source: 'PESO_SCORE_FLEXIBILIDADE',
    fact: 'Flexibilidade pesa {value}% no score de fornecedor',
    domain: 'compras',
  },
  {
    source: 'FORNECEDOR_NOTA_BLOQUEIO_ABAIXO',
    fact: 'Fornecedor com nota abaixo de {value} fica bloqueado para novas compras',
    domain: 'compras',
  },
  {
    source: 'HOMOLOGACAO_VALIDADE_DIAS',
    fact: 'Homologação de fornecedor vale {value} dias',
    domain: 'compras',
  },
  {
    source: 'SUPPLIER_SCORE_ALERTA_BAIXO',
    fact: 'Fornecedor com score abaixo de {value} recebe alerta negativo',
    domain: 'compras',
  },
  {
    source: 'SUPPLIER_SCORE_DESTAQUE',
    fact: 'Fornecedor com score acima de {value} recebe destaque positivo',
    domain: 'compras',
  },
  {
    source: 'CARRIER_PESO_PONTUALIDADE',
    fact: 'Pontualidade pesa {value}% no score de transportadora',
    domain: 'logistica',
  },
  {
    source: 'CARRIER_PESO_CONSERVACAO',
    fact: 'Conservação pesa {value}% no score de transportadora',
    domain: 'logistica',
  },
  {
    source: 'CARRIER_PESO_PRECO_FRETE',
    fact: 'Preço do frete pesa {value}% no score de transportadora',
    domain: 'logistica',
  },
  {
    source: 'CARRIER_PESO_COBERTURA',
    fact: 'Cobertura pesa {value}% no score de transportadora',
    domain: 'logistica',
  },
  {
    source: 'CARRIER_PESO_RASTREAMENTO',
    fact: 'Rastreamento pesa {value}% no score de transportadora',
    domain: 'logistica',
  },
];

/**
 * Fatos calculados a partir das entidades ja expostas pelo DataHub
 * (`supabase/functions/datahub-query`, action `query_entity`), que e o unico
 * caminho homologado para ler os bancos externos. Cada entidade ja aplica o
 * filtro de "ativo" no backend.
 */
export const AUTO_FACTS_CALCULATED: AutoFactCalculated[] = [
  { entity: 'cliente', fact: 'Temos {value} clientes ativos', domain: 'comercial' },
  { entity: 'fornecedor', fact: 'Temos {value} fornecedores ativos', domain: 'compras' },
  { entity: 'transportadora', fact: 'Temos {value} transportadoras ativas', domain: 'logistica' },
  { entity: 'colaborador', fact: 'Temos {value} colaboradores ativos', domain: 'rh' },
  { entity: 'produto', fact: 'Temos {value} produtos no catálogo', domain: 'produtos' },
  {
    entity: 'conversa_whatsapp',
    fact: 'Temos {value} contatos de WhatsApp registrados',
    domain: 'comercial',
  },
];

/**
 * Todos os domínios de conhecimento mapeados.
 */
export const KNOWLEDGE_DOMAINS = [
  'comercial',
  'compras',
  'logistica',
  'rh',
  'produtos',
  'financeiro',
] as const;

export type KnowledgeDomain = (typeof KNOWLEDGE_DOMAINS)[number];
