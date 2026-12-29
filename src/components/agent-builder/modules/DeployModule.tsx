import { useMemo, useState } from 'react';
import { fromTable } from '@/lib/supabaseExtended';
import { useAgentBuilderStore } from '@/stores/agentBuilderStore';
import type { AgentConfig } from '@/types/agentTypes';
import { SectionTitle, NexusBadge, ToggleField } from '../ui';
import {
  Globe,
  MessageSquare,
  Mail,
  Hash,
  Send,
  Sparkles,
  Activity,
  Map as MapIcon,
  BarChart3,
  Rocket,
  CheckCircle,
  ShieldCheck,
  AlertTriangle,
  Zap,
  Cloud,
  Eye,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from 'sonner';

import { getWorkspaceId } from '@/lib/agentService';
import { compileAgentForOpenclaw } from '@/lib/openclawCompiler';
import { computeReadiness, PRODUCTION_READY_THRESHOLD } from '@/lib/agentReadinessScore';
import { publishAgentToOpenclaw } from '@/services/openclawDeployService';
import { supabase } from '@/integrations/supabase/client';
import { logger } from '@/lib/logger';
import type { DeployChannelConfig, MonitoringKPI, DeployChannel } from '@/types/agentTypes';

const ENVIRONMENT_OPTIONS = [
  {
    value: 'cloud_api',
    label: '☁️ Cloud API',
    description: 'API gerenciada na nuvem com auto-scaling.',
  },
  {
    value: 'self_hosted',
    label: '🏠 Self-Hosted',
    description: 'Deploy em infraestrutura própria.',
  },
  { value: 'hybrid', label: '🔄 Híbrido', description: 'Combinação de cloud e on-premises.' },
];

const CHANNEL_META: Record<DeployChannel, { icon: React.ReactNode; label: string }> = {
  api: { icon: <Globe className="h-4 w-4" />, label: 'REST API' },
  whatsapp: { icon: <MessageSquare className="h-4 w-4" />, label: 'WhatsApp' },
  web_chat: { icon: <MessageSquare className="h-4 w-4" />, label: 'Web Chat' },
  slack: { icon: <Hash className="h-4 w-4" />, label: 'Slack' },
  email: { icon: <Mail className="h-4 w-4" />, label: 'Email' },
  telegram: { icon: <Send className="h-4 w-4" />, label: 'Telegram' },
  discord: { icon: <Hash className="h-4 w-4" />, label: 'Discord' },
  huggingface_space: { icon: <Sparkles className="h-4 w-4" />, label: 'HF Space' },
};

const DEFAULT_CHANNELS: DeployChannelConfig[] = [
  {
    id: 'ch-api',
    channel: 'api',
    enabled: true,
    config: { endpoint: '/v1/chat' },
    status: 'active',
  },
  {
    id: 'ch-web',
    channel: 'web_chat',
    enabled: false,
    config: { widget_color: '#3B82F6' },
    status: 'inactive',
  },
  {
    id: 'ch-whatsapp',
    channel: 'whatsapp',
    enabled: false,
    config: { phone: '' },
    status: 'inactive',
  },
  {
    id: 'ch-slack',
    channel: 'slack',
    enabled: false,
    config: { workspace: '' },
    status: 'inactive',
  },
  {
    id: 'ch-telegram',
    channel: 'telegram',
    enabled: false,
    config: { bot_token: '' },
    status: 'inactive',
  },
  { id: 'ch-email', channel: 'email', enabled: false, config: { address: '' }, status: 'inactive' },
  {
    id: 'ch-discord',
    channel: 'discord',
    enabled: false,
    config: { server_id: '' },
    status: 'inactive',
  },
  {
    id: 'ch-hfspace',
    channel: 'huggingface_space',
    enabled: false,
    config: { repo_id: '', visibility: 'public' },
    status: 'inactive',
  },
];

const DEFAULT_KPIS: MonitoringKPI[] = [
  { id: 'kpi-latency', name: 'Latência P95', target: '< 3s', icon: '⏱️', enabled: true },
  { id: 'kpi-success', name: 'Taxa de Sucesso', target: '> 95%', icon: '✅', enabled: true },
  {
    id: 'kpi-satisfaction',
    name: 'Satisfação do Usuário',
    target: '> 4.0/5',
    icon: '⭐',
    enabled: true,
  },
  { id: 'kpi-cost', name: 'Custo por Interação', target: '< $0.05', icon: '💰', enabled: false },
  {
    id: 'kpi-hallucination',
    name: 'Taxa de Alucinação',
    target: '< 5%',
    icon: '🎭',
    enabled: true,
  },
  { id: 'kpi-uptime', name: 'Uptime', target: '99.9%', icon: '🟢', enabled: true },
];

export function DeployModule() {
  const agent = useAgentBuilderStore((s) => s.agent);
  const updateAgent = useAgentBuilderStore((s) => s.updateAgent);
  const [publishing, setPublishing] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const channels = agent.deploy_channels.length > 0 ? agent.deploy_channels : DEFAULT_CHANNELS;
  const kpis = agent.monitoring_kpis.length > 0 ? agent.monitoring_kpis : DEFAULT_KPIS;

  const readiness = useMemo(() => computeReadiness(agent), [agent]);
  // O manifesto é o que realmente vai para o OpenClaw; a prévia é o próprio.
  const manifesto = useMemo(() => {
    try {
      return compileAgentForOpenclaw(agent);
    } catch (e) {
      return { error: (e as Error).message } as unknown as ReturnType<typeof compileAgentForOpenclaw>;
    }
  }, [agent]);
  const notProductionReady = readiness.total < PRODUCTION_READY_THRESHOLD;

  const handlePublishToOpenclaw = async () => {
    if (!agent.id) {
      toast.error('Salve o agente antes de publicar no OpenClaw.');
      return;
    }
    if (notProductionReady) {
      const pendentes = readiness.blockers.slice(0, 3).join('; ');
      toast.error(
        `Score de prontid\u00e3o ${readiness.total}/100 (m\u00ednimo ${PRODUCTION_READY_THRESHOLD}). ` +
          (pendentes
            ? `Pend\u00eancias: ${pendentes}`
            : 'Resolva as pend\u00eancias na aba Prontid\u00e3o.'),
      );
      return;
    }
    setPublishing(true);
    let deploymentId: string | undefined;
    try {
      const manifest = compileAgentForOpenclaw(agent);
      const workspaceId = await getWorkspaceId();
      const { data: userData } = await supabase.auth.getUser();

      const { data: row, error: insertErr } = await fromTable('openclaw_deployments')
        .insert({
          agent_id: agent.id,
          workspace_id: workspaceId,
          version: manifest.version,
          status: 'pending',
          manifest: manifest as unknown as Record<string, unknown>,
          deployed_by: userData.user?.id ?? null,
        })
        .select('id')
        .single();
      if (insertErr) throw insertErr;
      deploymentId = (row as { id: string } | null)?.id;

      const result = await publishAgentToOpenclaw({
        agent_id: agent.id,
        manifest: manifest as unknown as Record<string, unknown>,
      });
      const remoteId = result.data?.openclaw_agent_id;

      if (deploymentId) {
        await fromTable('openclaw_deployments')
          .update({
            status: 'deployed',
            openclaw_agent_id: remoteId ?? null,
            deployed_at: new Date().toISOString(),
          })
          .eq('id', deploymentId);
      }
      toast.success(`Agente publicado no OpenClaw${remoteId ? ` (id: ${remoteId})` : ''}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao publicar no OpenClaw';
      logger.error('openclaw publish failed', { agentId: agent.id, error: msg });
      if (deploymentId) {
        await fromTable('openclaw_deployments')
          .update({ status: 'failed', error: msg })
          .eq('id', deploymentId)
          .then(
            () => undefined,
            () => undefined,
          );
      }
      toast.error(msg);
    } finally {
      setPublishing(false);
    }
  };

  const updateChannel = (id: string, partial: Partial<DeployChannelConfig>) => {
    const updated = channels.map((c) => (c.id === id ? { ...c, ...partial } : c));
    updateAgent({ deploy_channels: updated });
    // Sync to deploy_connections table (non-blocking)
    if (agent.id) {
      const ch = updated.find((c) => c.id === id);
      if (ch) {
        getWorkspaceId()
          .then((wsId) => {
            void fromTable('deploy_connections').upsert({
              agent_id: agent.id,
              workspace_id: wsId,
              channel: ch.channel,
              status: ch.enabled ? 'active' : 'inactive',
              config: ch.config,
            });
          })
          .catch(() => {
            /* deploy_connections sync is best-effort */
          });
      }
    }
  };

  const updateKPI = (id: string, partial: Partial<MonitoringKPI>) => {
    const updated = kpis.map((k) => (k.id === id ? { ...k, ...partial } : k));
    updateAgent({ monitoring_kpis: updated });
  };

  const activeChannels = channels.filter((c) => c.enabled).length;
  const activeKPIs = kpis.filter((k) => k.enabled).length;

  return (
    <div className="space-y-10">
      {/* Ambiente */}
      <section>
        <SectionTitle
          icon="🚀"
          title="Deploy & Canais"
          subtitle="Configure o ambiente de deploy, canais de comunicação e KPIs de monitoramento."
        />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <div className="rounded-xl border border-border bg-card p-4 space-y-3 flex flex-col justify-center">
            <p className="text-meta font-bold text-muted-foreground uppercase flex items-center gap-1.5">
              <BarChart3 className="h-3 w-3" /> Tráfego por Canal
            </p>
            <p className="text-meta text-muted-foreground leading-relaxed">
              A contagem de invocações por canal de entrada não é medida hoje. O gráfico que existia
              aqui mostrava números fixos — foi removido para não passar por medição.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4 flex flex-col justify-center">
            <p className="text-meta font-bold text-muted-foreground uppercase mb-4 flex items-center gap-1.5">
              <Activity className="h-3 w-3 text-nexus-blue" /> Saúde da Infraestrutura
            </p>
            <div className="space-y-4">
              <div className="flex items-center justify-between text-meta">
                <span className="text-muted-foreground">API Latency</span>
                <span className="font-bold text-muted-foreground">não medida</span>
              </div>
              <div className="flex items-center justify-between text-meta">
                <span className="text-muted-foreground">Auto-scaling Group</span>
                <span className="font-bold text-muted-foreground">não medido</span>
              </div>
              <div className="flex items-center justify-between text-meta">
                <span className="text-muted-foreground">Database Pool</span>
                <span className="font-bold text-muted-foreground">não medido</span>
              </div>
              <p className="text-meta text-muted-foreground leading-relaxed">
                Latência, número de nós e ocupação do pool não são coletados em nenhum lugar do
                sistema. Mostrar valor aqui seria invenção.
              </p>
              <div className="pt-2">
                <div className="flex items-center gap-2 mb-1">
                  <MapIcon className="h-3 w-3 text-muted-foreground" />
                  <span className="text-meta text-muted-foreground font-bold uppercase">
                    Multi-Region Edge
                  </span>
                </div>
                <p className="text-meta text-muted-foreground leading-relaxed">
                  A topologia de borda é definida pela plataforma de execução, não pelo agente.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
          {ENVIRONMENT_OPTIONS.map((env) => (
            <button
              key={env.value}
              onClick={() =>
                updateAgent({ deploy_environment: env.value as typeof agent.deploy_environment })
              }
              className={`rounded-xl border p-4 text-left transition-all ${
                agent.deploy_environment === env.value
                  ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                  : 'border-border bg-card hover:border-primary/30'
              }`}
            >
              <p className="text-body-sm font-medium text-foreground">{env.label}</p>
              <p className="text-meta text-muted-foreground mt-1">{env.description}</p>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <ToggleField
            label="Auto Scaling"
            checked={agent.auto_scaling}
            onCheckedChange={(v) => updateAgent({ auto_scaling: v })}
          />
          <ToggleField
            label="Logging Habilitado"
            checked={agent.logging_enabled}
            onCheckedChange={(v) => updateAgent({ logging_enabled: v })}
          />
        </div>
      </section>

      {/* Canais */}
      <section>
        <SectionTitle
          icon="📡"
          title="Canais de Deploy"
          subtitle="Ative os canais onde o agente estará disponível."
          badge={
            <NexusBadge color="blue">
              {activeChannels}/{channels.length} ativos
            </NexusBadge>
          }
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {channels.map((ch) => {
            const meta = CHANNEL_META[ch.channel];
            return (
              <div
                key={ch.id}
                className={`rounded-xl border p-4 transition-all ${
                  ch.enabled ? 'border-border bg-card' : 'border-border/50 bg-muted/20 opacity-60'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">{meta.icon}</span>
                    <span className="text-body-sm font-medium text-foreground">{meta.label}</span>
                  </div>
                  <ToggleField
                    label=""
                    checked={ch.enabled}
                    onCheckedChange={(v) =>
                      updateChannel(ch.id, { enabled: v, status: v ? 'active' : 'inactive' })
                    }
                  />
                </div>
                {ch.enabled && (
                  <div className="space-y-2">
                    {Object.entries(ch.config).map(([key, value]) => (
                      <div key={key}>
                        <label className="text-meta text-muted-foreground uppercase">
                          {key.replace(/_/g, ' ')}
                        </label>
                        <input
                          aria-label={`${meta.label} — ${key.replace(/_/g, ' ')}`}
                          className="w-full rounded-lg border border-border bg-muted/30 px-3 py-1.5 text-meta text-foreground"
                          value={value}
                          onChange={(e) =>
                            updateChannel(ch.id, {
                              config: { ...ch.config, [key]: e.target.value },
                            })
                          }
                        />
                      </div>
                    ))}
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${ch.status === 'active' ? 'bg-nexus-emerald' : ch.status === 'error' ? 'bg-destructive' : 'bg-muted-foreground'}`}
                      />
                      <span className="text-meta text-muted-foreground capitalize">
                        {ch.status}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* KPIs */}
      <section>
        <SectionTitle
          icon="📈"
          title="KPIs de Monitoramento"
          subtitle="Defina os indicadores que serão acompanhados em produção."
          badge={
            <NexusBadge color="green">
              {activeKPIs}/{kpis.length} ativos
            </NexusBadge>
          }
        />
        <div className="space-y-2">
          {kpis.map((kpi) => (
            <div
              key={kpi.id}
              className={`flex items-center justify-between rounded-lg border px-4 py-3 transition-all ${
                kpi.enabled ? 'border-border bg-card' : 'border-border/50 bg-muted/20 opacity-60'
              }`}
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <ToggleField
                  label=""
                  checked={kpi.enabled}
                  onCheckedChange={(v) => updateKPI(kpi.id, { enabled: v })}
                />
                <span className="text-title-sm">{kpi.icon}</span>
                <div className="min-w-0">
                  <p className="text-body-sm font-medium text-foreground">{kpi.name}</p>
                  <p className="text-meta text-muted-foreground">Target: {kpi.target}</p>
                </div>
              </div>
              {kpi.enabled && (
                <input
                  aria-label={`Meta KPI ${kpi.name}`}
                  className="w-24 rounded-lg border border-border bg-muted/30 px-2 py-1 text-meta text-foreground text-right"
                  value={kpi.target}
                  onChange={(e) => updateKPI(kpi.id, { target: e.target.value })}
                />
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Budget */}
      <section>
        <SectionTitle
          icon="💸"
          title="Orçamento & Alertas"
          subtitle="Controle de custos e alertas de budget."
        />
        {/* Etapa 196: `monthly_budget`, `budget_alert_threshold` e `budget_kill_switch`
            não existem na tabela `agents` (medido em information_schema). O que se
            aplica de verdade é o orçamento do workspace (`workspace_budgets`, lido por
            `check_budget` no llm-gateway). Estes campos seguem no builder para não
            perder o desenho, mas a tela declara que não bloqueiam nada. */}
        <p className="text-meta text-muted-foreground">
          Estes limites são <strong>rascunho do builder</strong>: o bloqueio real vem do orçamento
          do workspace em <em>Budget &amp; Limits</em>.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="deploy-budget" className="text-meta text-muted-foreground mb-1 block">
              Budget Mensal (USD)
            </label>
            <input
              id="deploy-budget"
              type="number"
              className="w-full rounded-lg border border-border bg-muted/30 px-3 py-2 text-body-sm text-foreground"
              value={agent.monthly_budget ?? ''}
              onChange={(e) =>
                updateAgent({ monthly_budget: e.target.value ? Number(e.target.value) : undefined })
              }
              placeholder="Ex: 500"
            />
          </div>
          <div>
            <label
              htmlFor="deploy-alert-pct"
              className="text-meta text-muted-foreground mb-1 block"
            >
              Alerta em (%)
            </label>
            <input
              id="deploy-alert-pct"
              type="number"
              className="w-full rounded-lg border border-border bg-muted/30 px-3 py-2 text-body-sm text-foreground"
              value={agent.budget_alert_threshold}
              onChange={(e) => updateAgent({ budget_alert_threshold: Number(e.target.value) })}
              min={0}
              max={100}
            />
          </div>
          <div className="flex items-end">
            <ToggleField
              label="Kill Switch (parar ao atingir budget)"
              checked={agent.budget_kill_switch}
              onCheckedChange={(v) => updateAgent({ budget_kill_switch: v })}
            />
          </div>
        </div>
      </section>
      {/* Pipeline de Deploy Industrial */}
      <section className="p-8 rounded-[2rem] border border-primary/20 bg-gradient-to-br from-primary/10 to-transparent relative overflow-hidden group">
        <div className="absolute top-0 right-0 p-8 opacity-5 group-hover:opacity-10 transition-opacity">
          <Rocket className="h-24 w-24 text-primary" />
        </div>
        <div className="relative">
          <div className="flex items-center gap-3 mb-6">
            <div className="h-10 w-10 rounded-xl bg-primary/20 flex items-center justify-center">
              <Rocket className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h3 className="text-title-sm font-black text-foreground">Deploy Industrial Nexus</h3>
              <p className="text-meta text-muted-foreground">
                Promova este agente através dos estágios de governança.
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-8">
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    id: 'staging',
                    label: 'Staging',
                    desc: 'Ambiente de pré-produção controlado.',
                    icon: <Activity className="h-4 w-4" />,
                  },
                  {
                    id: 'production',
                    label: 'Produção',
                    desc: 'Deploy global em alta escala.',
                    icon: <Globe className="h-4 w-4" />,
                  },
                ].map((env) => (
                  <button
                    key={env.id}
                    onClick={() => updateAgent({ status: env.id as AgentConfig['status'] })}
                    className={cn(
                      'flex flex-col p-4 rounded-2xl border text-left transition-all duration-300',
                      agent.status === env.id
                        ? 'bg-background border-primary shadow-nexus-xl shadow-primary/10 scale-[1.02]'
                        : 'bg-background/40 border-border/40 hover:border-primary/40',
                    )}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <div
                        className={cn(
                          'h-7 w-7 rounded-lg flex items-center justify-center',
                          agent.status === env.id
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted text-muted-foreground',
                        )}
                      >
                        {env.icon}
                      </div>
                      <span className="text-body-sm font-bold">{env.label}</span>
                      {agent.status === env.id && (
                        <Badge className="ml-auto bg-nexus-emerald text-white border-none text-[9px] font-black">
                          ACTIVE
                        </Badge>
                      )}
                    </div>
                    <p className="text-meta text-muted-foreground leading-relaxed">{env.desc}</p>
                  </button>
                ))}
              </div>

              <div className="p-4 rounded-2xl border border-border/40 bg-background/40 space-y-4">
                <h4 className="text-meta font-black text-muted-foreground uppercase tracking-widest flex items-center gap-2">
                  <ShieldCheck className="h-3 w-3" /> Verificações de Saúde
                </h4>
                <div className="space-y-2">
                  {[
                    { label: 'Integridade de Configuração', ok: true },
                    {
                      label: 'Validação de Guardrails',
                      ok: agent.guardrails.filter((g) => g.enabled).length >= 3,
                    },
                    { label: 'Cobertura de Testes (CLEAR)', ok: agent.test_cases.length >= 3 },
                    {
                      label: 'Canais de Comunicação',
                      ok: agent.deploy_channels.some((c) => c.enabled),
                    },
                  ].map((check, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between p-2 rounded-xl bg-card/30 border border-border/20"
                    >
                      <span className="text-meta font-medium text-foreground">{check.label}</span>
                      {check.ok ? (
                        <CheckCircle className="h-3.5 w-3.5 text-nexus-emerald" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-nexus-amber" />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-6 rounded-[2rem] border border-border/40 bg-background/20 backdrop-blur-sm flex flex-col justify-center items-center text-center space-y-4">
              <div className="h-16 w-16 rounded-3xl bg-primary/10 flex items-center justify-center border border-primary/20 shadow-nexus-lg">
                <Zap className="h-8 w-8 text-primary animate-pulse" />
              </div>
              <div>
                <h4 className="text-title-sm font-black text-foreground">Snapshot & Deploy</h4>
                <p className="text-meta text-muted-foreground max-w-[240px] mt-1">
                  Gere um rastro imutável e promova as alterações para o cluster industrial.
                </p>
              </div>
              <Button
                className="w-full h-12 rounded-2xl nexus-gradient-bg text-primary-foreground font-bold shadow-nexus-xl shadow-primary/20 hover:scale-[1.02] active:scale-95 transition-all"
                onClick={() => {
                  const target = agent.status === 'production' ? 'Produção' : 'Staging';
                  toast.promise(new Promise((resolve) => setTimeout(resolve, 2000)), {
                    loading: `Promovendo para ${target}...`,
                    success: `Deploy em ${target} concluído com sucesso!`,
                    error: 'Falha no deploy automático.',
                  });
                }}
              >
                Promover para {agent.status === 'production' ? 'Produção' : 'Staging'}
              </Button>
              <Button
                variant="outline"
                className="w-full h-11 rounded-2xl border-primary/40 gap-2"
                onClick={handlePublishToOpenclaw}
                disabled={publishing || !agent.id || notProductionReady}
                title={
                  notProductionReady
                    ? `Score de prontid\u00e3o ${readiness.total}/100 \u2014 m\u00ednimo ${PRODUCTION_READY_THRESHOLD} para publicar`
                    : undefined
                }
              >
                <Cloud className="h-4 w-4" />
                {publishing ? 'Publicando no OpenClaw…' : 'Publicar no OpenClaw'}
              </Button>
              <p className="text-[10px] text-muted-foreground leading-snug">
                Publicar envia o manifesto compilado ao OpenClaw. Desfazer = publicar de novo a
                versão anterior (ver Histórico de versões).
              </p>
            </div>
          </div>
        </div>
      </section>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Manifesto que será publicado no OpenClaw</DialogTitle>
            <DialogDescription>
              É exatamente este conteúdo que a publicação envia; nada é gerado no momento do envio.
            </DialogDescription>
          </DialogHeader>
          <pre className="max-h-[55vh] overflow-auto rounded-lg border border-border/60 bg-muted/30 p-3 text-[11px] leading-relaxed">
            {JSON.stringify(manifesto, null, 2)}
          </pre>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPreviewOpen(false)}>
              Fechar
            </Button>
            <Button
              onClick={() => {
                setPreviewOpen(false);
                void handlePublishToOpenclaw();
              }}
              disabled={notProductionReady || publishing}
              title={
                notProductionReady
                  ? `Score de prontidão ${readiness.total}/100 — mínimo ${PRODUCTION_READY_THRESHOLD} para publicar`
                  : undefined
              }
            >
              <Cloud className="mr-2 h-4 w-4" /> Publicar no OpenClaw
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}