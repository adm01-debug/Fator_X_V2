import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock('@/integrations/supabase/externalClient', () => ({
  supabaseExternal: { rpc: mocks.rpc },
}));

const toastSuccess = vi.fn();
const toastWarning = vi.fn();
const toastError = vi.fn();
vi.mock('sonner', () => ({
  toast: {
    success: (m: string) => toastSuccess(m),
    warning: (m: string) => toastWarning(m),
    error: (m: string) => toastError(m),
  },
}));

// O diálogo de ação perigosa pede motivo e grava audit_log; aqui só precisamos
// saber que a rotina destrutiva passa por ele e que o onConfirm executa.
vi.mock('@/components/rbac', async () => {
  const React = await import('react');
  return {
    DangerousActionDialog: ({
      trigger,
      onConfirm,
      title,
    }: {
      trigger: React.ReactNode;
      onConfirm: () => void | Promise<void>;
      title: string;
    }) =>
      React.createElement(
        'div',
        { 'data-testid': `perigoso:${title}` },
        trigger,
        React.createElement(
          'button',
          { type: 'button', onClick: () => void onConfirm() },
          `confirmar ${title}`,
        ),
      ),
  };
});

import {
  ROTINAS_MANUTENCAO,
  descreverResultado,
  executarRotina,
  resumirRetorno,
} from '@/services/maintenanceRoutinesService';
import { MaintenanceRoutinesPanel } from '@/components/admin/MaintenanceRoutinesPanel';

beforeEach(() => vi.clearAllMocks());

describe('registro de rotinas', () => {
  it('só expõe função declarada no types.ts e sem DDL', () => {
    const nomes = ROTINAS_MANUTENCAO.map((r) => r.rpc);
    expect(nomes).toContain('run_prune_traces_retention_monitored');
    expect(nomes).toContain('refresh_knowledge_graph_health');
    // DDL e as variantes não monitoradas ficam de fora de propósito
    expect(nomes).not.toContain('create_partition_if_not_exists');
    expect(nomes).not.toContain('prune_traces_retention');
    expect(nomes).not.toContain('purge_removed_template_skill_links');
  });

  it('toda rotina que apaga dado está marcada', () => {
    const apagam = ROTINAS_MANUTENCAO.filter((r) => r.apagaDado).map((r) => r.rpc);
    expect(apagam).toEqual([
      'run_prune_traces_retention_monitored',
      'run_purge_template_skill_links_monitored',
      'lgpd_apply_retention_policies',
      'cleanup_auth_attempts',
      'cleanup_rate_limit_entries',
    ]);
  });

  it('nenhum rpc repetido', () => {
    const nomes = ROTINAS_MANUTENCAO.map((r) => r.rpc);
    expect(new Set(nomes).size).toBe(nomes.length);
  });
});

describe('resumirRetorno', () => {
  it('cobre escalar, texto, booleano, lista e jsonb', () => {
    expect(resumirRetorno(null)).toBeNull();
    expect(resumirRetorno(undefined)).toBeNull();
    expect(resumirRetorno(12)).toBe('12');
    expect(resumirRetorno('expurgou 3')).toBe('expurgou 3');
    expect(resumirRetorno('')).toBeNull();
    expect(resumirRetorno(true)).toBe('ok');
    expect(resumirRetorno([])).toBeNull();
    expect(resumirRetorno([1, 2])).toBe('2 registro(s)');
    expect(resumirRetorno({ deleted: 4, janela: '90d', nested: { x: 1 } })).toBe(
      'deleted: 4 · janela: 90d',
    );
  });
});

