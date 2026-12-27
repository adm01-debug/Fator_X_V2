/**
 * O drill de DR não restaura nada: não pode gravar RPO sorteado nem registrar
 * o resultado como se fosse um restore real. Roda o handler da edge com o
 * supabase-js e o runtime Deno simulados.
 */
import { describe, it, expect, vi } from 'vitest';

type Chamada = { fn: string; args: Record<string, unknown> };
const chamadas: Chamada[] = [];

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      chamadas.push({ fn, args });
      return { data: null, error: null };
    },
    from: (tabela: string) => {
      const resposta =
        tabela === 'dr_drills'
          ? { data: { id: 'd1', rto_target_seconds: 300, rpo_target_seconds: 60 } }
          : tabela === 'dr_snapshots'
            ? { data: [{ table_name: 'agents', row_count: 10 }] }
            : { count: 10 };
      const query = {
        select: () => query,
        eq: () => query,
        single: () => query,
        then: (ok: (r: unknown) => unknown) => Promise.resolve(resposta).then(ok),
      };
      return query;
    },
  }),
}));

vi.mock('../../supabase/functions/_shared/mod.ts', async () => ({
  z: (await import('zod')).z,
  RATE_LIMITS: { heavy: {} },
  checkRateLimit: async () => ({ allowed: true }),
  createRateLimitResponse: () => new Response(null, { status: 429 }),
  getRateLimitIdentifier: () => 'teste',
  requireEnv: (nome: string) => nome,
  // A edge valida pelo contrato v1; aqui ele roda de verdade, sem o envelope 422.
  parseBody: async (req: Request, contratos: { v1: { parse: (v: unknown) => unknown } }) => ({
    data: contratos.v1.parse(await req.json()),
    error: null,
  }),
}));
vi.mock('../../supabase/functions/_shared/cors.ts', () => ({ getCorsHeaders: () => ({}) }));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', () => ({
  handlerComTelemetria: (_nome: string, handler: unknown) => handler,
}));

describe('dr-orchestrator', () => {
  it('não inventa RPO e marca o drill como simulação', async () => {
    let handler: (req: Request) => Promise<Response> = async () => new Response();
    vi.stubGlobal('Deno', { serve: (h: typeof handler) => (handler = h) });
    // Caminho em variável: um import literal levaria a edge Deno para o tsc do app.
    const edge = '../../supabase/functions/dr-orchestrator/index.ts';
    await import(/* @vite-ignore */ edge);

    const res = await handler(
      new Request('https://edge.local', {
        method: 'POST',
        headers: { Authorization: 'Bearer t' },
        body: JSON.stringify({ drill_id: '00000000-0000-4000-8000-000000000001' }),
      }),
    );

    expect(await res.json()).toMatchObject({
      status: 'completed',
      rpo_actual: null,
      simulated: true,
    });

    const fecho = chamadas.find((c) => c.fn === 'complete_dr_drill')!.args;
    expect(fecho.p_actual_rpo_seconds).toBeNull();
    expect(fecho.p_error_message).toMatch(/Simulação/);

    const passos = chamadas.filter((c) => c.fn === 'record_dr_step').map((c) => c.args);
    for (const step of ['isolate', 'restore']) {
      expect(passos.filter((p) => p.p_step === step).map((p) => p.p_status)).toEqual([
        'started',
        'skipped',
      ]);
    }
    expect(JSON.stringify(passos)).not.toMatch(/rows_restored/);
  });
});
