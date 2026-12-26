/**
 * cronSchedulerService — fuso de São Paulo.
 *
 * O serviço calculava o offset de `America/Sao_Paulo` à mão, aplicando horário
 * de verão brasileiro — extinto em 2019. De outubro a fevereiro devolvia UTC-2
 * contra UTC-3 real, e todo agendamento desse período disparava 1h adiantado.
 *
 * Além disso `createSchedule` calculava a primeira execução sem fuso (UTC) mas
 * gravava `timezone` na linha: o agendamento nascia discordante de si mesmo.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('cron-tz-local').client };
});
vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('cron-tz-external').client };
});
vi.mock('@/lib/agentService', () => ({
  getWorkspaceId: vi.fn(async () => 'ws-teste'),
}));

import {
  getNextCronRun,
  createSchedule,
  updateSchedule,
  recordExecution,
} from '@/services/cronSchedulerService';

const local = getSharedSupabaseMock('cron-tz-local');
const db = getSharedSupabaseMock('cron-tz-external');

/** Hora do relógio de São Paulo para um instante UTC, pelo tzdata do runtime. */
function horaEmSaoPaulo(d: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    hour12: false,
  }).format(d);
}

beforeEach(() => {
  local.reset();
  db.reset();
});

describe('cronSchedulerService — offset de São Paulo vem do tzdata', () => {
  // Datas onde o cálculo manual aplicava horário de verão (UTC-2) e errava 1h.
  const datasQueQuebravam = ['2026-12-23', '2026-01-15', '2026-02-20', '2026-10-20', '2026-11-10'];

  it.each(datasQueQuebravam)('%s: "0 9 * * *" cai às 09h de São Paulo (UTC-3)', (dia) => {
    const agora = new Date(`${dia}T12:30:00Z`); // 09:30 em São Paulo
    const next = getNextCronRun('0 9 * * *', agora, 'America/Sao_Paulo');
    expect(horaEmSaoPaulo(next)).toBe('09');
    expect(next.getUTCHours()).toBe(12); // 09h UTC-3 = 12h UTC
  });

  it('julho (nunca teve horário de verão) continua UTC-3', () => {
    const agora = new Date('2026-07-15T12:30:00Z');
    const next = getNextCronRun('0 9 * * *', agora, 'America/Sao_Paulo');
    expect(horaEmSaoPaulo(next)).toBe('09');
    expect(next.getUTCHours()).toBe(12);
  });
});

describe('cronSchedulerService — createSchedule', () => {
  it('calcula a primeira execução no mesmo fuso que grava na linha', async () => {
    db.setTableResult('cron_schedules', { data: { id: 'cs-1' }, error: null });

    await createSchedule({
      name: 'Relatório diário',
      frequency: 'cron',
      cron_expression: '0 9 * * *',
      target_type: 'agent',
      target_id: 'agent-1',
    });

    const payload = db.calls.insert.mock.calls[0][0] as {
      timezone: string;
      next_run_at: string;
    };
    expect(payload.timezone).toBe('America/Sao_Paulo');
    expect(horaEmSaoPaulo(new Date(payload.next_run_at))).toBe('09');
  });
});

describe('cronSchedulerService — reagendamento mantém o fuso', () => {
  const linha = {
    id: 'cs-1',
    cron_expression: '0 9 * * *',
    timezone: 'America/Sao_Paulo',
    run_count: 1,
    max_runs: null,
    interval_seconds: null,
  };

  it('recordExecution reagenda às 09h de São Paulo em execuções consecutivas', async () => {
    db.setTableResult('cron_schedule_executions', { data: { id: 'ex-1' }, error: null });
    db.setTableResult('cron_schedules', { data: linha, error: null });

    const horas: string[] = [];
    for (let execucao = 0; execucao < 2; execucao++) {
      db.calls.update.mockClear();
      await recordExecution('cs-1', 'success');
      const payload = db.calls.update.mock.calls[0][0] as { next_run_at: string };
      horas.push(horaEmSaoPaulo(new Date(payload.next_run_at)));
    }

    // Sem o fuso, o reagendamento voltava para 09:00Z — 06h de São Paulo.
    expect(horas).toEqual(['09', '09']);
  });

  it('updateSchedule reagenda no fuso que a própria linha guarda', async () => {
    db.setTableResult('cron_schedules', { data: linha, error: null });

    await updateSchedule('cs-1', { cron_expression: '0 9 * * *' });

    const payload = db.calls.update.mock.calls[0][0] as { next_run_at: string };
    expect(horaEmSaoPaulo(new Date(payload.next_run_at))).toBe('09');
    expect(new Date(payload.next_run_at).getUTCHours()).toBe(12);
  });
});
