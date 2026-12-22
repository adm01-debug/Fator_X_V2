/**
 * Nexus Agents Studio — Sandboxed Execution Panel
 * Refactored: types/constants in sandbox/sandboxTypes.ts, helpers in sandbox/SandboxFields.tsx
 */

import { useState, useCallback } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Shield,
  Terminal,
  Settings,
  FileText,
  CheckCircle2,
  XCircle,
  Clock,
  Cpu,
  HardDrive,
  Lock,
  Loader2,
  Download,
} from 'lucide-react';
import {
  type SandboxConfig,
  type SandboxExecution,
  type SandboxExecutionPanelProps,
  DEFAULT_CONFIG,
  RUNTIME_OPTIONS,
  SECURITY_LEVEL_COLORS,
} from './sandbox/sandboxTypes';
import { SandboxConfigTab } from '@/components/sandbox/SandboxConfigTab';
import { SandboxExecuteTab } from '@/components/sandbox/SandboxExecuteTab';
import { SandboxSecurityTab } from '@/components/sandbox/SandboxSecurityTab';

// Re-export types for consumers
export type { SandboxRuntime, SandboxConfig, SandboxExecution } from './sandbox/sandboxTypes';

export function SandboxExecutionPanel({
  agentId,
  initialConfig,
  onConfigChange,
  onExecute,
}: SandboxExecutionPanelProps) {
  const [config, setConfig] = useState<SandboxConfig>({ ...DEFAULT_CONFIG, ...initialConfig });
  const [executions, setExecutions] = useState<SandboxExecution[]>([]);
  const [codeInput, setCodeInput] = useState('print("Hello from Nexus Sandbox!")');
  const [language, setLanguage] = useState('python');
  const [isRunning, setIsRunning] = useState(false);
  const [activeTab, setActiveTab] = useState('config');

  const updateConfig = useCallback(
    (updates: Partial<SandboxConfig>) => {
      const newConfig = { ...config, ...updates };
      setConfig(newConfig);
      onConfigChange?.(newConfig);
    },
    [config, onConfigChange],
  );

  const handleExecute = useCallback(async () => {
    if (!onExecute || isRunning) return;
    setIsRunning(true);
    try {
      const result = await onExecute(codeInput, language);
      setExecutions((prev) => [result, ...prev]);
      setActiveTab('output');
    } catch (err) {
      const failedExecution: SandboxExecution = {
        id: crypto.randomUUID(),
        status: 'failed',
        code: codeInput,
        language,
        output: '',
        error: err instanceof Error ? err.message : 'Execution failed',
        exitCode: 1,
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: 0,
        resourceUsage: { cpuPercent: 0, memoryMb: 0, networkBytes: 0 },
        artifacts: [],
      };
      setExecutions((prev) => [failedExecution, ...prev]);
    } finally {
      setIsRunning(false);
    }
  }, [codeInput, language, onExecute, isRunning]);

  const selectedRuntime = RUNTIME_OPTIONS.find((r) => r.id === config.runtime);

  return (
    <div className="space-y-4">
      {/* Header */}
      <Card className="bg-card border-border">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center justify-between text-title-sm text-foreground">
            <span className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-nexus-emerald" /> Sandboxed Execution
              {agentId && (
                <Badge className="bg-primary/20 text-primary text-meta ml-1">Agent Config</Badge>
              )}
            </span>
            <Badge
              className="text-meta"
              style={{
                backgroundColor: `${SECURITY_LEVEL_COLORS[selectedRuntime?.securityLevel ?? 'none']}20`,
                color: SECURITY_LEVEL_COLORS[selectedRuntime?.securityLevel ?? 'none'],
              }}
            >
              {selectedRuntime?.securityLevel === 'high'
                ? '🔒 Alta Segurança'
                : selectedRuntime?.securityLevel === 'medium'
                  ? '⚠️ Segurança Média'
                  : selectedRuntime?.securityLevel === 'low'
                    ? '🔓 Baixa Segurança'
                    : '⛔ Desabilitado'}
            </Badge>
          </CardTitle>
        </CardHeader>
      </Card>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="bg-background border border-border">
          <TabsTrigger value="config" className="data-[state=active]:bg-muted">
            <Settings className="w-3 h-3 mr-1" />
            Configuração
          </TabsTrigger>
          <TabsTrigger value="execute" className="data-[state=active]:bg-muted">
            <Terminal className="w-3 h-3 mr-1" />
            Executar
          </TabsTrigger>
          <TabsTrigger value="output" className="data-[state=active]:bg-muted">
            <FileText className="w-3 h-3 mr-1" />
            Saída
            {executions.length > 0 && (
              <Badge className="ml-1 bg-primary/20 text-primary text-[9px]">
                {executions.length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="security" className="data-[state=active]:bg-muted">
            <Lock className="w-3 h-3 mr-1" />
            Políticas
          </TabsTrigger>
        </TabsList>

        {/* Config Tab */}
        <TabsContent value="config">
          <SandboxConfigTab config={config} onUpdate={updateConfig} />
        </TabsContent>

        {/* Execute Tab */}
        <TabsContent value="execute">
          <SandboxExecuteTab
            config={config}
            codeInput={codeInput}
            setCodeInput={setCodeInput}
            language={language}
            setLanguage={setLanguage}
            isRunning={isRunning}
            onExecute={handleExecute}
            onStop={() => setIsRunning(false)}
          />
        </TabsContent>

        {/* Output Tab */}
        <TabsContent value="output">
          <Card className="bg-card border-border">
            <CardContent className="p-0">
              <ScrollArea className="h-[400px]">
                {executions.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                    <Terminal className="w-8 h-8 mb-2 opacity-50" />
                    <p className="text-body-sm">Nenhuma execução ainda</p>
                    <p className="text-meta">Execute código na aba anterior</p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#222244]">
                    {executions.map((exec) => {
                      const isSuccess = exec.status === 'completed' && exec.exitCode === 0;
                      const isFailed = exec.status === 'failed' || exec.status === 'timeout';
                      const StatusIcon = isSuccess
                        ? CheckCircle2
                        : isFailed
                          ? XCircle
                          : exec.status === 'running'
                            ? Loader2
                            : Clock;
                      const statusColor = isSuccess
                        ? 'hsl(var(--nexus-emerald))'
                        : isFailed
                          ? 'hsl(var(--nexus-red))'
                          : 'hsl(var(--nexus-yellow))';
                      return (
                        <div key={exec.id} className="p-4 space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <StatusIcon className="w-4 h-4" style={{ color: statusColor }} />
                              <Badge className="bg-muted text-muted-foreground text-meta">
                                {exec.language}
                              </Badge>
                              <span className="text-meta text-muted-foreground">
                                {exec.durationMs}ms
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-meta text-muted-foreground">
                              <Cpu className="w-3 h-3" />
                              <span>{exec.resourceUsage.cpuPercent.toFixed(1)}%</span>
                              <HardDrive className="w-3 h-3 ml-1" />
                              <span>{exec.resourceUsage.memoryMb.toFixed(0)}MB</span>
                            </div>
                          </div>
                          <pre className="p-2 bg-background rounded text-meta font-mono text-muted-foreground overflow-x-auto max-h-20 overflow-y-auto">
                            {exec.code}
                          </pre>
                          {exec.output && (
                            <div className="p-2 bg-background rounded border-l-2 border-nexus-emerald">
                              <pre className="text-meta font-mono text-nexus-emerald whitespace-pre-wrap">
                                {exec.output}
                              </pre>
                            </div>
                          )}
                          {exec.error && (
                            <div className="p-2 bg-background rounded border-l-2 border-destructive">
                              <pre className="text-meta font-mono text-destructive whitespace-pre-wrap">
                                {exec.error}
                              </pre>
                            </div>
                          )}
                          {exec.artifacts.length > 0 && (
                            <div className="flex items-center gap-2 flex-wrap">
                              {exec.artifacts.map((art, idx) => (
                                <Badge
                                  key={idx}
                                  className="bg-nexus-orange/20 text-nexus-orange text-meta cursor-pointer hover:bg-nexus-orange/30"
                                >
                                  <Download className="w-3 h-3 mr-1" />
                                  {art.name} ({(art.size / 1024).toFixed(1)}KB)
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </ScrollArea>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Security Tab */}
        <TabsContent value="security">
          <SandboxSecurityTab config={config} onUpdate={updateConfig} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
