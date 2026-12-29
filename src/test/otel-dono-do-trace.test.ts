/** `traces`/`spans` sem `user_id` ficam invisíveis pela RLS: o exportador precisa gravar o dono. */
import { describe, it, expect, vi, beforeAll } from 'vitest';

const inserts: Record<string, unknown> = {};
vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', () => ({
  createClient: () => ({
    from: (table: string) => ({
      insert: (rows: unknown) => {
        inserts[table] = rows;
        return Promise.resolve({ error: null });
      },
    }),
  }),
}));

beforeAll(() => {
  vi.stubGlobal('Deno', { env: { get: () => 'x' } });
});

describe('otel das edges', () => {
  it('usa o `user.id` gravado no span quando o handler não passa userId', async () => {
    const modulo = '../../supabase/functions/_shared/otel';
    const { startEdgeTrace } = await import(/* @vite-ignore */ modulo);
    const trace = startEdgeTrace(new Request('http://x'), { rootName: 'llm-gateway.handle' });
    trace.startSpan('auth.verify', 'auth').setAttribute('user.id', 'u-1');
    trace.end('ok');

    await vi.waitFor(() => expect(inserts.spans).toBeDefined());
    expect(inserts.traces).toMatchObject({ user_id: 'u-1' });
    expect(inserts.spans).toEqual([expect.objectContaining({ user_id: 'u-1' })]);
  });
});
