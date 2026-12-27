import { describe, expect, it } from 'vitest';
import { itemDeMenuAtivo } from '@/lib/navegacao/rotasDoMenu';

// Rotas do menu lateral, extraídas de AppSidebar.tsx.
const ROTAS = [
  { title: 'Dashboard', url: '/' },
  { title: 'Agentes', url: '/agents' },
  { title: 'Conversar', url: '/chat' },
  { title: 'Portal do Agente', url: '/portal/agente' },
  { title: 'Super Cérebro', url: '/brain' },
  { title: 'Oráculo', url: '/oracle' },
  { title: 'AI Studio', url: '/ai-studio' },
  { title: 'CRM', url: '/crm' },
  { title: 'Roteamento CRM', url: '/routing' },
  { title: 'Conhecimento / RAG', url: '/knowledge' },
  { title: 'Memória', url: '/memory' },
  { title: 'Ferramentas', url: '/tools' },
  { title: 'MCP Servers', url: '/mcp-servers' },
  { title: 'Prompts', url: '/prompts' },
  { title: 'Workflows', url: '/workflows' },
  { title: 'Orquestração Multi-Agente', url: '/orchestration' },
  { title: 'Painel A2A', url: '/a2a' },
  { title: 'Automação', url: '/automation' },
  { title: 'Fine-tuning', url: '/fine-tuning' },
  { title: 'Smolagent', url: '/smolagent' },
  { title: 'Biblioteca de Skills', url: '/skills/library' },
  { title: 'Skills Marketplace', url: '/skills' },
  { title: 'Skillbook · Auditoria', url: '/skills/audit' },
  { title: 'Coleta de Skills', url: '/skills/harvest' },
  { title: 'Skills dos Agentes', url: '/agents/installed-skills' },
  { title: 'Workflows de Agentes', url: '/agents/workflows' },
  { title: 'Engenharia de Caos', url: '/security/chaos-experiments' },
  { title: 'Testes BCP', url: '/security/bcp-tests' },
  { title: 'Sessões de Agentes', url: '/agent-sessions' },
  { title: 'Execuções de Grafos', url: '/graph-executions' },
  { title: 'Resolução de Entidades', url: '/entity-resolution' },
  { title: 'Custo LLM por Função', url: '/llm-cost-by-caller' },
  { title: 'NLP Pipeline', url: '/nlp' },
  { title: 'Computer Use', url: '/computer-use' },
  { title: 'Browser Agent', url: '/browser-agent' },
  { title: 'Vision Agents', url: '/vision' },
  { title: 'Mobile SDK', url: '/mobile-sdk' },
  { title: 'A/B Test Prompts', url: '/ab-test' },
  { title: 'Marketplace Pro', url: '/marketplace-pro' },
  { title: 'Synthetic Data', url: '/synthetic-data' },
  { title: 'Canary Deploys', url: '/canary' },
  { title: 'Code Interpreter', url: '/code-interpreter' },
  { title: 'Email Triggers', url: '/email-triggers' },
  { title: 'Agent Debugger', url: '/debugger' },
  { title: 'Compliance Reports', url: '/compliance-reports' },
  { title: 'Frameworks Compliance', url: '/compliance-frameworks' },
  { title: 'Voice & Telefonia', url: '/voice-telephony' },
  { title: 'Knowledge Graph', url: '/knowledge-graph' },
  { title: 'Simulation Lab', url: '/simulation' },
  { title: 'Cost Optimizer', url: '/cost-optimizer' },
  { title: 'Observability', url: '/observability' },
  { title: 'Disaster Recovery', url: '/disaster-recovery' },
  { title: 'Avaliações', url: '/evaluations' },
  { title: 'Eval de Agente', url: '/agent-evals' },
  { title: 'Experimentos A/B', url: '/agent-experiments' },
  { title: 'Decaimento de Conhecimento', url: '/knowledge-decay' },
  { title: 'Jobs de Sistema', url: '/system-jobs' },
  { title: 'Playbook Particionamento', url: '/docs/partitioning' },
  { title: 'Dicionario do Banco', url: '/schema-dictionary' },
  { title: 'Eventos de Webhook', url: '/webhook-events' },
  { title: 'Governança', url: '/governance' },
  { title: 'Janelas de Congelamento', url: '/governance/freeze-windows' },
  { title: 'Orçamentos', url: '/budgets' },
  { title: 'Implantações', url: '/deployments' },
  { title: 'Runtime OpenClaw', url: '/openclaw' },
  { title: 'Templates OpenClaw', url: '/openclaw/templates' },
  { title: 'Widget Builder', url: '/widget-builder' },
  { title: 'Monitoramento', url: '/monitoring' },
  { title: 'Métricas Diárias', url: '/monitoring/metrics' },
  { title: 'Traces & Spans', url: '/traces' },
  { title: 'SLO Dashboard', url: '/observability/slo' },
  { title: 'Chaos Lab', url: '/observability/chaos' },
  { title: 'Synthetic Monitoring', url: '/observability/synthetic' },
  { title: 'Anomalias de Custo', url: '/observability/cost-anomalies' },
  { title: 'Simulador de Custos', url: '/cost-simulator' },
  { title: 'Game Days', url: '/observability/game-days' },
  { title: 'Playbooks', url: '/observability/playbooks' },
  { title: 'On-Call', url: '/observability/oncall' },
  { title: 'DR Drills', url: '/observability/dr-drills' },
  { title: 'Postmortems', url: '/observability/postmortems' },
  { title: 'Replay & Fork', url: '/replay' },
  { title: 'Agent Battle Arena', url: '/arena' },
  { title: 'Voice Agent', url: '/voice' },
  { title: 'Voice Realtime', url: '/voice-agents' },
  { title: 'Dados & Storage', url: '/data-storage' },
  { title: 'DataHub', url: '/datahub' },
  { title: 'Segurança', url: '/security' },
  { title: 'SBOM', url: '/security/sbom' },
  { title: 'Vulnerabilidades', url: '/security/vulnerabilities' },
  { title: 'Rotação de Secrets', url: '/security/secrets-rotation' },
  { title: 'Pentests', url: '/security/pentests' },
  { title: 'Findings de Pentest', url: '/security/pentest-findings' },
  { title: 'Registro de Riscos', url: '/security/risks' },
  { title: 'Fornecedores', url: '/security/vendors' },
  { title: 'Continuidade (BCP)', url: '/security/bcp' },
  { title: 'Mudanças (CAB)', url: '/security/changes' },
  { title: 'Playbooks (IR)', url: '/security/ir' },
  { title: 'Inventário (CMDB)', url: '/security/assets' },
  { title: 'IP Whitelist', url: '/security/ip-whitelist' },
  { title: 'Snapshots Forenses', url: '/security/forensic-snapshots' },
  { title: 'SSO Enterprise', url: '/sso' },
  { title: 'Data Residency', url: '/residency' },
  { title: 'LGPD', url: '/lgpd' },
  { title: 'Governança LGPD', url: '/lgpd-governanca' },
  { title: 'Aprovações', url: '/approvals' },
  { title: 'Equipe', url: '/team' },
  { title: 'Papéis', url: '/rbac/roles' },
  { title: 'Permissões', url: '/rbac/permissions' },
  { title: 'Faturamento', url: '/billing' },
  { title: 'Payouts do Criador', url: '/creator-payouts' },
  { title: 'Orçamento', url: '/settings/budget' },
  { title: 'Configurações', url: '/settings' },
  { title: 'Admin BD', url: '/admin' },
  { title: 'Creditos de IA', url: '/settings/creditos-ia' },
  { title: 'Meus Creditos', url: '/creditos-ia' },
  { title: 'Ferramentas Internas', url: '/tools' },
];

