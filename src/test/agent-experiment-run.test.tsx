/**
 * Experimentos de agente: a execução chama o gateway com a variante e grava o run
 * com os campos que a RLS de INSERT exige (user_id e workspace_id).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { getSharedSupabaseMock } from './utils/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabase: m.getSharedSupabaseMock('exp-local').client };
});
vi.mock('@/integrations/supabase/externalClient', async () => {
  const m = await import('./utils/supabaseMock');
  return { supabaseExternal: m.getSharedSupabaseMock('exp-external').client };
});

import { useRunExperiment, type AgentExperiment } from '@/hooks/useAgentExperiments';

const external = getSharedSupabaseMock('exp-external');
const local = getSharedSupabaseMock('exp-local');
const invoke = vi.fn();

beforeEach(() => {
  external.reset();
  local.reset();
  (local.client.auth as { getUser: ReturnType<typeof vi.fn> }).getUser = vi
    .fn()
    .mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
  (external.client as { functions: unknown }).functions = { invoke };
  invoke.mockReset().mockResolvedValue({
    data: { content: 'ola', tokens: { prompt: 3, completion: 2 }, cost_usd: 0.01, latency_ms: 50 },
    error: null,
  });
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe('useRunExperiment', () => {
  it('aplica a variante sorteada e grava o run', async () => {
    external.setTableResult('agents', {
      data: { model: 'm-base', config: { system_prompt: 'base' }, workspace_id: 'ws1' },
      error: null,
    });
    // O run nasce no inquilino do experimento, lido do banco.
    external.setTableResult('agent_experiments', { data: { workspace_id: 'ws1' }, error: null });
    const experiment = {
      id: 'e1',
      agent_id: 'a1',
      workspace_id: 'ws1',
      traffic_split: 100,
      variant_a_config: { temperature: 0.2 },
      variant_b_config: {},
    } as unknown as AgentExperiment;

    const { result } = renderHook(() => useRunExperiment(), { wrapper });
    result.current.mutate({ experiment, input: 'oi' });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(invoke).toHaveBeenCalledWith('llm-gateway', {
      body: expect.objectContaining({
        model: 'm-base',
        temperature: 0.2,
        messages: [
          { role: 'system', content: 'base' },
          { role: 'user', content: 'oi' },
        ],
      }),
    });
    expect(external.calls.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        experiment_id: 'e1',
        variant: 'a',
        user_id: 'u1',
        workspace_id: 'ws1',
        tokens_input: 3,
        cost_usd: 0.01,
      }),
    );
  });
});
