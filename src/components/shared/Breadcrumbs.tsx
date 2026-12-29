import { Link, useLocation } from 'react-router-dom';
import { ChevronRight, LayoutDashboard } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Nomes das rotas, iguais aos do menu lateral: a trilha e o menu falam a mesma
 * língua. Chave = caminho sem a barra inicial.
 */
const ROTULOS_DE_ROTA: Record<string, string> = {
  agents: 'Agentes',
  chat: 'Conversar',
  'portal/agente': 'Portal do Agente',
  brain: 'Super Cérebro',
  oracle: 'Oráculo',
  'ai-studio': 'AI Studio',
  crm: 'CRM',
  routing: 'Roteamento CRM',
  knowledge: 'Conhecimento / RAG',
  memory: 'Memória',
  tools: 'Ferramentas',
  'mcp-servers': 'MCP Servers',
  prompts: 'Prompts',
  workflows: 'Workflows',
  orchestration: 'Orquestração Multi-Agente',
  a2a: 'Painel A2A',
  automation: 'Automação',
  'fine-tuning': 'Fine-tuning',
  smolagent: 'Smolagent',
  'skills/library': 'Biblioteca de Skills',
  skills: 'Loja de skills',
  'skills/audit': 'Skillbook · Auditoria',
  'skills/harvest': 'Coleta de Skills',
  'agents/installed-skills': 'Skills dos Agentes',
  'agents/workflows': 'Workflows de Agentes',
  'security/chaos-experiments': 'Engenharia de Caos',
  'security/bcp-tests': 'Testes BCP',
  'agent-sessions': 'Sessões de Agentes',
  'graph-executions': 'Execuções de Grafos',
  'entity-resolution': 'Resolução de Entidades',
  'llm-cost-by-caller': 'Custo LLM por Função',
  nlp: 'NLP Pipeline',
  'computer-use': 'Computer Use',
  'browser-agent': 'Browser Agent',
  vision: 'Agentes de visão',
  'mobile-sdk': 'Mobile SDK',
  'ab-test': 'A/B Test Prompts',
  'marketplace-pro': 'Marketplace Pro',
  'synthetic-data': 'Synthetic Data',
  canary: 'Canary Deploys',
  'code-interpreter': 'Executor de código',
  'email-triggers': 'Email Triggers',
  debugger: 'Depurador de agentes',
  'compliance-reports': 'Relatórios de conformidade',
  'compliance-frameworks': 'Frameworks Compliance',
  'voice-telephony': 'Voice & Telefonia',
  'knowledge-graph': 'Mapa de conhecimento',
  simulation: 'Simulation Lab',
  'cost-optimizer': 'Otimização de custos',
  observability: 'Observability',
  'disaster-recovery': 'Disaster Recovery',
  evaluations: 'Avaliações',
  'agent-evals': 'Eval de Agente',
  'agent-experiments': 'Experimentos A/B',
  'knowledge-decay': 'Decaimento de Conhecimento',
  'system-jobs': 'Jobs de Sistema',
  'docs/partitioning': 'Playbook Particionamento',
  'schema-dictionary': 'Dicionário do banco',
  'webhook-events': 'Eventos de Webhook',
  governance: 'Governança',
  'governance/freeze-windows': 'Janelas de Congelamento',
  budgets: 'Orçamentos',
  deployments: 'Implantações',
  openclaw: 'Runtime OpenClaw',
  'openclaw/templates': 'Templates OpenClaw',
  'widget-builder': 'Criador de widget',
  monitoring: 'Monitoramento',
  'monitoring/metrics': 'Métricas Diárias',
  traces: 'Traces & Spans',
  'observability/slo': 'Painel de metas de serviço',
  'observability/chaos': 'Laboratório de falhas',
  'observability/synthetic': 'Monitoramento sintético',
  'observability/cost-anomalies': 'Anomalias de Custo',
  'cost-simulator': 'Simulador de Custos',
  'observability/game-days': 'Game Days',
  'observability/playbooks': 'Playbooks',
  'observability/oncall': 'On-Call',
  'observability/dr-drills': 'DR Drills',
  'observability/postmortems': 'Postmortems',
  replay: 'Replay & Fork',
  arena: 'Comparar agentes',
  voice: 'Voice Agent',
  'voice-agents': 'Voice Realtime',
  'data-storage': 'Dados & Storage',
  datahub: 'DataHub',
  security: 'Segurança',
  'security/sbom': 'SBOM',
  'security/vulnerabilities': 'Vulnerabilidades',
  'security/secrets-rotation': 'Rotação de Secrets',
  'security/pentests': 'Pentests',
  'security/pentest-findings': 'Findings de Pentest',
  'security/risks': 'Registro de Riscos',
  'security/vendors': 'Fornecedores',
  'security/bcp': 'Continuidade (BCP)',
  'security/changes': 'Mudanças (CAB)',
  'security/ir': 'Playbooks (IR)',
  'security/assets': 'Inventário (CMDB)',
  'security/ip-whitelist': 'IP Whitelist',
  'security/forensic-snapshots': 'Snapshots Forenses',
  sso: 'SSO Enterprise',
  residency: 'Data Residency',
  lgpd: 'LGPD',
  'lgpd-governanca': 'Governança LGPD',
  approvals: 'Aprovações',
  team: 'Equipe',
  'rbac/roles': 'Papéis',
  'rbac/permissions': 'Permissões',
  billing: 'Faturamento',
  'creator-payouts': 'Payouts do Criador',
  'settings/budget': 'Orçamento',
  settings: 'Configurações',
  admin: 'Admin BD',
  'settings/creditos-ia': 'Créditos de IA',
  'creditos-ia': 'Meus Créditos',
  new: 'Novo',
  edit: 'Editar',
  builder: 'Construtor',
  versions: 'Versões',
  templates: 'Modelos',
  overview: 'Visão geral',
};

