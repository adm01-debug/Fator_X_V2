/** Fila: item preso volta para a fila (QW-f) e dois workers não apagam a conta um do outro (QW-d). */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { carregarEdge, estado, limparEstado, pedido, type Linha } from './lote2-e2-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e2-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e2-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e2-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', async () => (await import('./lote2-e2-suporte')).modBase64); // prettier-ignore
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e2-suporte')).modTelemetria); // prettier-ignore
// Cota por minuto não é o assunto destes testes.
vi.mock('../../supabase/functions/_shared/rate-limiter.ts', async (original) => ({
  ...(await original<object>()),
  checkRateLimit: () => ({ allowed: true, remaining: 1, resetMs: 0 }),
}));

const WS = '22222222-2222-4222-8222-222222222222';
const EU = '44444444-4444-4444-8444-444444444444';
const eu = `Bearer usuario:${EU}`;
const FILA = '55555555-5555-4555-8555-555555555555';

const rodar = async () => {
  const worker = await carregarEdge('queue-worker');
  return (await (await worker(pedido({}, eu))).json()) as Linha;
};
const item = (id: string, resto: Linha = {}): Linha => ({
  id,
  queue_id: FILA,
  status: 'pending',
  payload: {},
  attempt: 0,
  max_retries: 3,
  locked_until: null,
  ...resto,
});
const daFila = (id: string) => estado.tabelas.queue_items.find((i) => i.id === id)!;
const PASSADO = '2026-01-01T00:00:00.000Z';
const FUTURO = '2999-01-01T00:00:00.000Z';

beforeEach(() => {
  limparEstado();
  estado.tabelas = {
    workspace_members: [{ id: 'm1', user_id: EU, workspace_id: WS }],
    task_queues: [
      { id: FILA, name: 'f', workspace_id: WS, is_paused: false, max_concurrency: 1, processed_count: 10, failed_count: null }, // prettier-ignore
    ],
    queue_items: [],
  };
});

describe('queue-worker', () => {
  it('item com a trava vencida volta a rodar em vez de ocupar a vaga para sempre', async () => {
    estado.tabelas.queue_items = [
      item('preso', { status: 'processing', attempt: 1, locked_until: PASSADO }),
    ];
    expect(await rodar()).toMatchObject({ results: [{ successes: 1 }] });
    expect(daFila('preso')).toMatchObject({ status: 'completed', attempt: 2 });
  });

  it('sem tentativas restantes vai para dead letter; trava ainda válida não é tocada', async () => {
    estado.tabelas.queue_items = [
      item('esgotado', { status: 'processing', attempt: 3, locked_until: PASSADO }),
      item('rodando', { status: 'processing', attempt: 1, locked_until: FUTURO }),
    ];
    await rodar();
    expect(daFila('esgotado')).toMatchObject({ status: 'dead_letter' });
    expect(daFila('rodando')).toMatchObject({ status: 'processing', attempt: 1 });
  });

  it('a soma de outro worker durante o lote não é apagada', async () => {
    estado.tabelas.queue_items = [item('a')];
    const fila = estado.tabelas.task_queues[0];
    let interferiu = false;
    // Outro worker soma 5 logo depois da leitura desta soma.
    Object.defineProperty(fila, 'processed_count', {
      configurable: true,
      enumerable: true,
      get() {
        return this.contagem ?? 10;
      },
      set(v: number) {
        this.contagem = v;
      },
    });
    const atualizar = estado.gravacoes.push.bind(estado.gravacoes);
    estado.gravacoes.push = (...g) => {
      if (!interferiu && g[0].tabela === 'task_queues') {
        interferiu = true;
        fila.processed_count = 15;
      }
      return atualizar(...g);
    };
    await rodar();
    expect(fila.processed_count).toBe(16);
    expect(fila).toMatchObject({ failed_count: 0, current_size: 0 });
  });
});