describe('Um único item do menu aceso (E127)', () => {
  it.each(ROTAS)('em $url acende exatamente $title', (rota) => {
    const ativos = ROTAS.filter((r) => itemDeMenuAtivo(ROTAS, rota.url) === r);
    expect(ativos).toHaveLength(1);
    expect(ativos[0].url).toBe(rota.url);
  });

  it('em /agents/:id acende Agentes, e não Skills de Agente', () => {
    expect(itemDeMenuAtivo(ROTAS, '/agents/abc123')?.title).toBe('Agentes');
  });

  it('telas internas acendem o item mais específico', () => {
    expect(itemDeMenuAtivo(ROTAS, '/settings/budget')?.title).toBe(
      itemDeMenuAtivo(ROTAS, '/settings')?.title,
    );
    expect(itemDeMenuAtivo(ROTAS, '/monitoring/metrics')?.title).toBe('Monitoramento');
    expect(itemDeMenuAtivo(ROTAS, '/observability/slo')?.title).toBe('Observabilidade');
  });

  it('barra no fim do endereço não muda o item aceso', () => {
    expect(itemDeMenuAtivo(ROTAS, '/agents/')?.title).toBe('Agentes');
    expect(itemDeMenuAtivo(ROTAS, '/')?.title).toBe('Dashboard');
  });

  it('não acende nada quando nenhum item cobre o caminho', () => {
    expect(itemDeMenuAtivo(ROTAS, '/rota-inexistente')).toBeUndefined();
    expect(itemDeMenuAtivo(ROTAS, '/relatorios/inexistente')).toBeUndefined();
  });

  it('prefere o endereço mais longo quando um é prefixo do outro', () => {
    const itens = [
      { title: 'Knowledge', url: '/knowledge' },
      { title: 'Graph', url: '/knowledge-graph' },
    ];
    expect(itemDeMenuAtivo(itens, '/knowledge-graph')?.title).toBe('Graph');
    expect(itemDeMenuAtivo(itens, '/knowledge')?.title).toBe('Knowledge');
  });
});
