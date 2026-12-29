/**
 * Nexus Agents Studio â€” Automation Template Library
 *
 * Pre-built automation recipes covering common business scenarios.
 * Templates include trigger, steps, integrations, and can be
 * installed as ready-to-run workflows.
 *
 * Inspired by: n8n Template Library, Activepieces Templates,
 * Zapier Zap Templates, Make Scenarios.
 *
 * Gap 6/10 â€” automation topic analysis
 */

import { rpcCall } from '@/lib/supabaseExtended';
import { supabase } from '@/integrations/supabase/client';
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { asJson } from '@/lib/supabaseExtended';

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export type TemplateCategory =
  | 'vendas'
  | 'compras'
  | 'logistica'
  | 'financeiro'
  | 'arte'
  | 'atendimento'
  | 'rh'
  | 'marketing'
  | 'integracao'
  | 'monitoramento';

export type TemplateDifficulty = 'beginner' | 'intermediate' | 'advanced';

export interface AutomationStep {
  order: number;
  name: string;
  type: 'trigger' | 'action' | 'condition' | 'loop' | 'delay' | 'notification';
  service: string;
  operation: string;
  config: Record<string, unknown>;
  on_error: 'stop' | 'continue' | 'retry';
}

export interface AutomationTemplate {
  id: string;
  name: string;
  slug: string;
  description: string;
  long_description: string;
  category: TemplateCategory;
  difficulty: TemplateDifficulty;
  tags: string[];
  icon: string;
  color: string;
  trigger_type: string;
  steps: AutomationStep[];
  required_integrations: string[];
  required_credentials: string[];
  estimated_setup_minutes: number;
  installs: number;
  rating: number;
  is_featured: boolean;
  is_active: boolean;
  author: string;
  version: string;
  created_at: string;
  updated_at: string;
}

export interface InstalledTemplate {
  id: string;
  template_id: string;
  workflow_id: string | null;
  config_overrides: Record<string, unknown>;
  status: 'installed' | 'configured' | 'running' | 'paused' | 'error';
  installed_at: string;
  installed_by: string | null;
}

/* ------------------------------------------------------------------ */
/*  CRUD Operations                                                    */
/* ------------------------------------------------------------------ */

export async function listTemplates(filters?: {
  category?: TemplateCategory;
  difficulty?: TemplateDifficulty;
  tag?: string;
  featured?: boolean;
  search?: string;
}): Promise<AutomationTemplate[]> {
  let query = supabaseExternal
    .from('automation_templates')
    .select('*')
    .eq('is_active', true)
    .order('installs', { ascending: false });

  if (filters?.category) query = query.eq('category', filters.category);
  if (filters?.difficulty) query = query.eq('difficulty', filters.difficulty);
  if (filters?.tag) query = query.contains('tags', [filters.tag]);
  if (filters?.featured) query = query.eq('is_featured', true);
  if (filters?.search) query = query.ilike('name', `%${filters.search}%`);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as unknown as AutomationTemplate[];
}

export async function getTemplate(id: string): Promise<AutomationTemplate | null> {
  const { data, error } = await supabaseExternal
    .from('automation_templates')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as AutomationTemplate | null;
}

export async function getTemplateBySlug(slug: string): Promise<AutomationTemplate | null> {
  const { data, error } = await supabaseExternal
    .from('automation_templates')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as AutomationTemplate | null;
}

export async function installTemplate(
  templateId: string,
  configOverrides?: Record<string, unknown>,
): Promise<InstalledTemplate> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData?.user?.id ?? null;

  const { data, error } = await supabaseExternal
    .from('installed_templates')
    .insert({
      template_id: templateId,
      config_overrides: asJson(configOverrides ?? {}),
      status: 'installed',
      installed_by: userId,
    })
    .select()
    .single();
  if (error) throw error;

  await rpcCall('increment_template_installs', { template_uuid: templateId });

  return data as unknown as InstalledTemplate;
}

export interface InstalacaoResultado {
  instalacao: InstalledTemplate;
  workflow_id: string;
}

/**
 * Instala o template de catalogo (linha de `automation_templates`) criando de
 * fato o workflow com as etapas dele.
 *
 * `installTemplate` da tela gravava `installed_templates` apontando para um
 * template que nao existia no catalogo (os cartoes sao `BUILTIN_TEMPLATES`,
 * que nao tem `id` no banco) e nao criava workflow nenhum: o botao dizia
 * "instalado" e nada executava. Aqui o template e materializado em
 * `automation_templates` (pelo slug, sem duplicar) e as etapas viram nos do
 * grafo do workflow que o motor le.
 */
