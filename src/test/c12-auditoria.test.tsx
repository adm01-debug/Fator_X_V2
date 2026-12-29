import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, renderHook } from '@testing-library/react';

const m = vi.hoisted(() => ({
  brain: vi.fn(),
  addMemory: vi.fn(),
  invokeMemoryManager: vi.fn(),
}));
vi.mock('@/services/cerebroService', () => ({ invokeCerebroBrain: m.brain }));
vi.mock('@/services/memoryService', () => ({
  addMemory: m.addMemory,
  invokeMemoryManager: m.invokeMemoryManager,
}));
vi.mock('@/integrations/supabase/externalClient', async () => {
  const s = await import('./utils/supabaseMock');
  return { supabaseExternal: s.getSharedSupabaseMock('c12').client };
});

import { AutoExtractionTab } from '@/components/super-cerebro/AutoExtractionTab';
import { useBillingData } from '@/hooks/useBillingData';
import { getSharedSupabaseMock } from './utils/supabaseMock';
import { checkProvider, overallStatus } from '../../supabase/functions/health-check/providers';

const db = getSharedSupabaseMock('c12');

describe('auto-extração', () => {
  it('regras são salvas pela memory-manager como memória procedural', async () => {
    m.brain.mockResolvedValue({ extracted: 'Pedido acima de 50 mil exige aprovação' });
    m.invokeMemoryManager.mockResolvedValue({ ok: true });
    Element.prototype.scrollIntoView = vi.fn();
    render(<AutoExtractionTab />);

    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' });
    fireEvent.click(await screen.findByRole('option', { name: /Regras de negócio/ }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'texto' } });
    fireEvent.click(screen.getByRole('button', { name: /Extrair/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Salvar na Memória/ }));

    await waitFor(() =>
      expect(m.invokeMemoryManager).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'add', memory_type: 'procedural' }),
      ),
    );
    expect(m.addMemory).not.toHaveBeenCalled();
  });
});

describe('useBillingData', () => {
  it('conta interações só do agente', async () => {
    db.reset();
    db.setResult({ data: [], error: null, count: 14 });
    const { result } = renderHook(() => useBillingData('agente-1'));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(db.calls.from).toHaveBeenCalledWith('agent_traces');
    expect(db.calls.eq).toHaveBeenCalledWith('agent_id', 'agente-1');
    expect(result.current.interactionsPerDay).toBe(2);
  });

  it('sem agente salvo não consulta o consumo dos outros', async () => {
    db.reset();
    const { result } = renderHook(() => useBillingData(undefined));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(db.calls.select).not.toHaveBeenCalled();
  });
});

describe('health-check: provedores', () => {
  it('falha vira degraded; sem chave vira unknown e não derruba o geral', async () => {
    const falha = await checkProvider('u', 'k', async () => ({ ok: false, status: 401 }));
    expect(falha).toMatchObject({ status: 'degraded', error: 'HTTP 401' });

    const semChave = await checkProvider('u', undefined, async () => ({ ok: true, status: 200 }));
    expect(semChave.status).toBe('unknown');

    expect(overallStatus({ database: { status: 'healthy' }, hf: semChave })).toBe('healthy');
    expect(overallStatus({ database: { status: 'healthy' }, llm: falha })).toBe('degraded');
    expect(overallStatus({ database: { status: 'down' } })).toBe('down');
  });
});
