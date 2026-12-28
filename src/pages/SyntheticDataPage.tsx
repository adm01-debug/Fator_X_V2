import { useCallback, useEffect, useState } from "react";
import { Database, Play, Plus, Trash2, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/shared/PageHeader";
import { toast } from "sonner";
import {
  listSyntheticChecks,
  createSyntheticCheck,
  toggleSyntheticCheck,
  deleteSyntheticCheck,
  runSyntheticCheckNow,
  getSyntheticSummary,
  type SyntheticCheck,
  type SyntheticTarget,
  type SyntheticSummary,
} from "@/services/syntheticService";
import { useCurrentWorkspace } from "@/hooks/useCurrentWorkspace";
import { QueryErrorState } from "@/components/shared/QueryErrorState";
import { logger } from "@/lib/logger";

const TARGETS: SyntheticTarget[] = ["llm-gateway", "agent-workflow-runner", "health"];

export default function SyntheticDataPage() {
  const { workspaceId, loading: carregandoWorkspace } = useCurrentWorkspace();
  const [checks, setChecks] = useState<SyntheticCheck[]>([]);
  const [summaries, setSummaries] = useState<Record<string, SyntheticSummary>>({});
  /** Checks cujo resumo não pôde ser lido: não é o mesmo que não ter histórico. */
  const [semResumo, setSemResumo] = useState<Set<string>>(new Set());
  const [loadError, setLoadError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [target, setTarget] = useState<SyntheticTarget>("health");

  const load = useCallback(async () => {
    if (!workspaceId) {
      if (carregandoWorkspace) return;
      setLoadError(new Error("Não foi possível identificar o seu workspace."));
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const list = await listSyntheticChecks(workspaceId);
      setChecks(list);
      const falhas = new Set<string>();
      const entries = await Promise.all(
        list.map(async (c) => {
          try {
            return [c.id, await getSyntheticSummary(c.id)] as const;
          } catch (e) {
            logger.warn("Falha ao ler o resumo do check sintético", {
              check_id: c.id,
              error: e instanceof Error ? e.message : String(e),
            });
            falhas.add(c.id);
            return null;
          }
        }),
      );
      setSemResumo(falhas);
      setSummaries(Object.fromEntries(entries.filter((e): e is readonly [string, SyntheticSummary] => e !== null)));
    } catch (e) {
      setLoadError(e);
    } finally {
      setLoading(false);
    }
  }, [workspaceId, carregandoWorkspace]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async () => {
    if (!workspaceId || !name.trim()) {
      toast.error("Informe um nome para o check");
      return;
    }
    setBusy("create");
    try {
      await createSyntheticCheck({
        workspace_id: workspaceId,
        name: name.trim(),
        target,
        interval_minutes: 5,
        expected_status_max_ms: 3000,
      });
      setName("");
      await load();
      toast.success("Check criado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao criar o check");
    } finally {
      setBusy(null);
    }
  };

  const handleRun = async (id: string) => {
    setBusy(id);
    try {
      const r = await runSyntheticCheckNow(id);
      await load();
      if (r.success) toast.success(`O alvo respondeu em ${r.latency_ms} ms`);
      else toast.error(`O check rodou e o alvo falhou (${r.latency_ms} ms)`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao executar o check");
    } finally {
      setBusy(null);
    }
  };

  const handleToggle = async (check: SyntheticCheck) => {
    setBusy(check.id);
    try {
      await toggleSyntheticCheck(check.id, !check.enabled);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao alternar o check");
    } finally {
      setBusy(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Remover este check sintético e todo o seu histórico?")) return;
    setBusy(id);
    try {
      await deleteSyntheticCheck(id);
      await load();
      toast.success("Check removido");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao remover o check");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter">
      <PageHeader
        title="Monitoramento Sintético"
        description="Checks automatizados que batem nos endpoints do workspace e registram latência e uptime. Rode sob demanda ou pelo agendador."
      />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-body-sm flex items-center gap-2">
            <Plus className="h-4 w-4" />
            Novo check
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <Label className="text-meta" htmlFor="check-name">Nome</Label>
            <Input
              id="check-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: saúde do gateway a cada 5 min"
              className="mt-1"
            />
          </div>
          <div className="w-full sm:w-56">
            <Label className="text-meta">Alvo</Label>
            <Select value={target} onValueChange={(v) => setTarget(v as SyntheticTarget)}>
              <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                {TARGETS.map((t) => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button className="self-end" onClick={handleCreate} disabled={busy === "create"}>
            {busy === "create" ? "Criando..." : "Criar check"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3 flex-row items-center justify-between">
          <CardTitle className="text-body-sm flex items-center gap-2">
            <Database className="h-4 w-4" />
            Checks ({checks.length})
          </CardTitle>
          <Button size="sm" variant="outline" onClick={load} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 mr-1 ${loading ? "animate-spin" : ""}`} />
            Recarregar
          </Button>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="text-center text-body-sm text-muted-foreground py-12">Carregando...</div>
          ) : loadError !== null ? (
            <QueryErrorState
              error={loadError}
              title="Não foi possível carregar os checks"
              onRetry={() => void load()}
            />
          ) : checks.length === 0 ? (
            <div className="text-center text-body-sm text-muted-foreground py-12">
              <Database className="h-10 w-10 mx-auto mb-2 opacity-30" />
              Nenhum check criado ainda
            </div>
          ) : (
            <div className="space-y-2">
              {checks.map((c) => {
                const s = summaries[c.id];
                return (
                  <div key={c.id} className="p-3 bg-muted/30 rounded space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{c.name}</span>
                      <Badge variant="outline" className="text-meta">{c.target}</Badge>
                      <Badge variant={c.enabled ? "default" : "secondary"} className="text-meta">
                        {c.enabled ? "ativo" : "pausado"}
                      </Badge>
                      {c.consecutive_failures > 0 && (
                        <Badge variant="destructive" className="text-meta">
                          {c.consecutive_failures} falha(s) seguidas
                        </Badge>
                      )}
                      <div className="ml-auto flex gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleRun(c.id)}
                          disabled={busy === c.id || !c.enabled}
                          title={c.enabled ? undefined : "Ative o check para executar"}
                        >
                          <Play className="h-3.5 w-3.5 mr-1" />
                          Executar
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleToggle(c)} disabled={busy === c.id}>
                          {c.enabled ? "Pausar" : "Ativar"}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => handleDelete(c.id)} disabled={busy === c.id}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                    <div className="text-meta text-muted-foreground">
                      {s
                        ? `${s.uptime_pct.toFixed(1)}% uptime · ${s.total_runs} execuções · p50 ${s.p50_latency_ms ?? "-"}ms · p95 ${s.p95_latency_ms ?? "-"}ms (${s.window_hours}h)`
                        : semResumo.has(c.id)
                          ? "Não foi possível ler o histórico"
                          : "Sem histórico na janela"}
                      {c.last_run_at && ` · última execução ${new Date(c.last_run_at).toLocaleString("pt-BR")}`}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