export async function instalarReceita(
  template: Omit<AutomationTemplate, 'id' | 'installs' | 'rating' | 'created_at' | 'updated_at'>,
  templateIdExistente?: string,
): Promise<InstalacaoResultado> {
  let templateId = templateIdExistente ?? '';
  if (!templateId) {
    const { data: existente } = await supabaseExternal
      .from('automation_templates')
      .select('id')
      .eq('slug', template.slug)
      .maybeSingle();
    templateId = (existente?.id as string | undefined) ?? '';
  }
  if (!templateId) {
    const { data: criado, error: erroCriacao } = await supabaseExternal
      .from('automation_templates')
      .insert({
        name: template.name,
        slug: template.slug,
        description: template.description,
        long_description: template.long_description ?? '',
        category: template.category,
        difficulty: template.difficulty,
        tags: template.tags,
        icon: template.icon,
        color: template.color,
        trigger_type: template.trigger_type,
        steps: asJson(template.steps),
        required_integrations: template.required_integrations,
        required_credentials: template.required_credentials ?? [],
        estimated_setup_minutes: template.estimated_setup_minutes,
        is_active: true,
      })
      .select('id')
      .single();
    if (erroCriacao) throw erroCriacao;
    templateId = criado?.id as string;
  }

  const instalacao = await installTemplate(templateId);

  const { saveWorkflow } = await import('./workflowsService');
  const nodes = (template.steps ?? []).map((passo, indice) => ({
    id: `tpl-${template.slug}-${indice}`,
    type: passo.type,
    position: { x: 220 * (indice % 4), y: 160 * Math.floor(indice / 4) },
    data: {
      label: passo.name,
      service: passo.service,
      operation: passo.operation,
      config: passo.config ?? {},
      on_error: passo.on_error ?? 'stop',
    },
  }));
  const edges = nodes.slice(1).map((no, indice) => ({
    id: `e-${nodes[indice].id}-${no.id}`,
    source: nodes[indice].id,
    target: no.id,
  }));

  const workflow = await saveWorkflow({
    name: template.name,
    description: template.description,
    nodes,
    edges,
    status: 'draft',
  });

  const { error: vinculoErro } = await supabaseExternal
    .from('installed_templates')
    .update({ workflow_id: workflow.id, status: 'configured' })
    .eq('id', instalacao.id);
  if (vinculoErro) throw vinculoErro;

  return { instalacao: { ...instalacao, workflow_id: workflow.id }, workflow_id: workflow.id };
}

