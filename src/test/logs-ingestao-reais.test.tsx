import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 131 do `docs/qa/04-PLANO.md` (achado UI-MOCK-01).
 *
 * `IngestionLogsPanel` declarava `mockLogs` com 5 entradas inventadas — timestamps
 * de `2024-05-11`, "15 páginas extraídas, 4 tabelas detectadas", "Falha na conexão
 * com Pinecone" — e ficava montado na coluna lateral da aba principal da página de
 * Conhecimento. Aparecia para quem abrisse a página, sem clicar em nada, e parecia
 * histórico. O rodapé afirmava "Pipeline Health — 99.8% Nominal".
 */
const listIngestions = vi.fn();
const listIngestionEvents = vi.fn();
const subscribeIngestionEvents = vi.fn((_id: string, _aoEvento: unknown) => () => {});

vi.mock('@/services/documentIngestionService', () => ({
  listIngestions: (...a: unknown[]) => listIngestions(...a),
  listIngestionEvents: (...a: unknown[]) => listIngestionEvents(...a),
  subscribeIngestionEvents: (id: string, aoEvento: unknown) =>
    subscribeIngestionEvents(id, aoEvento),
}));

const { IngestionLogsPanel } = await import('@/components/knowledge/IngestionLogsPanel');

function montar(props: { ingestionId?: string | null } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <IngestionLogsPanel {...props} />
    </QueryClientProvider>,
  );
}

const INGESTAO = { id: 'ing-1', filename: 'contrato-2026.pdf' };
const EVENTO = {
  id: 'ev-1',
  ingestion_id: 'ing-1',
  user_id: 'u-1',
  status: 'chunking' as const,
  progress_pct: 40,
  message: 'Segmentando o documento',
  metadata: { chunks: 12 },
  created_at: '2026-12-02T12:00:00.000Z',
};

describe('IngestionLogsPanel — eventos reais, não log inventado', () => {
  beforeEach(() => {
    listIngestions.mockReset();
    listIngestionEvents.mockReset();
    subscribeIngestionEvents.mockClear();
  });

  it('usa a ingestão mais recente quando nenhuma é passada, e diz qual é', async () => {
    listIngestions.mockResolvedValue([INGESTAO]);
    listIngestionEvents.mockResolvedValue([EVENTO]);
    montar();
    expect(await screen.findByText('contrato-2026.pdf')).toBeTruthy();
    await waitFor(() => expect(listIngestionEvents).toHaveBeenCalledWith('ing-1'));
    expect(screen.getByText(/Segmentando o documento/)).toBeTruthy();
    // status e progresso vêm do evento, não de estágio inventado
    expect(screen.getByText(/chunking · 40%/)).toBeTruthy();
    // e assina os eventos novos, então o badge "Ao vivo" é verdade
    expect(subscribeIngestionEvents).toHaveBeenCalled();
    expect(screen.getByText('Ao vivo')).toBeTruthy();
  });

  it('respeita a ingestão passada por prop, sem buscar a lista', async () => {
    listIngestionEvents.mockResolvedValue([EVENTO]);
    montar({ ingestionId: 'ing-99' });
    await waitFor(() => expect(listIngestionEvents).toHaveBeenCalledWith('ing-99'));
    expect(listIngestions).not.toHaveBeenCalled();
  });

  it('estado vazio quando não existe ingestão nenhuma', async () => {
    listIngestions.mockResolvedValue([]);
    montar();
    expect(await screen.findByText(/Nenhuma ingestão ainda/i)).toBeTruthy();
    expect(listIngestionEvents).not.toHaveBeenCalled();
  });

  it('estado vazio quando a ingestão não tem evento', async () => {
    listIngestions.mockResolvedValue([INGESTAO]);
    listIngestionEvents.mockResolvedValue([]);
    montar();
    expect(await screen.findByText(/Nenhum evento para esta ingestão/i)).toBeTruthy();
  });

  it('mostra o erro de leitura em vez de painel mudo', async () => {
    listIngestions.mockResolvedValue([INGESTAO]);
    listIngestionEvents.mockRejectedValue(new Error('permission denied'));
    montar();
    expect(await screen.findByText(/Não foi possível ler os eventos/i)).toBeTruthy();
    expect(screen.getByText(/permission denied/)).toBeTruthy();
  });

  it('o arquivo não tem mais log inventado nem métrica literal', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'src/components/knowledge/IngestionLogsPanel.tsx'),
      'utf-8',
    )
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
      .replace(/\/\/[^\n]*/g, '');
    expect(src, 'mockLogs voltou ao arquivo').not.toMatch(/mockLogs/);
    expect(src, 'os timestamps de 2024 voltaram').not.toMatch(/2024-05-11/);
    expect(src, 'a falha inventada do Pinecone voltou').not.toMatch(/Pinecone/);
    expect(src, 'a métrica literal de saúde do pipeline voltou').not.toMatch(/99\.8%|Nominal/);
    expect(src).toMatch(/listIngestionEvents\(/);
    expect(src).toMatch(/subscribeIngestionEvents\(/);
  });
});
