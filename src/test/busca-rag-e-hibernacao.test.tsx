import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapas 138 e 139 do `docs/qa/04-PLANO.md` (achado UI-MOCK-01).
 *
 *  - `RAGModule` "simulava" a busca com `setTimeout` + dois trechos fixos e
 *    scores 0.89/0.76. Agora chama `semantic-search` de verdade.
 *  - `DeployModule` mostrava um gráfico "Tráfego por Canal (Simulado)" com
 *    números fixos. Gráfico removido.
 *  - `HibernatedDatabasesPanel` tinha a lista de bancos escrita no front.
 */
const semanticSearch = vi.fn();

vi.mock('@/services/searchService', () => ({
  semanticSearch: (...a: unknown[]) => semanticSearch(...a),
}));

// Radix (Slider/Tooltip) usa ResizeObserver, ausente no jsdom.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const agent = {
  rag_sources: [
    { id: 'kb-1', name: 'Base Oficina', enabled: true },
  ],
};

vi.mock('@/stores/agentBuilderStore', () => ({
  useAgentBuilderStore: (sel: (s: unknown) => unknown) =>
    sel({ agent, updateAgent: vi.fn() }),
}));

const { RAGModule } = await import('@/components/agent-builder/modules/RAGModule');

/** Há cards com role="button" na tela; o botão da busca é o único <button> com o texto. */
function botaoBuscar() {
  return screen
    .getAllByRole('button', { name: /Buscar/i })
    .find((el) => el.tagName === 'BUTTON') as HTMLElement;
}

beforeEach(() => semanticSearch.mockReset());

describe('RAGModule busca na base real', () => {
  it('mostra os trechos retornados pelo semantic-search', async () => {
    semanticSearch.mockResolvedValue({
      results: [
        {
          chunk_id: 'c1',
          document_id: 'd1',
          document_title: 'Manual do Cliente',
          source_url: null,
          content: 'Trecho real sobre cancelamento.',
          similarity: 0.91,
          matched_via: 'vector',
        },
      ],
      cached: false,
      total: 1,
    });

    render(<RAGModule />);
    await userEvent.type(
      screen.getByPlaceholderText(/Digite uma pergunta/i),
      'como cancelo',
    );
    await userEvent.click(botaoBuscar());

    await waitFor(() => expect(screen.getByText(/Trecho real sobre cancelamento/)).toBeTruthy());
    expect(semanticSearch).toHaveBeenCalledWith('como cancelo', {
      knowledgeBaseId: 'kb-1',
      topK: 3,
    });
    expect(screen.getByText(/Manual do Cliente/)).toBeTruthy();
  });

  it('mostra vazio e erro em vez de inventar trechos', async () => {
    semanticSearch.mockRejectedValueOnce(new Error('não autorizado'));
    render(<RAGModule />);
    await userEvent.type(screen.getByPlaceholderText(/Digite uma pergunta/i), 'x');
    await userEvent.click(botaoBuscar());
    await waitFor(() => expect(screen.getByText(/A busca falhou: não autorizado/)).toBeTruthy());

    semanticSearch.mockResolvedValueOnce({ results: [], cached: false, total: 0 });
    await userEvent.click(botaoBuscar());
    await waitFor(() =>
      expect(screen.getByText(/Nenhum trecho da base do agente corresponde/)).toBeTruthy(),
    );
  });

  it('não tem mais mockResults, setTimeout nem o rótulo de simulação', () => {
    const src = readFileSync(
      resolve(__dirname, '../components/agent-builder/modules/RAGModule.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/mockResults/);
    expect(src).not.toMatch(/Simulaç/);
    expect(src).not.toMatch(/Documentação\.pdf/);
  });
});

describe('mocks de painel saíram do código', () => {
  it('DeployModule não exibe tráfego por canal inventado', () => {
    const src = readFileSync(
      resolve(__dirname, '../components/agent-builder/modules/DeployModule.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/channelTraffic/);
    expect(src).not.toMatch(/Simulado/);
  });

  it('HibernatedDatabasesPanel não carrega a lista de bancos no fonte', () => {
    const src = readFileSync(
      resolve(__dirname, '../components/datahub/HibernatedDatabasesPanel.tsx'),
      'utf8',
    );
    expect(src).not.toMatch(/xyykivpcdbfukaongpbw/);
    expect(src).not.toMatch(/KNOWN_HIBERNATED/);
    expect(src).toMatch(/VITE_DATAHUB_MONITORED_REFS/);
  });
});

/**
 * Achado 139-B: o painel marcava `hibernated_since: null` sempre e o botão
 * dizia "Reativar". Os dois pontos escondiam o defeito — quando o envio da
 * edge function dava certo mas o banco estava fora do ar, o corpo trazia
 * `ok:false`/`hibernated:true` e o painel pintava o banco como ativo.
 */
describe('HibernatedDatabasesPanel — desfecho real do health_check', () => {
  const invoke = vi.fn();

  beforeEach(() => {
    invoke.mockReset();
    vi.resetModules();
    vi.doMock('@/integrations/supabase/externalClient', () => ({
      supabaseExternal: { functions: { invoke: (...a: unknown[]) => invoke(...a) } },
    }));
    vi.stubEnv(
      'VITE_DATAHUB_MONITORED_REFS',
      JSON.stringify([{ project_ref: 'ref-a', name: 'Banco A' }]),
    );
  });

  async function renderizar() {
    const { HibernatedDatabasesPanel } = await import(
      '@/components/datahub/HibernatedDatabasesPanel'
    );
    const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <HibernatedDatabasesPanel />
      </QueryClientProvider>,
    );
  }

  it('health_check com ok:false não conta como banco ativo', async () => {
    invoke.mockResolvedValue({ data: { ok: false, hibernated: true }, error: null });
    await renderizar();

    await waitFor(() => expect(screen.getByText(/1 de 1 hibernado/)).toBeInTheDocument());
    expect(screen.getByText(/Inalcançável desde/)).toBeInTheDocument();
    expect(screen.queryByText(/Todos os bancos conhecidos estão ativos/)).toBeNull();
  });

  it('health_check com ok:true conta como ativo', async () => {
    invoke.mockResolvedValue({ data: { ok: true, table_count: 7 }, error: null });
    await renderizar();

    await waitFor(() => expect(screen.getByText(/0 de 1 hibernado/)).toBeInTheDocument());
    expect(screen.getByText(/Todos os bancos conhecidos estão ativos/)).toBeInTheDocument();
    expect(screen.queryByText(/Inalcançável desde/)).toBeNull();
  });
});