describe('executarRotina', () => {
  const rotinaComJanela = ROTINAS_MANUTENCAO.find(
    (r) => r.rpc === 'run_prune_traces_retention_monitored',
  )!;
  const rotinaSemArgs = ROTINAS_MANUTENCAO.find(
    (r) => r.rpc === 'refresh_agent_daily_metrics',
  )!;

  it('passa _days quando a função aceita janela', async () => {
    mocks.rpc.mockResolvedValue({ data: 'ok', error: null });

    await executarRotina(rotinaComJanela);

    expect(mocks.rpc).toHaveBeenCalledWith('run_prune_traces_retention_monitored', {
      _days: 90,
    });
  });

  it('respeita janela informada pela tela', async () => {
    mocks.rpc.mockResolvedValue({ data: 'ok', error: null });

    await executarRotina(rotinaComJanela, 7);

    expect(mocks.rpc).toHaveBeenCalledWith('run_prune_traces_retention_monitored', {
      _days: 7,
    });
  });

  it('não inventa argumento para função sem parâmetro', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });

    const r = await executarRotina(rotinaSemArgs);

    expect(mocks.rpc).toHaveBeenCalledWith('refresh_agent_daily_metrics', {});
    expect(r).toEqual({
      rpc: 'refresh_agent_daily_metrics',
      disponibilidade: 'ok',
      retorno: null,
    });
  });

  it('função ausente volta como ausente, não como sucesso', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202' } });

    const r = await executarRotina(rotinaSemArgs);

    expect(r.disponibilidade).toBe('ausente');
    expect(descreverResultado(r)).toMatch(/não existe no banco/);
  });

  it('erro de verdade sobe', async () => {
    const error = { code: '08006', message: 'connection failure' };
    mocks.rpc.mockResolvedValue({ data: null, error });

    await expect(executarRotina(rotinaSemArgs)).rejects.toBe(error);
  });
});

describe('MaintenanceRoutinesPanel', () => {
  it('lista todas as rotinas agrupadas e marca as destrutivas', () => {
    render(<MaintenanceRoutinesPanel />);

    expect(screen.getByText('Retenção e LGPD')).toBeInTheDocument();
    expect(screen.getByText('Segurança')).toBeInTheDocument();
    expect(screen.getByText('Métricas')).toBeInTheDocument();
    expect(screen.getByText('Diagnóstico')).toBeInTheDocument();
    expect(screen.getAllByText('apaga dado')).toHaveLength(5);
    expect(screen.getAllByLabelText(/^Executar /)).toHaveLength(ROTINAS_MANUTENCAO.length);
  });

  it('rotina de leitura roda com um clique e mostra o retorno', async () => {
    mocks.rpc.mockResolvedValue({ data: 3, error: null });
    const user = userEvent.setup();

    render(<MaintenanceRoutinesPanel />);
    await user.click(screen.getByLabelText('Executar Detectar consultas lentas e alertar'));

    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith('detect_slow_queries_and_alert: 3'),
    );
    expect(
      screen.getByText(/Último: detect_slow_queries_and_alert: 3/),
    ).toBeInTheDocument();
  });

  it('rotina destrutiva só roda pelo diálogo de confirmação', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    const user = userEvent.setup();

    render(<MaintenanceRoutinesPanel />);

    expect(
      screen.getByTestId('perigoso:Expurgar traces fora da retenção'),
    ).toBeInTheDocument();

    await user.click(screen.getByLabelText('Executar Expurgar traces fora da retenção'));
    expect(mocks.rpc).not.toHaveBeenCalled();

    await user.click(screen.getByText('confirmar Expurgar traces fora da retenção'));
    await waitFor(() =>
      expect(mocks.rpc).toHaveBeenCalledWith('run_prune_traces_retention_monitored', {
        _days: 90,
      }),
    );
  });

  it('função ausente no banco avisa em vez de dizer que executou', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202' } });
    const user = userEvent.setup();

    render(<MaintenanceRoutinesPanel />);
    await user.click(screen.getByLabelText('Executar Conferir saúde dos jobs de retenção'));

    await waitFor(() =>
      expect(toastWarning).toHaveBeenCalledWith(
        expect.stringContaining('check_retention_job_health não existe no banco'),
      ),
    );
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it('erro de banco vira toast de erro com a mensagem', async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: '08006', message: 'connection failure' },
    });
    const user = userEvent.setup();

    render(<MaintenanceRoutinesPanel />);
    await user.click(screen.getByLabelText('Executar Recalcular métricas diárias de agente'));

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(expect.stringContaining('connection failure')),
    );
  });
});
