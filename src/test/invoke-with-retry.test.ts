import { describe, it, expect, vi } from 'vitest';
import { invokeWithRetry } from '@/lib/invokeWithRetry';

function fakeClient(responses: Array<{ data: unknown; error: unknown }>) {
  const invoke = vi.fn();
  for (const r of responses) invoke.mockResolvedValueOnce(r);
  return { client: { functions: { invoke } } as never, invoke };
}

describe('invokeWithRetry — retry só em erro transitório', () => {
  it('devolve o primeiro resultado quando não há erro', async () => {
    const { client, invoke } = fakeClient([{ data: { ok: true }, error: null }]);
    const res = await invokeWithRetry(client, 'edge-x', { body: { a: 1 } });
    expect(res).toEqual({ data: { ok: true }, error: null });
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('repete em erro transitório e devolve o sucesso', async () => {
    const { client, invoke } = fakeClient([
      { data: null, error: new Error('SUPABASE_EDGE_RUNTIME_ERROR') },
      { data: { ok: true }, error: null },
    ]);
    const res = await invokeWithRetry(client, 'edge-x', undefined, { baseDelayMs: 1 });
    expect(res).toEqual({ data: { ok: true }, error: null });
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('não repete em erro permanente e propaga o último erro', async () => {
    const { client, invoke } = fakeClient([
      { data: null, error: new Error('permission denied') },
      { data: { ok: true }, error: null },
    ]);
    const res = await invokeWithRetry(client, 'edge-x', undefined, { baseDelayMs: 1 });
    expect(res.error?.message).toBe('permission denied');
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('esgota as tentativas e devolve o último erro transitório', async () => {
    const err = new Error('Service is temporarily unavailable');
    const { client, invoke } = fakeClient([
      { data: null, error: err },
      { data: null, error: err },
      { data: null, error: err },
    ]);
    const res = await invokeWithRetry(client, 'edge-x', undefined, { baseDelayMs: 1, retries: 2 });
    expect(res.error).toBe(err);
    expect(invoke).toHaveBeenCalledTimes(3);
  });
});
