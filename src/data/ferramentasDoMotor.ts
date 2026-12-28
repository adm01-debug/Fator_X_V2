import type { AgentTool } from '@/types/agentTypes';

/**
 * Nome usado nos modelos de agente → ferramenta que o `smolagent-runtime` executa.
 *
 * O teste `ferramentas-do-motor` compara os destinos com o código da edge. Nome sem destino não é
 * erro: a ferramenta foi prevista no modelo e o motor ainda não a executa.
 */
const NO_MOTOR: Record<string, string> = {
  agents_list: 'query_database',
  audio_transcribe: 'transcribe_audio',
  catalogo_produtos: 'search_entities',
  classify_document: 'classify_text',
  classify_sentiment: 'detect_sentiment',
  consult_oracle: 'oracle_council',
  extract_tables: 'extract_document',
  fornecedores: 'search_entities',
  generate_chart: 'charting',
  ocr: 'extract_document',
  product_mockup: 'generate_mockup',
  query_datahub: 'datahub_query',
  search_crm: 'search_entities',
  search_products: 'search_entities',
  sentiment: 'detect_sentiment',
  tabela_fornecedores: 'search_entities',
  vision: 'analyze_image',
};

type Descricao = Pick<AgentTool, 'description' | 'category'>;

export const FERRAMENTAS_DO_MOTOR: Record<string, Descricao> = {
  analyze_image: { description: 'Analisa a foto de um produto.', category: 'compute' },
  ask_llm: { description: 'Pergunta a um modelo de linguagem.', category: 'compute' },
  audit_log: { description: 'Lê a trilha de auditoria do workspace.', category: 'data' },
  charting: { description: 'Monta gráfico a partir de dados.', category: 'compute' },
  classify_text: { description: 'Classifica texto em categorias.', category: 'compute' },
  cost_tracker: { description: 'Custo e consumo de IA do workspace.', category: 'data' },
  datahub_query: { description: 'Consulta os sistemas ligados ao DataHub.', category: 'data' },
  detect_sentiment: { description: 'Identifica o sentimento de um texto.', category: 'compute' },
  extract_document: { description: 'Lê texto de documento ou imagem.', category: 'compute' },
  extract_entities: { description: 'Extrai pessoas, empresas e lugares.', category: 'compute' },
  generate_mockup: { description: 'Gera a prévia do produto com a marca.', category: 'compute' },
  lgpd_check: { description: 'Confere pendências de LGPD.', category: 'data' },
  metrics: { description: 'Métricas de uso dos agentes.', category: 'data' },
  nexus_tracer: { description: 'Últimas execuções lentas ou com falha.', category: 'data' },
  oracle_council: { description: 'Pede uma segunda opinião ao Oráculo.', category: 'compute' },
  query_database: { description: 'Consulta os dados do Fator X.', category: 'data' },
  search_entities: { description: 'Busca empresa, contato ou produto.', category: 'data' },
  security_scan: { description: 'Resumo da postura de segurança.', category: 'data' },
  sql_generation: { description: 'Escreve uma consulta SQL.', category: 'compute' },
  text_to_speech: { description: 'Converte texto em áudio.', category: 'compute' },
  transcribe_audio: { description: 'Transcreve áudio.', category: 'compute' },
  translate: { description: 'Traduz texto.', category: 'compute' },
  web_search: { description: 'Pesquisa na internet.', category: 'integration' },
};

/** O motor consulta a base ligada ao agente em toda conversa; não há ferramenta para ligar. */
const JA_EMBUTIDAS = new Set(['search_knowledge', 'knowledge_base', 'hybrid_search']);

/**
 * Ferramentas de um modelo no formato do construtor. O que o motor não executa entra desligado e
 * dito como tal: ligado, prometeria uma ação que nunca acontece.
 */
export function ferramentasDoAgente(nomes: string[]): AgentTool[] {
  const vistos = new Set<string>();
  return nomes.flatMap((nome) => {
    if (JA_EMBUTIDAS.has(nome)) return [];
    const name = NO_MOTOR[nome] ?? nome;
    if (vistos.has(name)) return [];
    vistos.add(name);
    const conhecida = FERRAMENTAS_DO_MOTOR[name];
    return [
      {
        id: crypto.randomUUID(),
        name,
        description:
          conhecida?.description ?? 'Prevista no modelo; o motor ainda não executa esta ação.',
        category: conhecida?.category ?? 'action',
        enabled: Boolean(conhecida),
        permission_level: 'read_only',
        requires_approval: false,
        max_calls_per_session: 50,
        max_calls_per_day: 500,
        allowed_conditions: '',
        output_validation: 'none',
        cost_per_call: 0,
        audit_log: true,
      } satisfies AgentTool,
    ];
  });
}
