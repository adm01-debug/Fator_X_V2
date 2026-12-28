import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bell, Plus, Sparkles, TriangleAlert } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { getAgentById } from '@/services/agentsService';
import { listAgentTraces, type AgentTraceRow } from '@/services/agentTracesService';
import {
  alertRulesService,
  evaluateRule,
  makeRuleFromTemplate,
  ALERT_RULE_TEMPLATES,
  type AlertRule,
} from '@/services/alertRulesService';
import { AlertRulesList } from '@/components/agents/alerts/AlertRulesList';
import { AlertRuleEditor } from '@/components/agents/alerts/AlertRuleEditor';
import { AlertSimulationPanel } from '@/components/agents/alerts/AlertSimulationPanel';

export default function AgentAlertsPage() {
  const { id } = useParams();
  const agentId = id!;
  const workspaceId = null; // local-scoped; could be plugged when workspaces propagate here

  const { data: agent } = useQuery({
    queryKey: ['agent', id],
    queryFn: () => getAgentById(agentId),
    enabled: !!agentId,
  });

  const {
    data: traceData = { traces: [], total: 0 },
    isLoading: tracesLoading,
    error: tracesError,
    refetch: refetchTraces,
  } = useQuery({
    queryKey: ['agent-traces-for-alerts', agentId],
    queryFn: () => listAgentTraces({ agentId, sinceHours: 24, limit: 500 }),
    staleTime: 30_000,
  });

  const traces = useMemo(
    () => ((traceData as { traces?: AgentTraceRow[] }).traces ?? []) as AgentTraceRow[],
    [traceData],
  );
  const tracesTotal = (traceData as { total?: number }).total ?? traces.length;
  // Avaliacao de regras usa so os 500 traces mais recentes das ultimas 24h;
  // para um agente de alto volume isso pode deixar de fora eventos antigos
  // da janela e a regra deixar de disparar sem avisar ninguem.
  const tracesTruncated = tracesTotal > traces.length;

  const [rules, setRules] = useState<AlertRule[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorInitial, setEditorInitial] = useState<AlertRule | null>(null);
  const [rulesLoading, setRulesLoading] = useState(true);
  const [rulesError, setRulesError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);

  // Cache local pinta a lista na hora; o banco confirma em seguida.
  useEffect(() => {
    let cancelled = false;
    setRules(alertRulesService.peek(workspaceId, agentId));
    setRulesLoading(true);
    setRulesError(null);
    alertRulesService
      .list(workspaceId, agentId)
      .then((rows) => { if (!cancelled) setRules(rows); })
      .catch((err: unknown) => {
        if (cancelled) return;
        setRulesError(err);
        toast.error('Não foi possível carregar as regras', { description: String(err) });
      })
      .finally(() => { if (!cancelled) setRulesLoading(false); });
    return () => { cancelled = true; };
  }, [agentId, workspaceId, reload]);

  // Pick a default selection when rules change
  useEffect(() => {
    if (!selectedId && rules.length > 0) setSelectedId(rules[0].id);
    if (selectedId && !rules.find((r) => r.id === selectedId)) {
      setSelectedId(rules[0]?.id ?? null);
    }
  }, [rules, selectedId]);

  const selected = useMemo(
    () => rules.find((r) => r.id === selectedId) ?? null,
    [rules, selectedId],
  );

  const triggeredIds = useMemo(() => {
    const set = new Set<string>();
    for (const r of rules) {
      if (!r.is_enabled) continue;
      if (evaluateRule(r, traces).triggers) set.add(r.id);
    }
    return set;
  }, [rules, traces]);

  const summary = useMemo(() => {
    const active = rules.filter((r) => r.is_enabled).length;
    let warnings = 0;
    let criticals = 0;
    for (const r of rules) {
      if (!r.is_enabled) continue;
      if (!triggeredIds.has(r.id)) continue;
      if (r.severity === 'critical') criticals++;
      else if (r.severity === 'warning') warnings++;
    }
    return { total: rules.length, active, warnings, criticals };
  }, [rules, triggeredIds]);

  // A escrita já deu certo aqui: falha só na releitura não pode virar "não foi possível salvar".
  const recarregarRegras = async () => {
    try {
      setRules(await alertRulesService.list(workspaceId, agentId));
    } catch (err) {
      setRules(alertRulesService.peek(workspaceId, agentId));
      toast.error('Não foi possível atualizar a lista de regras', { description: String(err) });
    }
  };

  const handleSave = async (rule: AlertRule) => {
    try {
      const saved = await alertRulesService.upsert(workspaceId, agentId, rule);
      await recarregarRegras();
      setSelectedId(saved.id);
      toast.success(editorInitial ? 'Regra atualizada' : 'Regra criada');
    } catch (err) {
      toast.error('Não foi possível salvar a regra', { description: String(err) });
    }
  };

  const handleDelete = async (rule: AlertRule) => {
    try {
      await alertRulesService.remove(workspaceId, agentId, rule.id);
      await recarregarRegras();
      toast.success('Regra removida');
    } catch (err) {
      toast.error('Não foi possível remover a regra', { description: String(err) });
    }
  };

  const handleToggle = async (rule: AlertRule, enabled: boolean) => {
    try {
      await alertRulesService.toggle(workspaceId, agentId, rule.id, enabled);
      await recarregarRegras();
    } catch (err) {
      toast.error('Não foi possível alterar a regra', { description: String(err) });
    }
  };

  const handleApplyTemplate = async (idx: number) => {
    const tpl = ALERT_RULE_TEMPLATES[idx];
    const rule = makeRuleFromTemplate(tpl, agentId, workspaceId);
    try {
      await alertRulesService.upsert(workspaceId, agentId, rule);
      await recarregarRegras();
      setSelectedId(rule.id);
      toast.success(`Template aplicado: ${tpl.name}`);
    } catch (err) {
      toast.error('Não foi possível aplicar o template', { description: String(err) });
    }
  };

  const openCreate = () => {
    setEditorInitial(null);
    setEditorOpen(true);
  };

  const openEdit = (rule: AlertRule) => {
    setEditorInitial(rule);
    setEditorOpen(true);
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-5 max-w-[1500px] mx-auto animate-page-enter">
      <PageHeader
        title={agent ? `Alertas — ${agent.name}` : 'Alertas do agente'}
        description="Regras configuráveis para latência, custo, falhas de tools e memória, com prévia em tempo real e simulação retroativa."
        backTo={`/agents/${agentId}`}
        actions={
          <div className="flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm">
                  <Sparkles className="h-3.5 w-3.5 mr-1.5" /> Templates
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuLabel>Aplicar template pronto</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {ALERT_RULE_TEMPLATES.map((t, i) => (
                  <DropdownMenuItem
                    key={t.name}
                    onClick={() => handleApplyTemplate(i)}
                    className="flex-col items-start gap-0.5"
                  >
                    <span className="text-meta font-medium">{t.name}</span>
                    <span className="text-meta text-muted-foreground">{t.description}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5 mr-1.5" /> Nova regra
            </Button>
          </div>
        }
      />

      {/* Summary */}
      <Card>
        <CardContent className="p-4 flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-primary" aria-hidden />
            <span className="text-body-sm font-medium text-foreground">
              {rules.length === 0 && (rulesLoading || rulesError) ? '—' : summary.total} regras
            </span>
          </div>
          <span className="text-meta text-muted-foreground">{summary.active} ativas</span>
          <div className="ml-auto flex items-center gap-2">
            <span className="text-meta text-muted-foreground">Disparariam agora:</span>
            {tracesLoading ? (
              <span className="text-meta text-muted-foreground">carregando eventos…</span>
            ) : tracesError ? (
              <span className="text-meta text-muted-foreground">sem dados</span>
            ) : (
              <>
                <Badge className="bg-nexus-amber/15 text-nexus-amber border-nexus-amber/30 border">
                  ⚠ {summary.warnings} warning
                </Badge>
                <Badge className="bg-destructive/15 text-destructive border-destructive/30 border">
                  ✗ {summary.criticals} critical
                </Badge>
              </>
            )}
          </div>
        </CardContent>
        <CardContent className="pt-0 pb-4 text-meta text-muted-foreground">
          As regras são avaliadas aqui, com esta tela aberta, sobre os eventos das últimas 24h. Elas
          ainda não geram aviso sozinhas.
        </CardContent>
        {tracesError && (
          <CardContent className="pt-0 pb-4">
            <QueryErrorState
              error={tracesError}
              onRetry={() => void refetchTraces()}
              title="Não foi possível carregar os eventos das últimas 24h"
              variant="inline"
            />
          </CardContent>
        )}
        {tracesTruncated && (
          <CardContent className="pt-0 pb-4 flex items-center gap-2 text-meta text-nexus-amber">
            <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
            Avaliando apenas os {traces.length} eventos mais recentes de {tracesTotal} nas últimas 24h — regras podem não disparar para eventos fora dessa janela.
          </CardContent>
        )}
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-body-sm">Regras configuradas</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ScrollArea className="h-[640px]">
              {rules.length === 0 && rulesLoading ? (
                <div className="p-4 space-y-3" role="status" aria-label="Carregando regras">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : rules.length === 0 && rulesError ? (
                <div className="p-4">
                  <QueryErrorState
                    error={rulesError}
                    onRetry={() => setReload((n) => n + 1)}
                    title="Não foi possível carregar as regras"
                  />
                </div>
              ) : (
                <AlertRulesList
                  rules={rules}
                  selectedId={selectedId}
                  triggeredIds={triggeredIds}
                  onSelect={(r) => setSelectedId(r.id)}
                  onToggle={handleToggle}
                  onEdit={openEdit}
                  onDelete={handleDelete}
                  onCreateNew={openCreate}
                />
              )}
            </ScrollArea>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-body-sm">Prévia & simulação</CardTitle>
          </CardHeader>
          <CardContent>
            <AlertSimulationPanel rule={selected} traces={traces} onEdit={openEdit} />
          </CardContent>
        </Card>
      </div>

      <AlertRuleEditor
        open={editorOpen}
        onOpenChange={setEditorOpen}
        initial={editorInitial}
        agentId={agentId}
        workspaceId={workspaceId}
        traces={traces}
        onSave={handleSave}
      />
    </div>
  );
}
