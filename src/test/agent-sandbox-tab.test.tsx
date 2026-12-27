/**
 * `SandboxExecutionPanel` existia com 510 linhas e nenhum consumidor: limites de execucao por
 * agente prontos, mas sem tabela onde salvar e sem tela que montasse. Este teste cobre a ligacao
 * que faltava — leitura da config, gravacao com debounce e traducao de linguagem para o runtime
 * que a edge `code-interpreter-execute` aceita.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { getMock, saveMock, executeMock, recusas } = vi.hoisted(() => ({
  /** O que `onExecute` rejeitou: é o texto que o painel real mostra na aba Saída. */
  recusas: [] as string[],
  getMock: vi.fn(),
  saveMock: vi.fn(),
  executeMock: vi.fn(),
}));

vi.mock('@/services/agentSandboxConfigService', async () => {
  const real = await vi.importActual<typeof import('@/services/agentSandboxConfigService')>(
    '@/services/agentSandboxConfigService',
  );
  return {
    ...real,
    agentSandboxConfigService: { get: getMock, save: saveMock },
  };
});

vi.mock('@/services/codeInterpreterService', () => ({
  codeInterpreterService: { execute: executeMock },
}));

// O painel real usa Radix Tabs/Slider; aqui o que importa e o que o wrapper faz com os callbacks.
vi.mock('@/components/workflows/SandboxExecutionPanel', () => ({
  SandboxExecutionPanel: ({
    agentId,
    initialConfig,
    onConfigChange,
    onExecute,
  }: {
    agentId?: string;
    initialConfig?: unknown;
    onConfigChange: (c: unknown) => void;
    onExecute: (code: string, language: string) => Promise<{ status: string }>;
  }) => (
    <div data-testid="painel" data-agent={agentId} data-config={JSON.stringify(initialConfig)}>
      <button type="button" onClick={() => onConfigChange({ runtime: 'wasm', cpuLimit: 2 })}>
        mudar config
      </button>
      <button type="button" onClick={() => void onExecute('print(1)', 'python').catch(() => {})}>
        rodar python
      </button>
      <button type="button" onClick={() => void onExecute('ls', 'bash').catch((e: Error) => recusas.push(e.message))}>
        rodar bash
      </button>
    </div>
  ),
}));

import { AgentSandboxTab } from '@/components/agents/detail/AgentSandboxTab';
import { normalizarConfigSandbox } from '@/services/agentSandboxConfigService';

const CONFIG_SALVA = {
  runtime: 'wasm' as const,
  image: 'x',
  cpuLimit: 4,
  memoryLimitMb: 1024,
  timeoutSeconds: 60,
  networkEnabled: true,
  allowedDomains: ['api.exemplo.com'],
  allowedLanguages: ['python'],
  maxFileSizeMb: 5,
  maxWorkspaceSizeMb: 50,
  writeAccess: false,
  shellAccess: true,
  envVars: {},
};

beforeEach(() => {
  getMock.mockReset();
  saveMock.mockReset();
  executeMock.mockReset();
  recusas.length = 0;
  saveMock.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('AgentSandboxTab — config por agente', () => {
  it('mostra carregando e depois entrega a config salva ao painel', async () => {
    let resolver: (v: unknown) => void = () => {};
    getMock.mockReturnValue(new Promise((r) => (resolver = r)));

    render(<AgentSandboxTab agentId="ag-1" agentName="Agente Um" />);
    expect(screen.getByText(/Carregando configuração de sandbox/)).toBeInTheDocument();

    await act(async () => resolver(CONFIG_SALVA));

    const painel = await screen.findByTestId('painel');
    expect(painel).toHaveAttribute('data-agent', 'ag-1');
    expect(JSON.parse(painel.getAttribute('data-config')!)).toEqual(CONFIG_SALVA);
    expect(getMock).toHaveBeenCalledWith('ag-1');
  });

  it('agente sem config salva cai nos padroes sem gritar erro', async () => {
    getMock.mockResolvedValue(null);

    render(<AgentSandboxTab agentId="ag-2" agentName="Agente Dois" />);
    expect(await screen.findByTestId('painel')).toBeInTheDocument();
    expect(screen.queryByText(/Não foi possível ler/)).not.toBeInTheDocument();
  });

  it('falha de leitura aparece na tela e nao impede usar o painel', async () => {
    getMock.mockRejectedValue(new Error('permission denied'));

    render(<AgentSandboxTab agentId="ag-3" agentName="Agente Três" />);
    expect(await screen.findByText(/Não foi possível ler a configuração salva/)).toBeInTheDocument();
    expect(screen.getByText(/permission denied/)).toBeInTheDocument();
    expect(screen.getByTestId('painel')).toBeInTheDocument();
  });

  it('mudanca de config grava uma vez so (debounce) e mostra salvo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    getMock.mockResolvedValue(CONFIG_SALVA);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(<AgentSandboxTab agentId="ag-4" agentName="Agente Quatro" />);
    const mudar = await screen.findByRole('button', { name: 'mudar config' });

    await user.click(mudar);
    await user.click(mudar);
    await user.click(mudar);
    expect(saveMock).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(700);
    });

    await waitFor(() => expect(saveMock).toHaveBeenCalledTimes(1));
    expect(saveMock.mock.calls[0][0]).toBe('ag-4');
    expect(saveMock.mock.calls[0][1]).toMatchObject({ runtime: 'wasm', cpuLimit: 2, timeoutSeconds: 60 });
    expect(await screen.findByText('Configuração salva')).toBeInTheDocument();
  });

  it('falha ao salvar aparece com o motivo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    getMock.mockResolvedValue(CONFIG_SALVA);
    saveMock.mockRejectedValue(new Error('new row violates row-level security policy'));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    render(<AgentSandboxTab agentId="ag-5" agentName="Agente Cinco" />);
    await user.click(await screen.findByRole('button', { name: 'mudar config' }));
    await act(async () => {
      vi.advanceTimersByTime(700);
    });

    expect(await screen.findByText(/Falha ao salvar/)).toBeInTheDocument();
    expect(screen.getByText(/row-level security/)).toBeInTheDocument();
  });
});

