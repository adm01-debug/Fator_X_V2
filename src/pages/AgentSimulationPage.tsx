import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { FlaskRound, Play, Users, MessageSquare, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { fetchAgentOptions, type AgentOption } from "@/services/agentPromptSimulationService";
import {
  runSimulation,
  type SimulationPersonaResult,
} from "@/services/agentSimulationRunService";

export default function AgentSimulationPage() {
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [agentId, setAgentId] = useState<string>("");
  const [scenarios, setScenarios] = useState(50);
  const [objective, setObjective] = useState("Avaliar taxa de conversão em vendas inbound");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<SimulationPersonaResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAgentOptions()
      .then((opts) => {
        setAgents(opts);
        if (opts.length > 0) setAgentId((prev) => prev || opts[0].id);
      })
      .catch((e: Error) => setError(`Não foi possível carregar os agentes: ${e.message}`));
  }, []);

  const runSim = async () => {
    if (!agentId) {
      toast.error("Selecione um agente para simular");
      return;
    }
    setRunning(true);
    setError(null);
    setResults([]);
    setProgress(0);
    toast.info(`Simulando ${scenarios} cenários com o modelo...`);
    try {
      const out = await runSimulation(agentId, objective, scenarios, setProgress);
      setResults(out);
      const failed = out.filter((r) => r.failed).length;
      if (failed === out.length) {
        toast.error("Nenhum cenário foi concluído: o gateway recusou todas as chamadas");
      } else if (failed > 0) {
        toast.warning(`${failed} de ${out.length} cenários falharam`);
      } else {
        toast.success("Simulação completa");
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(`Falha na simulação: ${msg}`);
    } finally {
      setRunning(false);
    }
  };

  const ok = results.filter((r) => !r.failed);
  const avgSat = ok.length ? Math.round(ok.reduce((s, r) => s + r.satisfaction, 0) / ok.length) : 0;
  const avgConv = ok.length
    ? Math.round(ok.reduce((s, r) => s + r.conversionScore, 0) / ok.length)
    : 0;
  const modelos = [...new Set(ok.map((r) => r.model).filter(Boolean))].join(', ');

  return (
    <div className="container mx-auto p-6 space-y-6 animate-fade-in">
      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <FlaskRound className="h-8 w-8 text-primary" />
          <h1 className="text-3xl font-bold text-foreground">
            Agent Simulation Lab
          </h1>
        </div>
        <p className="text-muted-foreground">
          Teste agentes contra usuários sintéticos antes do deploy. Cada persona é uma chamada real à
          IA, com o system prompt do agente e pedindo o modelo dele; o resumo mostra qual modelo
          respondeu. As notas são autoavaliação da própria IA, não a medição de uma conversa real.
        </p>
      </header>

      {error && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Configurar Simulação</CardTitle>
          <CardDescription>Escolha o agente, quantos cenários e o objetivo avaliado</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label>Agente alvo</Label>
            <Select value={agentId} onValueChange={setAgentId}>
              <SelectTrigger>
                <SelectValue placeholder="Selecione um agente" />
              </SelectTrigger>
              <SelectContent>
                {agents.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {agents.length === 0 && (
              <p className="text-body-sm text-muted-foreground mt-1">
                Nenhum agente encontrado neste workspace.
              </p>
            )}
          </div>
          <div>
            <Label>Cenários: {scenarios}</Label>
            <Slider
              value={[scenarios]}
              onValueChange={(v) => setScenarios(v[0])}
              min={5}
              max={100}
              step={5}
              disabled={running}
            />
          </div>
          <div>
            <Label>Objetivo</Label>
            <Textarea
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              rows={2}
              disabled={running}
            />
          </div>
          <Button onClick={runSim} disabled={running || !agentId} className="w-full">
            <Play className="h-4 w-4 mr-2" />
            {running ? `Simulando... (${progress}/${scenarios})` : "Iniciar Simulação"}
          </Button>
        </CardContent>
      </Card>

      {ok.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Resumo</CardTitle>
            <CardDescription>
              {ok.length} cenários concluídos · satisfação média {avgSat}% · conversão média {avgConv}%
              {modelos && ` · respondido por ${modelos}`}
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {results.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Resultados por Persona</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {results.map((r, i) => (
              <div key={`${r.personaId}-${i}`} className="p-4 border border-border rounded-lg space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-primary" />
                    <span className="font-semibold">{r.personaLabel}</span>
                  </div>
                  {r.failed ? (
                    <Badge variant="destructive">Falhou</Badge>
                  ) : (
                    <Badge
                      variant={
                        r.conversionScore > 60
                          ? "default"
                          : r.conversionScore > 30
                            ? "secondary"
                            : "destructive"
                      }
                    >
                      Conv: {r.conversionScore}%
                    </Badge>
                  )}
                </div>
                {r.failed ? (
                  <p className="text-body-sm text-destructive">{r.error}</p>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-3 text-body-sm">
                      <div>
                        <span className="text-muted-foreground">Satisfação:</span>{" "}
                        <span className="font-bold">{r.satisfaction}%</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Conversão:</span>{" "}
                        <span className="font-bold">{r.conversionScore}%</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <MessageSquare className="h-3 w-3" />
                        <span>{r.messages} msgs</span>
                      </div>
                    </div>
                    {r.summary && <p className="text-body-sm text-muted-foreground">{r.summary}</p>}
                  </>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
