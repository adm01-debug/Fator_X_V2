import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import { SandboxExecutionPanel } from '@/components/workflows/SandboxExecutionPanel';
import type { SandboxConfig, SandboxExecution } from '@/components/workflows/sandbox/sandboxTypes';
import {
  agentSandboxConfigService,
  normalizarConfigSandbox,
} from '@/services/agentSandboxConfigService';
import { codeInterpreterService, type CodeRuntime } from '@/services/codeInterpreterService';

// O executor remoto (`code-interpreter-execute`) roda python, node e deno. `bash` esta na
// lista de linguagens permitidas do painel mas so existiria em runtime docker/local, que o
// produto nao tem — recusar aqui e melhor que mandar e receber 400 sem explicacao.
const RUNTIME_POR_LINGUAGEM: Record<string, CodeRuntime | null> = {
  python: 'python',
  javascript: 'node',
  typescript: 'node',
  bash: null,
};

const ESPERA_SALVAR_MS = 700;

type EstadoSalvar = 'parado' | 'salvando' | 'salvo' | 'falhou';

export interface AgentSandboxTabProps {
  agentId: string;
  agentName: string;
}

/**
 * Liga o `SandboxExecutionPanel` (que existia sem mount) a duas coisas reais:
 *  - configuracao por agente em `agent_sandbox_configs`;
 *  - execucao pelo `code-interpreter-execute`, cujo historico ja aparece em `code_executions`.
 */
export function AgentSandboxTab({ agentId, agentName }: AgentSandboxTabProps) {
  const [configSalva, setConfigSalva] = useState<SandboxConfig | null>(null);
  const [erroLeitura, setErroLeitura] = useState<string | null>(null);
  const [estado, setEstado] = useState<EstadoSalvar>('parado');
  const [erroSalvar, setErroSalvar] = useState<string | null>(null);

  const ultimaConfig = useRef<SandboxConfig | null>(null);
  const vigente = useRef<SandboxConfig | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelado = false;
    setConfigSalva(null);
    setErroLeitura(null);
    setEstado('parado');
    setErroSalvar(null);

    agentSandboxConfigService
      .get(agentId)
      .then((config) => {
        if (cancelado) return;
        // `get` ja devolve os padroes quando nao ha linha; o fallback cobre resposta vazia.
        const carregada = config ?? normalizarConfigSandbox(null);
        ultimaConfig.current = carregada;
        vigente.current = carregada;
        setConfigSalva(carregada);
      })
      .catch((err: unknown) => {
        if (cancelado) return;
        // Sem linha ou sem permissao de leitura: o painel abre nos padroes e diz isso.
        // Salvar continua disponivel — quem e admin consegue gravar a primeira config.
        setErroLeitura(err instanceof Error ? err.message : String(err));
        setConfigSalva(null);
      });

    return () => {
      cancelado = true;
    };
  }, [agentId]);

  const gravar = useCallback(
    async (config: SandboxConfig) => {
      setEstado('salvando');
      setErroSalvar(null);
      try {
        await agentSandboxConfigService.save(agentId, config);
        setEstado('salvo');
      } catch (err) {
        setEstado('falhou');
        setErroSalvar(err instanceof Error ? err.message : String(err));
      }
    },
    [agentId],
  );

  const aoMudarConfig = useCallback(
    (config: SandboxConfig) => {
      // O callback pode trazer so os campos alterados: o que vai para o jsonb e sempre a config
      // inteira e validada, nunca um patch parcial que outra tela leria como campo faltando.
      const completa = normalizarConfigSandbox({ ...(vigente.current ?? {}), ...config });
      vigente.current = completa;
      ultimaConfig.current = completa;
      // Slider dispara a cada pixel: gravar sempre seria uma escrita por movimento.
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        void gravar(completa);
      }, ESPERA_SALVAR_MS);
    },
    [gravar],
  );

  // Fechar a tela antes do debounce perderia o ultimo ajuste.
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
        if (ultimaConfig.current) void gravar(ultimaConfig.current);
      }
    },
    [gravar],
  );

  const aoExecutar = useCallback(
    async (code: string, language: string): Promise<SandboxExecution> => {
      const runtime = RUNTIME_POR_LINGUAGEM[language] ?? null;
      if (!runtime) {
        throw new Error(
          `O executor remoto roda python, javascript e typescript. "${language}" exige runtime local, que este ambiente nao tem.`,
        );
      }

      const inicio = Date.now();
      const resultado = await codeInterpreterService.execute(runtime, code);
      const duracao = resultado.duration_ms ?? Date.now() - inicio;

      return {
        id: resultado.id,
        status:
          resultado.status === 'timeout'
            ? 'timeout'
            : resultado.exit_code === 0
              ? 'completed'
              : 'failed',
        code,
        language,
        output: resultado.stdout ?? '',
        error: resultado.error_message ?? (resultado.stderr || null),
        exitCode: resultado.exit_code ?? null,
        startedAt: resultado.created_at ?? new Date(inicio).toISOString(),
        completedAt: new Date(inicio + duracao).toISOString(),
        durationMs: duracao,
        resourceUsage: {
          cpuPercent: 0,
          memoryMb: resultado.memory_mb ?? 0,
          networkBytes: 0,
        },
        artifacts: (resultado.files ?? []).map((f) => ({
          name: f.name,
          type: 'file',
          size: f.size,
        })),
      };
    },
    [],
  );

  if (configSalva === null && !erroLeitura) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-border bg-card p-4 text-body-sm text-muted-foreground">
        <Loader2 className="h-4 w-4" className="h-4 w-4 animate-spin" aria-hidden="true" />
        Carregando configuração de sandbox de {agentName}…
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-meta">
        {erroLeitura && (
          <span className="flex items-center gap-1.5 text-nexus-amber">
            <AlertTriangle className="h-4 w-4" className="h-3.5 w-3.5" aria-hidden="true" />
            Não foi possível ler a configuração salva ({erroLeitura}). O painel mostra os padrões —
            salvar grava por cima.
          </span>
        )}
        {estado === 'salvando' && (
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Loader2 className="h-4 w-4" className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Salvando…
          </span>
        )}
        {estado === 'salvo' && (
          <span className="flex items-center gap-1.5 text-nexus-emerald">
            <Check className="h-4 w-4" className="h-3.5 w-3.5" aria-hidden="true" />
            Configuração salva
          </span>
        )}
        {estado === 'falhou' && (
          <span className="flex items-center gap-1.5 text-destructive">
            <AlertTriangle className="h-4 w-4" className="h-3.5 w-3.5" aria-hidden="true" />
            Falha ao salvar{erroSalvar ? `: ${erroSalvar}` : ''}
          </span>
        )}
      </div>

      <SandboxExecutionPanel className="h-4 w-4"
        key={agentId}
        agentId={agentId}
        initialConfig={configSalva ?? undefined}
        onConfigChange={aoMudarConfig}
        onExecute={aoExecutar}
      />
    </div>
  );
}