/** Nome legível de um item da trilha. Sem rota conhecida, nada aparece. */
export function rotuloDoSegmento(segmento: string): string | undefined {
  return ROTULOS_DE_ROTA[segmento.toLowerCase()];
}

/**
 * Trilha do cabeçalho da página (`PageHeader`), visível no computador. No
 * celular a mesma trilha já aparece no topo da área de conteúdo, vinda do
 * `AppLayout`, e aqui ela fica oculta para não repetir.
 */
export function BreadcrumbsDaPagina({
  className,
  forcarVisivel,
}: {
  className?: string;
  /** Mostra em qualquer largura (usado pelo AppLayout no celular). */
  forcarVisivel?: boolean;
}) {
  const caminho = useTrilha();
  if (caminho.length === 0) return null;
  return (
    <nav
      className={cn(
        'flex flex-wrap items-center gap-1 text-caption text-muted-foreground',
        forcarVisivel ? 'flex' : 'hidden lg:flex',
        className,
      )}
      aria-label="Navegação hierárquica"
    >
      <Link
        to="/"
        className="flex items-center gap-1.5 rounded-md px-1 py-0.5 transition-colors hover:text-primary"
        aria-label="Ir para o Dashboard"
      >
        <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>

      {caminho.map((degrau, indice) => {
        const ultimo = indice === caminho.length - 1;
        return (
          <span key={degrau.caminho} className="flex items-center">
            <ChevronRight className="mx-0.5 h-3 w-3" aria-hidden="true" />
            {ultimo ? (
              <span aria-current="page" className="px-1 text-foreground">
                {degrau.rotulo}
              </span>
            ) : (
              <Link
                to={degrau.caminho}
                className="rounded-md px-1 py-0.5 transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {degrau.rotulo}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}

/**
 * Degraus legíveis do endereço atual. Segmento sem nome conhecido — um id,
 * um slug de cliente — não vira degrau na tela.
 */
export function useTrilha(): Degrau[] {
  const { pathname } = useLocation();
  const segmentos = pathname.split('/').filter(Boolean);
  const caminho: Degrau[] = [];
  let acumulado = '';
  for (const segmento of segmentos) {
    acumulado += `/${segmento}`;
    const rotulo = rotuloDoSegmento(segmento);
    if (rotulo) caminho.push({ caminho: acumulado, rotulo });
  }
  return caminho;
}

export type Degrau = { caminho: string; rotulo: string };

/** Mantido para imports antigos: a trilha agora é única por tela. */
export const Breadcrumbs = BreadcrumbsDaPagina;
