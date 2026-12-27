/**
 * Nexus Agents Studio — Automation Overview Widget
 *
 * Compact dashboard widget showing key metrics from
 * all automation services. For embedding in DashboardPage.
 *
 * Melhoria 7/10 — automation improvements
 */

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Zap, Clock, Bell, Activity, Shield, AlertTriangle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAutomationDashboard } from '@/hooks/useAutomation';

export function AutomationOverviewWidget() {
  const { data, loading } = useAutomationDashboard(60000);
  const navigate = useNavigate();

  if (loading) {
    return (
      <Card className="bg-card border-border">
        <CardContent className="p-6 text-center text-muted-foreground">
          <Zap size={20} className="mx-auto mb-2 animate-pulse" />
          <p className="text-body-sm">Carregando automações...</p>
        </CardContent>
      </Card>
    );
  }

  const indisponivel = { value: '—', sub: 'Não foi possível ler' };
  const metrics = [
    {
      icon: Clock,
      label: 'Agendamentos',
      ...(data.schedules
        ? {
            value: data.schedules.active_schedules,
            sub: `${data.schedules.total_executions} execuções`,
          }
        : indisponivel),
      color: 'hsl(var(--nexus-blue))',
    },
    {
      icon: Activity,
      label: 'Execuções (24h)',
      ...(data.executions
        ? {
            value: data.executions.total,
            sub: `${data.executions.success_rate.toFixed(0)}% sucesso`,
          }
        : indisponivel),
      color: 'hsl(var(--nexus-emerald))',
    },
    {
      icon: Bell,
      label: 'Notificações',
      ...(data.notifications
        ? {
            value: data.notifications.total_sent,
            sub: `${data.notifications.delivery_rate.toFixed(0)}% entregues`,
          }
        : indisponivel),
      color: 'hsl(var(--nexus-purple))',
    },
    {
      icon: Shield,
      label: 'Credenciais',
      ...(data.vault
        ? {
            value: data.vault.active,
            sub: data.vault.rotation_due
              ? `${data.vault.rotation_due} rotação pendente`
              : 'Tudo em dia',
          }
        : indisponivel),
      color:
        !data.vault || data.vault.rotation_due
          ? 'hsl(var(--nexus-yellow))'
          : 'hsl(var(--nexus-emerald))',
    },
  ];

  const hasAlerts =
    (data.vault?.expiring_soon ?? 0) > 0 ||
    (data.vault?.rotation_due ?? 0) > 0 ||
    data.circuitBreakers.some((cb) => cb.state === 'open');

  return (
    <Card
      className="bg-card border-border cursor-pointer hover:border-primary/50 transition-colors"
      onClick={() => navigate('/automation')}
    >
      <CardHeader className="pb-2">
        <CardTitle className="text-body-sm flex items-center justify-between">
          <span className="flex items-center gap-2">
            <Zap size={16} className="text-nexus-amber" />
            Automation Center
          </span>
          {hasAlerts && (
            <Badge className="bg-nexus-amber/20 text-nexus-amber text-meta">
              <AlertTriangle size={10} className="mr-1" />
              Atenção
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-3">
          {metrics.map((m, i) => (
            <div key={i} className="flex items-center gap-2">
              <m.icon size={14} style={{ color: m.color }} />
              <div>
                <p className="text-body-sm font-bold" style={{ color: m.color }}>
                  {m.value}
                </p>
                <p className="text-meta text-muted-foreground">{m.sub}</p>
              </div>
            </div>
          ))}
        </div>
        {data.circuitBreakers.filter((cb) => cb.state === 'open').length > 0 && (
          <div className="mt-3 p-2 rounded bg-destructive/10 border border-destructive/20">
            <p className="text-meta text-destructive">
              ⚠️ {data.circuitBreakers.filter((cb) => cb.state === 'open').length} circuit
              breaker(s) aberto(s)
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
