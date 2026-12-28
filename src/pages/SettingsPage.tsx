import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Palette,
  Globe,
  Bell,
  Key,
  Save,
  Server,
  Share2,
  Database,
  Activity,
  Radio,
  Cpu,
  ShieldCheck,
  Shield,
  Loader2,
} from 'lucide-react';
import { MCPServerManager } from '@/components/integrations/MCPServerManager';
import { MCPServersPanel } from '@/components/settings/MCPServersPanel';
import { MigracaoCrmLegado } from '@/components/integrations/MigracaoCrmLegado';
import { toast } from 'sonner';
import {
  ESCOPO_NOTIFICACOES,
  PADRAO_NOTIFICACOES,
  lerNotificacoes,
  normalizarNotificacoes,
  notificarMudanca,
  type ChaveNotificacao,
} from '@/lib/notifications/preferencias';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { getWorkspace, renameWorkspace } from '@/services/settingsService';
import { getUsoDiario } from '@/services/billingService';
import { useI18n } from '@/hooks/useI18n';
import { normalizarLocale } from '@/i18n/I18nProvider';
import type { Locale } from '@/i18n/translations';
import { getWorkspaceId } from '@/lib/agentService';
import { useTheme } from 'next-themes';
import { EnvironmentsManager } from '@/components/settings/EnvironmentsManager';
import { ApiKeysTab } from '@/components/settings/ApiKeysTab';
import { HuggingFaceTab } from '@/components/settings/HuggingFaceTab';
import { Badge } from '@/components/ui/badge';
import { saveUserFilters } from '@/services/userFilterPreferencesService';

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { theme, setTheme } = useTheme();
  const [notifications, setNotifications] = useState<Record<ChaveNotificacao, boolean>>({
    ...PADRAO_NOTIFICACOES,
  });
  const [savingNotifications, setSavingNotifications] = useState(false);
  // `null` = campo não editado: mostra o nome gravado no workspace.
  const [orgName, setOrgName] = useState<string | null>(null);
  const { locale: idiomaAplicado, setLocale: aplicarIdioma } = useI18n();
  // `null` = não editado: acompanha o idioma aplicado (a barra lateral também o troca).
  const [locale, setLocale] = useState<Locale | null>(null);
  const fusoDoNavegador = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [savingGeneral, setSavingGeneral] = useState(false);
  const [notificacoesIlegiveis, setNotificacoesIlegiveis] = useState(false);
  const navigate = useNavigate();

  // A matriz vivia so no useState: o botao exibia "atualizada" e nada era
  // gravado. Agora le e grava em user_filter_preferences (escopo proprio).
  useEffect(() => {
    let cancelled = false;
    lerNotificacoes()
      .then((saved) => {
        if (cancelled) return;
        setNotifications(saved);
      })
      .catch(() => {
        if (!cancelled) setNotificacoesIlegiveis(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveNotifications = async () => {
    // Os switches mostram o padrao, nao a escolha salva: gravar apagaria a escolha.
    if (notificacoesIlegiveis) {
      toast.error('Suas preferencias nao puderam ser lidas. Recarregue a pagina antes de salvar.');
      return;
    }
    setSavingNotifications(true);
    try {
      const ok = await saveUserFilters(ESCOPO_NOTIFICACOES, normalizarNotificacoes(notifications));
      if (ok) {
        notificarMudanca(normalizarNotificacoes(notifications));
        toast.success('Preferencias de notificacao salvas');
      } else toast.error('Nao foi possivel salvar as preferencias');
    } finally {
      setSavingNotifications(false);
    }
  };

  const handleSaveGeneral = async () => {
    const nome = orgName?.trim();
    if (nome === '') {
      toast.error('Informe o nome da organização');
      return;
    }
    setSavingGeneral(true);
    try {
      if (workspace && nome && nome !== workspace.name) {
        await renameWorkspace(workspace.id, nome);
        void queryClient.invalidateQueries({ queryKey: ['workspace_settings'] });
        void queryClient.invalidateQueries({ queryKey: ['user-workspaces'] });
      }
      if (locale) aplicarIdioma(locale);
      toast.success('Configurações aplicadas');
    } catch (e) {
      toast.error('Não foi possível salvar as configurações', {
        description: e instanceof Error ? e.message : undefined,
      });
    } finally {
      setSavingGeneral(false);
    }
  };

  const handleResetGeneral = () => {
    setOrgName(null);
    setLocale(null);
    toast.success('Alteracoes descartadas');
  };

  const { data: workspace, isError: workspaceIlegivel } = useQuery({
    queryKey: ['workspace_settings'],
    queryFn: async () => {
      const wsId = await getWorkspaceId();
      return getWorkspace(wsId);
    },
  });

  // Pelo id ativo, não por `workspace.id`: a RLS só entrega a linha de `workspaces` ao dono.
  const uso = useQuery({
    queryKey: ['settings_uso_tokens'],
    queryFn: async () => getUsoDiario(await getWorkspaceId(), 30),
  });
  const tokens30d = uso.data?.linhas.reduce((soma, l) => soma + l.total_tokens, 0);
  const textoTokens =
    uso.isError || (uso.data && uso.data.disponibilidade !== 'ok')
      ? 'Indisponível'
      : tokens30d === undefined
        ? 'Carregando…'
        : tokens30d.toLocaleString('pt-BR');
  const plano = typeof workspace?.plan === 'string' ? workspace.plan : null;
  const nomePlano = plano ? plano.charAt(0).toUpperCase() + plano.slice(1) : null;

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-10 max-w-[1440px] mx-auto animate-page-enter">
      {/* Header Elevated 10/10 */}
      <div className="bg-gradient-to-br from-card to-card/50 border border-border/40 p-10 rounded-[2.5rem] shadow-nexus-2xl shadow-primary/5 relative overflow-hidden group">
        <div className="absolute top-0 right-0 w-96 h-96 bg-primary/[0.04] rounded-full blur-[100px] -translate-y-1/2 translate-x-1/2 group-hover:bg-primary/[0.06] transition-colors duration-500 pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-8 relative">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-7 min-w-0">
            <div className="hidden shrink-0 sm:flex h-20 w-20 rounded-3xl bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center border border-primary/20 shadow-nexus-2xl shadow-primary/10 group-hover:scale-105 transition-transform duration-500">
              <Cpu className="h-11 w-11 text-primary animate-float" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-3">
                <h1 className="text-4xl font-heading font-black text-foreground tracking-tight sm:text-5xl">
                  Control Center
                </h1>
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 text-primary text-meta font-bold uppercase tracking-widest border border-primary/20">
                  <Radio className="h-3 w-3 animate-pulse" /> Operational
                </div>
              </div>
              <p className="text-title-sm text-muted-foreground max-w-xl font-medium leading-relaxed">
                Orquestração global do seu ecossistema neural. Gerencie o workspace, infraestrutura
                e governança de IA.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-2 text-nexus-emerald font-black text-body-sm uppercase tracking-tighter">
                <ShieldCheck className="h-4 w-4" /> Nexus Verified
              </div>
              <p className="text-meta text-muted-foreground font-bold tracking-widest uppercase">
                v1.2.0 Industrial Grade
              </p>
            </div>
          </div>
        </div>
      </div>

      <Tabs defaultValue="general" className="w-full">
        <div className="flex overflow-x-auto pb-2 scrollbar-hide">
          <TabsList className="bg-secondary/30 border border-border/50 p-1 h-auto flex-nowrap shrink-0">
            <TabsTrigger value="general" className="text-meta gap-1.5 px-3 py-2">
              <Globe className="h-3.5 w-3.5" /> Geral
            </TabsTrigger>
            <TabsTrigger value="appearance" className="text-meta gap-1.5 px-3 py-2">
              <Palette className="h-3.5 w-3.5" /> Aparência
            </TabsTrigger>
            <TabsTrigger value="apikeys" className="text-meta gap-1.5 px-3 py-2">
              <Key className="h-3.5 w-3.5" /> API Keys
            </TabsTrigger>
            <TabsTrigger value="security" className="text-meta gap-1.5 px-3 py-2">
              <Shield className="h-3.5 w-3.5" /> Segurança
            </TabsTrigger>
            <TabsTrigger value="notifications" className="text-meta gap-1.5 px-3 py-2">
              <Bell className="h-3.5 w-3.5" /> Alertas
            </TabsTrigger>
            <TabsTrigger value="environments" className="text-meta gap-1.5 px-3 py-2">
              <Activity className="h-3.5 w-3.5" /> Ciclo de Vida
            </TabsTrigger>
            <TabsTrigger value="huggingface" className="text-meta gap-1.5 px-3 py-2">
              <Database className="h-3.5 w-3.5" /> Modelos ML
            </TabsTrigger>
            <TabsTrigger value="mcp" className="text-meta gap-1.5 px-3 py-2">
              <Server className="h-3.5 w-3.5" /> MCP Servers
            </TabsTrigger>
            <TabsTrigger value="integrations" className="text-meta gap-1.5 px-3 py-2">
              <Share2 className="h-3.5 w-3.5" /> Conexões
            </TabsTrigger>
          </TabsList>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 mt-6">
          <div className="lg:col-span-3 space-y-6">
            <TabsContent value="general" className="m-0 focus-visible:outline-none">
              <div className="nexus-card bg-card/50 backdrop-blur-sm border-border/40 p-6 space-y-6">
                <div className="flex items-center justify-between border-b border-border/40 pb-4">
                  <div>
                    <h3 className="text-title-sm font-semibold text-foreground">
                      Identidade do Workspace
                    </h3>
                    <p className="text-meta text-muted-foreground">
                      Configurações globais e identificação da organização
                    </p>
                  </div>
                  {nomePlano && (
                    <Badge className="bg-primary/10 text-primary border-none hover:bg-primary/20 uppercase tracking-wider text-meta">
                      {nomePlano}
                    </Badge>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label className="text-meta font-medium uppercase tracking-tight text-muted-foreground">
                      Nome da Organização
                    </Label>
                    <Input
                      aria-label="Nome da Organização"
                      value={orgName ?? workspace?.name ?? ''}
                      onChange={(e) => setOrgName(e.target.value)}
                      placeholder="Nexus Intelligence"
                      disabled={!workspace}
                      className="bg-background/50 border-border/40 focus:border-primary/40 transition-colors"
                    />
                    {workspace === null && (
                      <p className="text-meta text-muted-foreground">
                        Só o dono do workspace vê e altera o nome e o plano.
                      </p>
                    )}
                    {workspaceIlegivel && (
                      <p role="alert" className="text-meta text-destructive">
                        Não foi possível ler os dados do workspace. Recarregue a página.
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label className="text-meta font-medium uppercase tracking-tight text-muted-foreground">
                      Status do Plano
                    </Label>
                    <Input
                      aria-label="Status do Plano"
                      value={nomePlano ? `Plano ${nomePlano}` : 'Não informado'}
                      disabled
                      className="bg-background/30 border-border/20 text-foreground font-medium"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-meta font-medium uppercase tracking-tight text-muted-foreground">
                      Idioma Regional
                    </Label>
                    <Select
                      value={locale ?? normalizarLocale(idiomaAplicado)}
                      onValueChange={(v) => setLocale(v as Locale)}
                    >
                      <SelectTrigger className="bg-background/50 border-border/40">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pt-BR">Português (BR)</SelectItem>
                        <SelectItem value="en-US">English (US)</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-meta text-muted-foreground">
                      Vale para este navegador. Hoje só a tela de Roteamento está traduzida.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-meta font-medium uppercase tracking-tight text-muted-foreground">
                      Fuso Horário Operacional
                    </Label>
                    <Input
                      aria-label="Fuso Horário Operacional"
                      value={fusoDoNavegador}
                      disabled
                      className="bg-background/30 border-border/20 text-foreground"
                    />
                    <p className="text-meta text-muted-foreground">
                      As datas seguem o fuso deste navegador.
                    </p>
                  </div>
                </div>

                <div className="pt-4 flex justify-end gap-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleResetGeneral}
                    className="text-meta text-muted-foreground hover:text-foreground"
                  >
                    Resetar Alterações
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleSaveGeneral}
                    disabled={savingGeneral}
                    className="nexus-gradient-bg text-primary-foreground gap-1.5 px-6 shadow-nexus-lg shadow-primary/10 transition-all hover:scale-[1.02]"
                  >
                    {savingGeneral ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Aplicar Configurações
                  </Button>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="appearance" className="m-0 focus-visible:outline-none">
              <div className="nexus-card bg-card/50 backdrop-blur-sm border-border/40 p-6 space-y-6">
                <div>
                  <h3 className="text-title-sm font-semibold text-foreground">
                    Motor de Renderização e Temas
                  </h3>
                  <p className="text-meta text-muted-foreground">
                    Personalize a interface para máxima eficiência visual
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    {
                      value: 'dark',
                      label: 'Modo Escuro (HQ)',
                      icon: '🌙',
                      desc: 'Contraste otimizado para longas sessões',
                    },
                    {
                      value: 'light',
                      label: 'Modo Claro',
                      icon: '☀️',
                      desc: 'Ideal para ambientes externos',
                    },
                    {
                      value: 'system',
                      label: 'Sincronizar OS',
                      icon: '💻',
                      desc: 'Segue as diretrizes do hardware',
                    },
                  ].map((t) => (
                    <button
                      key={t.value}
                      onClick={() => setTheme(t.value)}
                      className={`group p-5 rounded-xl border text-left transition-all relative overflow-hidden ${
                        theme === t.value
                          ? 'border-primary bg-primary/5 shadow-nexus-inner'
                          : 'border-border/30 bg-background/20 hover:border-border/60 hover:bg-background/40'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-2xl">{t.icon}</span>
                        {theme === t.value && (
                          <div className="h-2 w-2 rounded-full bg-primary animate-pulse" />
                        )}
                      </div>
                      <p
                        className={`text-body-sm font-bold ${theme === t.value ? 'text-primary' : 'text-foreground'}`}
                      >
                        {t.label}
                      </p>
                      <p className="text-meta text-muted-foreground mt-1 leading-relaxed">
                        {t.desc}
                      </p>
                      {theme === t.value && (
                        <div className="absolute bottom-0 right-0 p-1 opacity-20">
                          <Palette className="h-8 w-8 text-primary" />
                        </div>
                      )}
                    </button>
                  ))}
                </div>

                <div className="p-4 rounded-lg bg-secondary/10 border border-border/20 flex items-start gap-4">
                  <div className="p-2 bg-primary/10 rounded-full shrink-0">
                    <Palette className="h-4 w-4 text-primary" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-meta font-semibold">Customização Avançada</p>
                    <p className="text-meta text-muted-foreground leading-relaxed">
                      Você pode injetar CSS customizado e definir paletas de cores específicas para
                      sua marca através do módulo de White-label nas configurações de administrador.
                    </p>
                  </div>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="apikeys" className="m-0 focus-visible:outline-none">
              <ApiKeysTab />
            </TabsContent>
            <TabsContent value="huggingface" className="m-0 focus-visible:outline-none">
              <HuggingFaceTab />
            </TabsContent>
            <TabsContent value="environments" className="m-0 focus-visible:outline-none">
              <EnvironmentsManager />
            </TabsContent>
            <TabsContent value="mcp" className="m-0 focus-visible:outline-none">
              <div className="space-y-6">
                <MCPServersPanel />
                <MCPServerManager />
              </div>
            </TabsContent>

            <TabsContent value="notifications" className="m-0 focus-visible:outline-none">
              <div className="nexus-card bg-card/50 backdrop-blur-sm border-border/40 p-6 space-y-6">
                <div>
                  <h3 className="text-title-sm font-semibold text-foreground">
                    Matriz de Notificações e Alertas
                  </h3>
                  <p className="text-meta text-muted-foreground">
                    Escolha quais avisos aparecem para você dentro do sistema. É uma preferência
                    sua: não muda o que os outros recebem nem liga envio por e-mail ou Slack.
                  </p>
                </div>

                <div className="space-y-2">
                  {[
                    {
                      key: 'errors',
                      label: 'Fail-Safe & Erros Críticos',
                      desc: 'Aviso na tela quando um agente falha',
                      ligado: true,
                    },
                    {
                      key: 'email',
                      label: 'Digest de Operações',
                      desc: 'Aviso na tela quando uma avaliação termina. O resumo periódico por e-mail ainda não é enviado pelo servidor',
                      ligado: true,
                    },
                    {
                      key: 'slack',
                      label: 'Slack Webhook Stream',
                      desc: 'O servidor ainda não lê esta escolha. O envio ao Slack segue as rotas em Conexões › Slack',
                      ligado: false,
                    },
                    {
                      key: 'billing',
                      label: 'Quota & Budget Guardrails',
                      desc: 'O servidor ainda não lê esta escolha. O limite e o alerta de gasto ficam em Orçamento',
                      ligado: false,
                    },
                    {
                      key: 'webhooks',
                      label: 'External Service Callbacks',
                      desc: 'Aviso na tela quando um agente muda de situação. Não chama URL externa',
                      ligado: true,
                    },
                  ].map((n) => (
                    <div
                      key={n.key}
                      className="flex items-center justify-between p-4 rounded-lg bg-background/20 border border-border/20 hover:border-border/40 transition-all"
                    >
                      <div className="space-y-1">
                        <p className="text-body-sm font-medium text-foreground">
                          {n.label}
                          {!n.ligado && (
                            <Badge variant="outline" className="ml-2 text-meta">
                              Sem envio ainda
                            </Badge>
                          )}
                        </p>
                        <p className="text-meta text-muted-foreground leading-relaxed">{n.desc}</p>
                      </div>
                      <Switch
                        aria-label={n.label}
                        disabled={!n.ligado}
                        checked={notifications[n.key as keyof typeof notifications]}
                        onCheckedChange={(v) =>
                          setNotifications((prev) => ({ ...prev, [n.key]: v }))
                        }
                        className="data-[state=checked]:bg-nexus-emerald"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex justify-end pt-2">
                  <Button
                    size="sm"
                    onClick={handleSaveNotifications}
                    disabled={savingNotifications}
                    className="nexus-gradient-bg text-primary-foreground gap-1.5 px-8"
                  >
                    <Save className="h-3.5 w-3.5" />{' '}
                    {savingNotifications ? 'Salvando...' : 'Salvar Preferências'}
                  </Button>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="integrations" className="m-0 focus-visible:outline-none">
              <div className="nexus-card bg-card/50 backdrop-blur-sm border-border/40 p-6 space-y-6">
                <div className="flex items-center justify-between border-b border-border/40 pb-4">
                  <div>
                    <h3 className="text-title-sm font-semibold text-foreground">
                      Importacao do CRM legado
                    </h3>
                    <p className="text-meta text-muted-foreground">
                      Traz contatos, empresas e negocios da origem antiga para o CRM do sistema
                    </p>
                  </div>
                  <div className="h-8 w-8 rounded bg-nexus-blue/10 flex items-center justify-center border border-nexus-blue/20">
                    <span className="text-nexus-blue text-meta font-bold italic">CRM</span>
                  </div>
                </div>
                <MigracaoCrmLegado />
              </div>

              <div className="nexus-card bg-card/50 backdrop-blur-sm border-border/40 p-6 space-y-4">
                <div className="border-b border-border/40 pb-4">
                  <h3 className="text-title-sm font-semibold text-foreground">Slack</h3>
                  <p className="text-meta text-muted-foreground">
                    Roteamento de alertas para canais do Slack
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => navigate('/settings/slack')}>
                  Abrir configuração do Slack
                </Button>
              </div>
            </TabsContent>
          </div>

          <div className="space-y-6">
            <div className="nexus-card bg-primary/5 border-primary/20 p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-primary" />
                <h4 className="text-meta font-bold uppercase tracking-widest text-primary">
                  Segurança
                </h4>
              </div>
              <p className="text-meta text-muted-foreground leading-relaxed">
                Não há pontuação de segurança calculada para o workspace. Os dados usam criptografia
                AES-256 em repouso e políticas de RLS.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/compliance-reports')}
                className="w-full text-meta h-8 border-primary/20 hover:bg-primary/5"
              >
                Ver Auditoria
              </Button>
            </div>

            <div className="nexus-card p-5 space-y-4">
              <h4 className="text-meta font-bold uppercase tracking-widest text-muted-foreground">
                Status do Cluster
              </h4>
              <p className="text-meta text-muted-foreground leading-relaxed">
                Latência e status por componente não são medidos nesta tela.
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/monitoring')}
                className="w-full text-meta h-8"
              >
                Abrir monitoramento
              </Button>
            </div>

            <div className="nexus-card p-5 space-y-3 bg-gradient-to-br from-secondary/50 to-background border-border/40">
              <h4 className="text-meta font-bold uppercase tracking-widest text-muted-foreground">
                Uso de Recursos
              </h4>
              <div className="flex justify-between text-meta">
                <span>Tokens (últimos 30 dias)</span>
                <span className="font-mono">{textoTokens}</span>
              </div>
              <div className="flex justify-between text-meta">
                <span>Storage (RAG)</span>
                <span className="text-muted-foreground">Não medido</span>
              </div>
            </div>
          </div>
        </div>
      </Tabs>
    </div>
  );
}
