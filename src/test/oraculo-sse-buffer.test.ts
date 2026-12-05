/**
 * Etapa 244 do `docs/qa/04-PLANO.md` (ORA-SSE-01).
 *
 * O leitor de SSE do Oráculo decodificava sem `{ stream: true }`, não guardava o
 * resto da linha entre pacotes e chamava `JSON.parse` sem `try`. Uma linha
 * `data: {...}` partida em dois pedaços de rede lançava — derrubando a resposta
 * já construída e refazendo a consulta inteira (custo de LLM).
 *
 * O que se tranca aqui: evento partido entre pacotes é processado, evento
 * ilegível é ignorado sem derrubar o fluxo, e o último evento sobrevive.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('sonner', () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/oracleHistory', () => ({ saveOracleHistory: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } },
}));

import { useOracleStore } from '@/stores/oracleStore';

function resposta(partes: string[]) {
  const enc = new TextEncoder();
  let i = 0;
  return {
    ok: true,
    body: {
      getReader: () => ({
        read: async () =>
          i < partes.length
            ? { done: false, value: enc.encode(partes[i++]) }
            : { done: true, value: undefined },
      }),
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  useOracleStore.setState({
    query: 'teste',
    isRunning: false,
    abortController: null,
    error: null,
    results: null,
  } as never);
});
afterEach(() => vi.unstubAllGlobals());

describe('oráculo — leitura de SSE respeita fronteira de pacote', () => {
  it('processa evento partido entre dois pacotes sem lançar', async () => {
    const evento = JSON.stringify({ type: 'stage', data: { stage: 2, label: 'Revisão' } });
    // Corta no meio do JSON: pacote 1 leva `data: {"ty`, pacote 2 leva o resto.
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(resposta([`data: ${evento.slice(0, 12)}`, `${evento.slice(12)}\n`])),
    );

    await useOracleStore.getState().submitQuery();

    const s = useOracleStore.getState();
    expect(s.error).toBeNull();
    expect(s.currentStage).toBe(2);
  });

  it('linha ilegível é ignorada sem derrubar a resposta já construída', async () => {
    const ok1 = JSON.stringify({ type: 'stage', data: { stage: 1, label: 'Coleta' } });
    const ok2 = JSON.stringify({ type: 'stage', data: { stage: 3, label: 'Final' } });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(resposta([`data: ${ok1}\n`, 'data: {lixo\n', `data: ${ok2}\n`])),
    );

    await useOracleStore.getState().submitQuery();

    const s = useOracleStore.getState();
    expect(s.error).toBeNull();
    expect(s.currentStage).toBe(3);
  });

  it('o último evento sobrevive mesmo sem quebra de linha no fim', async () => {
    const evento = JSON.stringify({ type: 'stage', data: { stage: 4, label: 'Último' } });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(resposta([`data: ${evento}`])));

    await useOracleStore.getState().submitQuery();

    expect(useOracleStore.getState().currentStage).toBe(4);
  });
});