describe('AgentSandboxTab — execucao', () => {
  it('python vira runtime python e o resultado e convertido para SandboxExecution', async () => {
    getMock.mockResolvedValue(CONFIG_SALVA);
    executeMock.mockResolvedValue({
      id: 'exec-1',
      runtime: 'python',
      code: 'print(1)',
      stdout: '1',
      stderr: '',
      exit_code: 0,
      files: [{ name: 'grafico.png', size: 2048 }],
      duration_ms: 120,
      memory_mb: 36,
      status: 'completed',
      simulated: false,
      error_message: null,
      created_at: '2026-12-08T12:00:00.000Z',
    });

    render(<AgentSandboxTab agentId="ag-6" agentName="Agente Seis" />);
    await userEvent.click(await screen.findByRole('button', { name: 'rodar python' }));

    await waitFor(() => expect(executeMock).toHaveBeenCalledWith('python', 'print(1)'));
  });

  it('bash e recusado com explicacao, sem chamar a edge', async () => {
    getMock.mockResolvedValue(CONFIG_SALVA);

    render(<AgentSandboxTab agentId="ag-7" agentName="Agente Sete" />);
    await userEvent.click(await screen.findByRole('button', { name: 'rodar bash' }));

    expect(executeMock).not.toHaveBeenCalled();
    await waitFor(() => expect(recusas).toHaveLength(1));
    expect(recusas[0]).toContain('"bash" exige runtime local');
    expect(recusas[0]).toContain('python, javascript e typescript');
  });

  it('o painel real mostra na aba Saída a explicação da recusa', async () => {
    const { SandboxExecutionPanel } = await vi.importActual<
      typeof import('@/components/workflows/SandboxExecutionPanel')
    >('@/components/workflows/SandboxExecutionPanel');
    const recusar = vi.fn().mockRejectedValue(new Error('"bash" exige runtime local'));
    render(<SandboxExecutionPanel agentId="ag-8" initialConfig={CONFIG_SALVA} onExecute={recusar} />);

    await userEvent.click(screen.getByRole('tab', { name: 'Executar' }));
    await userEvent.type(screen.getByRole('textbox'), 'ls');
    await userEvent.click(screen.getByRole('button', { name: 'Executar' }));
    await waitFor(() => expect(recusar).toHaveBeenCalledTimes(1));

    await userEvent.click(await screen.findByRole('tab', { name: /Saída\s*1/ }));
    expect(await screen.findByText('"bash" exige runtime local')).toBeInTheDocument();
  });
});

describe('normalizarConfigSandbox', () => {
  it('jsonb vazio ou invalido volta para os padroes', () => {
    const config = normalizarConfigSandbox({ runtime: 'maquina-do-tempo', cpuLimit: 'x' });
    expect(config.runtime).toBe('docker');
    expect(config.cpuLimit).toBe(1);
    expect(config.allowedLanguages.length).toBeGreaterThan(0);
  });

  it('respeita a config valida e limita numero fora de faixa', () => {
    const config = normalizarConfigSandbox({ ...CONFIG_SALVA, cpuLimit: 999, memoryLimitMb: -5 });
    expect(config.runtime).toBe('wasm');
    expect(config.cpuLimit).toBe(16);
    expect(config.memoryLimitMb).toBe(64);
    expect(config.allowedDomains).toEqual(['api.exemplo.com']);
  });
});