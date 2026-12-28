/**
 * Contrato do `useGuardrails` — etapa 246 (HK-GUARD-01).
 *
 * O defeito que este arquivo tranca: com `catch { return true; }`, uma
 * indisponibilidade do serviço de guardrail devolvia "permitido". O painel de
 * teste exibia "Aprovado pelo ML" sem nada ter sido avaliado, e `lastCheck`
 * seguia com o valor da verificação anterior. Agora o terceiro estado
 * (`unavailable`) é representável e quem chama é obrigado a tratá-lo.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { GuardrailResponse } from '@/services/guardrailsMLService';

const checkInput = vi.fn();
const checkOutput = vi.fn();
const loggerError = vi.fn();

vi.mock('@/services/guardrailsMLService', () => ({
  checkInput: (...a: unknown[]) => checkInput(...a),
  checkOutput: (...a: unknown[]) => checkOutput(...a),
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    error: (...a: unknown[]) => loggerError(...a),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

import { useGuardrails } from '@/hooks/useGuardrails';

function resposta(allowed: boolean, blocked = 0): GuardrailResponse {
  return {
    allowed,
    direction: 'input',
    results: [],
    blocked_count: blocked,
    version: 'test',
  };
}

describe('useGuardrails', () => {
  beforeEach(() => {
    checkInput.mockReset();
    checkOutput.mockReset();
    loggerError.mockReset();
  });

  it('allowed quando o serviço aprova', async () => {
    checkInput.mockResolvedValue(resposta(true));
    const { result } = renderHook(() => useGuardrails());
    const v = await act(() => result.current.validateInput('oi'));
    expect(v).toEqual({ status: 'allowed', result: expect.objectContaining({ allowed: true }) });
    expect(loggerError).not.toHaveBeenCalled();
  });

  it('blocked quando o serviço bloqueia, com o número de violações', async () => {
    checkOutput.mockResolvedValue(resposta(false, 2));
    const { result } = renderHook(() => useGuardrails());
    const v = await act(() => result.current.validateOutput('x'));
    expect(v.status).toBe('blocked');
    if (v.status === 'blocked') expect(v.result.blocked_count).toBe(2);
  });

  it('unavailable quando o serviço rejeita — nunca "permitido"', async () => {
    checkInput.mockRejectedValue(new Error('502 do gateway'));
    const { result } = renderHook(() => useGuardrails());
    const v = await act(() => result.current.validateInput('texto'));
    expect(v).toEqual({ status: 'unavailable', error: '502 do gateway' });
    expect(loggerError).toHaveBeenCalledTimes(1);
    expect(result.current.lastCheck).toBeNull();
  });

  it('unavailable também quando o erro não é Error', async () => {
    checkOutput.mockRejectedValue('string solta');
    const { result } = renderHook(() => useGuardrails());
    const v = await act(() => result.current.validateOutput('x'));
    expect(v).toEqual({ status: 'unavailable', error: 'string solta' });
  });

  it('a falha apaga o veredito anterior (o defeito do painel)', async () => {
    checkInput.mockResolvedValueOnce(resposta(true));
    const { result } = renderHook(() => useGuardrails());
    await act(() => result.current.validateInput('1'));
    expect(result.current.lastCheck).not.toBeNull();

    checkInput.mockRejectedValueOnce(new Error('fora'));
    const v = await act(() => result.current.validateInput('2'));
    expect(v.status).toBe('unavailable');
    expect(result.current.lastCheck).toBeNull();
  });
});
