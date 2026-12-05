/**
 * Etapa 200 do docs/qa/04-PLANO.md: quem já tinha salvo um teto de custo de USD 50
 * (o schema antigo aceitava) tem de ser corrigido na LEITURA. Sem isso o valor
 * antigo continua no navegador do usuário e toda pesquisa segue sendo recusada
 * pela edge, que o limite em USD 20.
 */
import { describe, it, expect } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useResearchConfig } from '@/lib/researchConfig';

describe('useResearchConfig — valor salvo fora da faixa', () => {
  it('traz o teto de custo de 50 para 20 ao carregar do localStorage', async () => {
    window.localStorage.setItem(
      'oracle-research-config-v1',
      JSON.stringify({ maxCostUsd: 50, maxSources: 20, maxTokens: 60_000 }),
    );
    const { result } = renderHook(() => useResearchConfig());
    await waitFor(() => expect(result.current[0].maxCostUsd).toBe(20));
  });

  it('mantém valor válido intacto', async () => {
    window.localStorage.setItem(
      'oracle-research-config-v1',
      JSON.stringify({ maxCostUsd: 5, maxSources: 12 }),
    );
    const { result } = renderHook(() => useResearchConfig());
    await waitFor(() => expect(result.current[0].maxCostUsd).toBe(5));
    expect(result.current[0].maxSources).toBe(12);
  });
});