export async function listInstalledTemplates(): Promise<InstalledTemplate[]> {
  const { data, error } = await supabaseExternal
    .from('installed_templates')
    .select('*')
    .order('installed_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as InstalledTemplate[];
}

export async function uninstallTemplate(installId: string): Promise<void> {
  const { error } = await supabaseExternal.from('installed_templates').delete().eq('id', installId);
  if (error) throw error;
}

/* ------------------------------------------------------------------ */
/*  Built-in Templates (Promo Brindes)                                 */
/* ------------------------------------------------------------------ */

export const BUILTIN_TEMPLATES: Omit<
  AutomationTemplate,
  'id' | 'installs' | 'rating' | 'created_at' | 'updated_at'
>[] = [
  {
    name: 'Lead â†’ OrÃ§amento AutomÃ¡tico',
    slug: 'lead-to-quote',
    description:
      'Quando um lead entra pelo WhatsApp, cria oportunidade no CRM nativo e envia orÃ§amento automÃ¡tico.',
    long_description:
      'AutomaÃ§Ã£o completa do funil de vendas: captura o lead via WhatsApp, identifica o produto desejado, busca preÃ§o no catÃ¡logo, gera orÃ§amento em PDF e envia para o cliente. Cria o negÃ³cio no CRM nativo com todos os dados.',
    category: 'vendas',
    difficulty: 'intermediate',
    tags: ['whatsapp', 'crm', 'orcamento', 'lead'],
    icon: 'ðŸ’°',
    color: '#4D96FF',
    trigger_type: 'webhook:whatsapp_message',
    steps: [
      {
        order: 1,
        name: 'Receber mensagem WhatsApp',
        type: 'trigger',
        service: 'whatsapp',
        operation: 'message.received',
        config: {},
        on_error: 'stop',
      },
      {
        order: 2,
        name: 'Identificar intenÃ§Ã£o com IA',
        type: 'action',
        service: 'llm',
        operation: 'classify',
        config: {
          model: 'claude-sonnet',
          prompt: 'Classifique a mensagem como: orcamento, duvida, reclamacao, outro',
        },
        on_error: 'continue',
      },
      {
        order: 3,
        name: 'Verificar se Ã© orÃ§amento',
        type: 'condition',
        service: 'logic',
        operation: 'equals',
        config: { field: 'intent', value: 'orcamento' },
        on_error: 'stop',
      },
      {
        order: 4,
        name: 'Buscar produto no catÃ¡logo',
        type: 'action',
        service: 'supabase',
        operation: 'query',
        config: { table: 'products', match: 'name', external_data: 'produtos' },
        on_error: 'retry',
      },
      {
        order: 5,
        name: 'Criar negÃ³cio no CRM nativo',
        type: 'action',
        service: 'crm',
        operation: 'deal.create',
        config: { stage: 'NEW' },
        on_error: 'retry',
      },
      {
        order: 6,
        name: 'Enviar orÃ§amento via WhatsApp',
        type: 'notification',
        service: 'whatsapp',
        operation: 'send_message',
        config: { template: 'orcamento_v1' },
        on_error: 'retry',
      },
    ],
    required_integrations: ['whatsapp', 'crm', 'llm'],
    required_credentials: ['whatsapp_evolution', 'anthropic'],
    estimated_setup_minutes: 15,
    is_featured: true,
    is_active: true,
    author: 'Nexus AI',
    version: '1.0.0',
  },
  {
    name: 'Pedido Aprovado â†’ Compras',
    slug: 'deal-approved-to-purchase',
    description:
      'Quando o cliente aprova o orÃ§amento, cria automaticamente o pedido de compra para o setor de Compras.',
    long_description:
      'Monitora mudanÃ§as de estÃ¡gio no CRM nativo. Quando um negÃ³cio entra em "Aprovado pelo Cliente", extrai os itens, verifica estoque, seleciona fornecedores e cria o pedido de compra com notificaÃ§Ã£o ao comprador.',
    category: 'compras',
    difficulty: 'intermediate',
    tags: ['crm', 'compras', 'pedido', 'fornecedor'],
    icon: 'ðŸ“¦',
    color: '#9B59B6',
    trigger_type: 'crm:deal.stage_changed',
    steps: [
      {
        order: 1,
        name: 'NegÃ³cio atualizado no CRM nativo',
        type: 'trigger',
        service: 'crm',
        operation: 'deal.stage_changed',
        config: { stage: 'WON' },
        on_error: 'stop',
      },
      {
        order: 2,
        name: 'Buscar itens do negÃ³cio',
        type: 'action',
        service: 'crm',
        operation: 'deal.get',
        config: {},
        on_error: 'retry',
      },
      {
        order: 3,
        name: 'Verificar estoque',
        type: 'action',
        service: 'supabase',
        operation: 'query',
        config: { table: 'inventory', external_data: 'estoque' },
        on_error: 'continue',
      },
      {
        order: 4,
        name: 'Selecionar fornecedor',
        type: 'action',
        service: 'supabase',
        operation: 'query',
        config: { table: 'suppliers', order_by: 'price', external_data: 'fornecedores' },
        on_error: 'retry',
      },
      {
        order: 5,
        name: 'Criar pedido de compra',
        type: 'action',
        service: 'supabase',
        operation: 'insert',
        config: { table: 'purchase_orders', external_data: 'pedidos de compra' },
        on_error: 'stop',
      },
      {
        order: 6,
        name: 'Notificar comprador',
        type: 'notification',
        service: 'notification',
        operation: 'send',
        config: { channel: 'whatsapp', template: 'purchase_order' },
        on_error: 'continue',
      },
    ],
    required_integrations: ['crm', 'supabase'],
    required_credentials: ['supabase_project'],
    estimated_setup_minutes: 10,
    is_featured: true,
    is_active: true,
    author: 'Nexus AI',
    version: '1.0.0',
  },
  {
    name: 'Rastreamento â†’ NotificaÃ§Ã£o Cliente',
    slug: 'tracking-to-notification',
    description:
      'Monitora atualizaÃ§Ãµes de rastreamento e notifica o cliente via WhatsApp a cada mudanÃ§a de status.',
    long_description:
      'Recebe webhooks de transportadoras, cruza com pedidos no banco, e envia mensagem personalizada ao cliente informando a posiÃ§Ã£o da entrega. Alerta o time de logÃ­stica em caso de atraso.',
    category: 'logistica',
    difficulty: 'beginner',
    tags: ['logistica', 'rastreamento', 'whatsapp', 'cliente'],
    icon: 'ðŸšš',
    color: '#6BCB77',
    trigger_type: 'webhook:delivery_tracking',
    steps: [
      {
        order: 1,
        name: 'Webhook de rastreamento',
        type: 'trigger',
        service: 'webhook',
        operation: 'receive',
        config: {},
        on_error: 'stop',
      },
      {
        order: 2,
        name: 'Buscar pedido e cliente',
        type: 'action',
        service: 'supabase',
        operation: 'query',
        config: { table: 'orders', join: 'clients', external_data: 'pedidos e clientes' },
        on_error: 'retry',
      },
      {
        order: 3,
        name: 'Verificar atraso',
        type: 'condition',
        service: 'logic',
        operation: 'date_compare',
        config: { field: 'estimated_delivery', operator: 'before', value: 'now' },
        on_error: 'continue',
      },
      {
        order: 4,
        name: 'Notificar cliente',
        type: 'notification',
        service: 'whatsapp',
        operation: 'send_message',
        config: { template: 'delivery_update' },
        on_error: 'retry',
      },
    ],
    required_integrations: ['whatsapp', 'supabase'],
    required_credentials: ['whatsapp_evolution', 'supabase_project'],
    estimated_setup_minutes: 5,
    is_featured: true,
    is_active: true,
    author: 'Nexus AI',
    version: '1.0.0',
  },
  {
    name: 'Briefing Arte â†’ AprovaÃ§Ã£o',
    slug: 'art-briefing-to-approval',
    description:
      'Recebe briefing do comercial, cria tarefa para o time de Arte, e gerencia o ciclo de aprovaÃ§Ã£o com o cliente.',
    long_description:
      'Fluxo completo: recebe briefing via formulÃ¡rio, cria o negÃ³cio de arte no CRM nativo, notifica o designer, envia link de preview ao cliente e gerencia aprovaÃ§Ã£o/rejeiÃ§Ã£o.',
    category: 'arte',
    difficulty: 'intermediate',
    tags: ['arte', 'briefing', 'aprovacao', 'crm'],
    icon: 'ðŸŽ¨',
    color: '#E67E22',
    trigger_type: 'webhook:form_submission',
    steps: [
      {
        order: 1,
        name: 'FormulÃ¡rio de briefing',
        type: 'trigger',
        service: 'webhook',
        operation: 'form_received',
        config: {},
        on_error: 'stop',
      },
      {
        order: 2,
        name: 'Criar negÃ³cio de arte no CRM nativo',
        type: 'action',
        service: 'crm',
        operation: 'deal.create',
        config: { pipeline: 'arte', responsible: 'designer', priority: 'high' },
        on_error: 'retry',
      },
      {
        order: 3,
        name: 'Notificar designer',
        type: 'notification',
        service: 'notification',
        operation: 'send',
        config: { channel: 'in_app' },
        on_error: 'continue',
      },
      {
        order: 4,
        name: 'Aguardar conclusÃ£o',
        type: 'delay',
        service: 'scheduler',
        operation: 'wait_for_event',
        config: { event: 'task.completed', timeout: '48h' },
        on_error: 'continue',
      },
      {
        order: 5,
        name: 'Enviar para aprovaÃ§Ã£o do cliente',
        type: 'notification',
        service: 'whatsapp',
        operation: 'send_message',
        config: { template: 'art_approval' },
        on_error: 'retry',
      },
    ],
    required_integrations: ['crm', 'whatsapp'],
    required_credentials: ['whatsapp_evolution'],
    estimated_setup_minutes: 12,
    is_featured: false,
    is_active: true,
    author: 'Nexus AI',
    version: '1.0.0',
  },
  {
    name: 'Fechamento Financeiro DiÃ¡rio',
    slug: 'daily-financial-close',
    description:
      'Todo dia Ã s 18h, consolida contas a pagar/receber, calcula fluxo de caixa e envia relatÃ³rio.',
    long_description:
      'AutomaÃ§Ã£o financeira: roda query no banco de dados para consolidar movimentaÃ§Ãµes do dia, calcula saldo, identifica faturas vencidas, gera relatÃ³rio resumido e envia para o diretor financeiro.',
    category: 'financeiro',
    difficulty: 'advanced',
    tags: ['financeiro', 'relatorio', 'diario', 'fluxo-caixa'],
    icon: 'ðŸ’°',
    color: '#FFD93D',
    trigger_type: 'cron:0 18 * * 1-5',
    steps: [
      {
        order: 1,
        name: 'Trigger diÃ¡rio 18h (Seg-Sex)',
        type: 'trigger',
        service: 'scheduler',
        operation: 'cron',
        config: { expression: '0 18 * * 1-5' },
        on_error: 'stop',
      },
      {
        order: 2,
        name: 'Consultar contas a pagar',
        type: 'action',
        service: 'supabase',
        operation: 'query',
        config: { table: 'accounts_payable', filter: 'today', external_data: 'contas a pagar' },
        on_error: 'retry',
      },
      {
        order: 3,
        name: 'Consultar contas a receber',
        type: 'action',
        service: 'supabase',
        operation: 'query',
        config: { table: 'accounts_receivable', filter: 'today', external_data: 'contas a receber' },
        on_error: 'retry',
      },
      {
        order: 4,
        name: 'Calcular fluxo de caixa',
        type: 'action',
        service: 'logic',
        operation: 'calculate',
        config: { formula: 'receivable - payable' },
        on_error: 'stop',
      },
      {
        order: 5,
        name: 'Gerar relatÃ³rio com IA',
        type: 'action',
        service: 'llm',
        operation: 'generate',
        config: { model: 'claude-sonnet', template: 'financial_report' },
        on_error: 'retry',
      },
      {
        order: 6,
        name: 'Enviar relatÃ³rio',
        type: 'notification',
        service: 'notification',
        operation: 'send',
        config: { channels: ['email', 'slack'] },
        on_error: 'retry',
      },
    ],
    required_integrations: ['supabase', 'llm', 'email'],
    required_credentials: ['supabase_project', 'anthropic', 'smtp_email'],
    estimated_setup_minutes: 20,
    is_featured: true,
    is_active: true,
    author: 'Nexus AI',
    version: '1.0.0',
  },
  {
    name: 'Monitoramento de SaÃºde dos Agentes',
    slug: 'agent-health-monitor',
    description:
      'Monitora a cada 5 minutos os agentes ativos, verifica erros, latÃªncia, e alerta se algo estiver fora do normal.',
    long_description:
      'Health check automatizado: verifica status de cada agente ativo, mede tempo de resposta, detecta erros consecutivos, e envia alerta quando um agente precisa de atenÃ§Ã£o.',
    category: 'monitoramento',
    difficulty: 'beginner',
    tags: ['monitoramento', 'health-check', 'agentes', 'alerta'],
    icon: 'ðŸ¥',
    color: '#FF6B6B',
    trigger_type: 'cron:*/5 * * * *',
    steps: [
      {
        order: 1,
        name: 'Trigger a cada 5 min',
        type: 'trigger',
        service: 'scheduler',
        operation: 'cron',
        config: { expression: '*/5 * * * *' },
        on_error: 'stop',
      },
      {
        order: 2,
        name: 'Listar agentes ativos',
        type: 'action',
        service: 'supabase',
        operation: 'query',
        config: { table: 'agents', filter: 'status=active' },
        on_error: 'retry',
      },
      {
        order: 3,
        name: 'Verificar saÃºde de cada um',
        type: 'loop',
        service: 'logic',
        operation: 'foreach',
        config: { check: 'health_endpoint' },
        on_error: 'continue',
      },
      {
        order: 4,
        name: 'Detectar anomalias',
        type: 'condition',
        service: 'logic',
        operation: 'threshold',
        config: { error_rate: 0.1, latency_ms: 5000 },
        on_error: 'continue',
      },
      {
        order: 5,
        name: 'Alertar equipe',
        type: 'notification',
        service: 'notification',
        operation: 'send',
        config: { channel: 'slack', priority: 'urgent' },
        on_error: 'retry',
      },
    ],
    required_integrations: ['supabase', 'slack'],
    required_credentials: ['supabase_project'],
    estimated_setup_minutes: 5,
    is_featured: false,
    is_active: true,
    author: 'Nexus AI',
    version: '1.0.0',
  },
];

/* ------------------------------------------------------------------ */
/*  Stats                                                              */
/* ------------------------------------------------------------------ */

export async function getTemplateStats(): Promise<{
  total_templates: number;
  total_installs: number;
  by_category: Record<TemplateCategory, number>;
  most_installed: Array<{ name: string; installs: number }>;
  avg_setup_minutes: number;
}> {
  const templates = await listTemplates();
  const byCategory = {} as Record<TemplateCategory, number>;
  let totalInstalls = 0;
  let totalSetup = 0;

  for (const t of templates) {
    byCategory[t.category] = (byCategory[t.category] ?? 0) + 1;
    totalInstalls += t.installs;
    totalSetup += t.estimated_setup_minutes;
  }

  const mostInstalled = [...templates]
    .sort((a, b) => b.installs - a.installs)
    .slice(0, 5)
    .map((t) => ({ name: t.name, installs: t.installs }));

  return {
    total_templates: templates.length,
    total_installs: totalInstalls,
    by_category: byCategory,
    most_installed: mostInstalled,
    avg_setup_minutes: templates.length > 0 ? totalSetup / templates.length : 0,
  };
}
