import { useState, lazy, Suspense } from 'react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
// Barrel de servicos: e o unico ponto que mantem vivo o servico desligado (ADR-009).
import '@/services';

import {
  Clock,
  Webhook,
  Bell,
  LayoutTemplate,
  History,
  Plug,
  ListOrdered,
  Lock,
  Layers,
  Zap,
} from 'lucide-react';

const CronSchedulerPanel = lazy(() =>
  import('@/components/automation/CronSchedulerPanel').then((m) => ({
    default: m.CronSchedulerPanel,
  })),
);
const WebhookManagerPanel = lazy(() =>
  import('@/components/automation/WebhookManagerPanel').then((m) => ({
    default: m.WebhookManagerPanel,
  })),
);
const NotificationCenterPanel = lazy(() =>
  import('@/components/automation/NotificationCenterPanel').then((m) => ({
    default: m.NotificationCenterPanel,
  })),
);
const AutomationTemplatesPanel = lazy(() =>
  import('@/components/automation/AutomationTemplatesPanel').then((m) => ({
    default: m.AutomationTemplatesPanel,
  })),
);
const ExecutionHistoryPanel = lazy(() =>
  import('@/components/automation/ExecutionHistoryPanel').then((m) => ({
    default: m.ExecutionHistoryPanel,
  })),
);
const ConnectorRegistryPanel = lazy(() =>
  import('@/components/automation/ConnectorRegistryPanel').then((m) => ({
    default: m.ConnectorRegistryPanel,
  })),
);
const QueueMonitorPanel = lazy(() =>
  import('@/components/automation/QueueMonitorPanel').then((m) => ({
    default: m.QueueMonitorPanel,
  })),
);
const CredentialVaultPanel = lazy(() =>
  import('@/components/automation/CredentialVaultPanel').then((m) => ({
    default: m.CredentialVaultPanel,
  })),
);
const BatchProcessorPanel = lazy(() =>
  import('@/components/automation/BatchProcessorPanel').then((m) => ({
    default: m.BatchProcessorPanel,
  })),
);
const AutomationRulesPanel = lazy(() =>
  import('@/components/automation/AutomationRulesPanel').then((m) => ({
    default: m.AutomationRulesPanel,
  })),
);

const TABS = [
  { id: 'schedules', label: 'Agendamentos', icon: Clock },
  { id: 'webhooks', label: 'Webhooks', icon: Webhook },
  { id: 'notifications', label: 'NotificaÃ§Ãµes', icon: Bell },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  { id: 'history', label: 'HistÃ³rico', icon: History },
  { id: 'connectors', label: 'Conectores', icon: Plug },
  { id: 'queues', label: 'Filas', icon: ListOrdered },
  { id: 'credentials', label: 'Credenciais', icon: Lock },
  { id: 'batch', label: 'Batch', icon: Layers },
  { id: 'rules', label: 'Regras', icon: Zap },
] as const;

export default function AutomationCenterPage() {
  const [activeTab, setActiveTab] = useState('schedules');

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Centro de AutomaÃ§Ã£o"
        description="Gerencie agendamentos, webhooks, notificaÃ§Ãµes, filas e integraÃ§Ãµes"
      />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="bg-secondary/50 border border-border/50 p-1 flex flex-wrap gap-1 h-auto mb-6">
          {TABS.map((tab) => (
            <TabsTrigger
              key={tab.id}
              value={tab.id}
              className="flex items-center gap-2 px-3 py-2 text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-nexus-sm"
            >
              <tab.icon className="h-4 w-4" />
              <span className="text-meta sm:text-body-sm">{tab.label}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        <Suspense fallback={<div className="h-64" />}>
          <TabsContent value="schedules">
            <CronSchedulerPanel />
          </TabsContent>
          <TabsContent value="webhooks">
            <WebhookManagerPanel />
          </TabsContent>
          <TabsContent value="notifications">
            <NotificationCenterPanel />
          </TabsContent>
          <TabsContent value="templates">
            <AutomationTemplatesPanel />
          </TabsContent>
          <TabsContent value="history">
            <ExecutionHistoryPanel />
          </TabsContent>
          <TabsContent value="connectors">
            <ConnectorRegistryPanel />
          </TabsContent>
          <TabsContent value="queues">
            <QueueMonitorPanel />
          </TabsContent>
          <TabsContent value="credentials">
            <CredentialVaultPanel />
          </TabsContent>
          <TabsContent value="batch">
            <BatchProcessorPanel />
          </TabsContent>
          <TabsContent value="rules">
            <AutomationRulesPanel />
          </TabsContent>
        </Suspense>
      </Tabs>
    </div>
  );
}
