import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({
  // Um espião só: criado a cada `getState()`, nenhum caso conseguia ver a notificação.
  add: vi.fn(),
  sistema: vi.fn(),
  datahub: vi.fn(),
}));

vi.mock('@/stores/notificationStore', () => ({
  useNotificationStore: { getState: () => ({ add: h.add }) },
}));
vi.mock('@/services/healthService', () => ({ getSystemHealth: h.sistema }));
vi.mock('@/services/datahubService', () => ({ getDatahubHealth: h.datahub }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));

type Servico = typeof import('@/services/healthAlertsService');
let servico: Servico;

const checks = (...status: string[]) => ({
  checks: Object.fromEntries(status.map((s, i) => [`c${i}`, { status: s }])),
});
const datahub = (overall_status: string, reachable = true) => ({
  timestamp: new Date().toISOString(),
  projects: [{ project: 'Gifts', ref: 'ref1', reachable, error: reachable ? undefined : 'timeout' }],
  overall_status,
  reachable_count: reachable ? 1 : 0,
  total_count: 1,
});
/** Títulos das notificações emitidas desde a última chamada. */
const emitidas = () => {
  const titulos = h.add.mock.calls.map(([n]) => n.title as string);
  h.add.mockClear();
  return titulos;
};

beforeEach(async () => {
  vi.clearAllMocks();
  h.sistema.mockResolvedValue(checks('healthy', 'healthy'));
  h.datahub.mockResolvedValue(datahub('healthy'));
  // O estado anterior mora no módulo: sem recarregá-lo, um caso herdava o status do outro.
  vi.resetModules();
  servico = await import('@/services/healthAlertsService');
});
afterEach(() => servico.stop());

describe('healthAlertsService', () => {
  it('checkOnce com tudo saudável registra o estado e não notifica', async () => {
    await servico.checkOnce();
    expect(h.add).not.toHaveBeenCalled();
    expect(servico.getCurrentState()).toMatchObject({
      systemStatus: 'healthy',
      datahubStatus: 'healthy',
      failedDatabases: [],
    });
    expect(servico.getCurrentState().lastCheckAt).not.toBeNull();
  });

  it('notifica cada mudança de estado do sistema, uma vez', async () => {
    await servico.checkOnce();

    h.sistema.mockResolvedValue(checks('healthy', 'degraded', 'healthy'));
    await servico.checkOnce();
    expect(h.add).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Sistema: Degradado', type: 'warning', priority: 'medium', actionUrl: '/monitoring' }),
    );
    expect(emitidas()).toEqual(['Sistema: Degradado']);

    await servico.checkOnce();
    expect(emitidas(), 'estado repetido não notifica de novo').toEqual([]);

    h.sistema.mockResolvedValue(checks('down', 'down', 'healthy'));
    await servico.checkOnce();
    expect(h.add).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', priority: 'critical' }));
    expect(emitidas()).toEqual(['Sistema: Crítico']);

    h.sistema.mockResolvedValue(checks('healthy', 'degraded'));
    await servico.checkOnce();
    expect(emitidas()).toEqual(['Sistema: Recuperação parcial']);

    h.sistema.mockResolvedValue(checks('healthy', 'healthy'));
    await servico.checkOnce();
    expect(emitidas()).toEqual(['Sistema: Recuperado']);
  });

  it('banco fora é crítico mesmo com os demais checks de pé', async () => {
    h.sistema.mockResolvedValue({
      status: 'down',
      checks: {
        database: { status: 'down' },
        runtime: { status: 'healthy' },
        llm: { status: 'healthy' },
      },
    });
    await servico.checkOnce();
    expect(servico.getCurrentState().systemStatus).toBe('critical');
  });

  it('já ruim na primeira leitura também notifica', async () => {
    h.sistema.mockResolvedValue(checks('down', 'down'));
    await servico.checkOnce();
    expect(emitidas()).toEqual(['Sistema: Estado crítico']);
  });

  it('avisa quando um banco sai do ar e quando volta, sem repetir no meio', async () => {
    await servico.checkOnce();
    h.datahub.mockResolvedValue(datahub('degraded', false));
    await servico.checkOnce();
    expect(emitidas()).toEqual(['DataHub: Degradado', 'Banco offline: Gifts']);
    expect(servico.getCurrentState().failedDatabases).toEqual(['ref1']);

    await servico.checkOnce();
    expect(emitidas()).toEqual([]);

    h.datahub.mockResolvedValue(datahub('healthy'));
    await servico.checkOnce();
    expect(emitidas()).toEqual(['DataHub: Recuperado', 'Banco recuperado: Gifts']);
    expect(servico.getCurrentState().failedDatabases).toEqual([]);
  });

  it('falha ao ler a saúde do sistema não impede a do DataHub nem apaga o último estado', async () => {
    await servico.checkOnce();
    h.sistema.mockRejectedValue(new Error('rede'));
    h.datahub.mockResolvedValue(datahub('critical', false));
    await servico.checkOnce();
    expect(emitidas()).toEqual(['DataHub: Crítico', 'Banco offline: Gifts']);
    expect(servico.getCurrentState().systemStatus).toBe('healthy');
  });

  it('start checa na hora e a cada intervalo; stop para', async () => {
    vi.useFakeTimers();
    servico.start(60_000);
    expect(servico.getCurrentState().isPolling).toBe(true);
    expect(h.sistema).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(h.sistema).toHaveBeenCalledTimes(3);

    servico.stop();
    expect(servico.getCurrentState().isPolling).toBe(false);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(h.sistema).toHaveBeenCalledTimes(3);
  });

  it('start replaces previous timer', async () => {
    vi.useFakeTimers();
    servico.start(60_000);
    servico.start(30_000);
    h.sistema.mockClear();
    await vi.advanceTimersByTimeAsync(60_000);
    // Só o timer de 30 s: com o antigo vivo seriam 3.
    expect(h.sistema).toHaveBeenCalledTimes(2);
  });
});
