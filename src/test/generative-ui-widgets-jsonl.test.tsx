import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GenerativeUI } from '@/components/shared/GenerativeUI';
import { parseWidgets } from '@/lib/a2ui';

const streamMock = vi.fn();
vi.mock('@/hooks/useStreamingResponse', () => ({
  useStreamingResponse: () => ({
    text: '',
    tokens: 0,
    isStreaming: false,
    isComplete: false,
    error: null,
    latencyMs: 0,
    toolCalls: [],
    stream: streamMock,
    cancel: vi.fn(),
    reset: vi.fn(),
  }),
}));

import { StreamingChat } from '@/components/shared/StreamingChat';

describe('parseWidgets — contrato JSONL', () => {
  it('extrai widgets de um bloco a2ui e remove o bloco do texto', () => {
    const bruto = [
      'Segue o resumo:',
      '```a2ui',
      '{"type":"chart","title":"Custo por dia","data":{"series":[{"label":"seg","value":10}]}}',
      '{"type":"list","data":{"items":["a","b"]}}',
      '```',
      'Fim.',
    ].join('\n');

    const { text, widgets } = parseWidgets(bruto);

    expect(widgets).toHaveLength(2);
    expect(widgets[0].type).toBe('chart');
    expect(widgets[1].type).toBe('list');
    expect(text).toContain('Segue o resumo:');
    expect(text).toContain('Fim.');
    expect(text).not.toContain('```a2ui');
  });

  it('ignora linha malformada sem perder os widgets válidos', () => {
    const bruto =
      '```a2ui\n{nao-e-json}\n{"type":"alert","data":{"severity":"info","message":"ok"}}\n```';

    const { widgets } = parseWidgets(bruto);

    expect(widgets).toHaveLength(1);
    expect(widgets[0].type).toBe('alert');
  });

  it('texto sem bloco a2ui volta intacto e sem widgets', () => {
    const { text, widgets } = parseWidgets('Somente texto.');

    expect(text).toBe('Somente texto.');
    expect(widgets).toEqual([]);
  });
});

describe('GenerativeUI — widgets que antes caíam no placeholder', () => {
  it('renderiza list, chart e form sem placeholder', () => {
    render(
      <GenerativeUI
        onAction={vi.fn()}
        widgets={[
          {
            type: 'list',
            title: 'Pendências',
            data: { items: ['Falta NF', { label: 'Falta CTE' }] },
          },
          {
            type: 'chart',
            title: 'Custo',
            data: {
              unit: 'BRL',
              series: [
                { label: 'seg', value: 10 },
                { label: 'ter', value: 20 },
              ],
            },
          },
          {
            type: 'form',
            title: 'Coleta de dados',
            data: {
              submitLabel: 'Confirmar',
              fields: [{ name: 'ncm', label: 'NCM', required: true }],
            },
          },
        ]}
      />,
    );

    expect(screen.getByText('Falta NF')).toBeInTheDocument();
    expect(screen.getByText('Falta CTE')).toBeInTheDocument();
    expect(screen.getByText('ter')).toBeInTheDocument();
    expect(screen.getByLabelText('NCM')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeInTheDocument();
    expect(screen.queryByText(/\[Widget:/)).not.toBeInTheDocument();
  });

  it('submit do form devolve os valores ao agente via onAction', async () => {
    const onAction = vi.fn();
    render(
      <GenerativeUI
        onAction={onAction}
        widgets={[
          {
            type: 'form',
            data: {
              submitLabel: 'Enviar',
              fields: [{ name: 'ncm', label: 'NCM' }],
            },
          },
        ]}
      />,
    );

    await userEvent.type(screen.getByLabelText('NCM'), '39269090');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(onAction).toHaveBeenCalledWith(
      'submit',
      expect.objectContaining({ values: { ncm: '39269090' } }),
    );
  });

  it('lista vazia e gráfico vazio têm estado vazio explícito', () => {
    render(
      <GenerativeUI
        widgets={[
          { type: 'list', data: { items: [] } },
          { type: 'chart', data: { series: [] } },
        ]}
      />,
    );

    expect(screen.getByText('Lista vazia')).toBeInTheDocument();
    expect(screen.getByText('Gráfico sem dados')).toBeInTheDocument();
  });
});

describe('StreamingChat — widget sai da resposta do agente e a ação volta', () => {
  it('renderiza o widget da resposta e reenvia a ação do card', async () => {
    streamMock.mockImplementation(
      async (_e: string, _b: unknown, cb: { onComplete: (t: string) => void }) => {
        cb.onComplete(
          [
            'Custo do mês:',
            '```a2ui',
            '{"type":"card","title":"Resumo","data":{"actions":[{"label":"Detalhar","action":"detalhar"}]}}',
            '```',
          ].join('\n'),
        );
      },
    );

    render(<StreamingChat endpoint="/api/x" />);

    await userEvent.type(screen.getByLabelText('Mensagem para o assistente'), 'quanto gastei?');
    await userEvent.click(screen.getByLabelText('Enviar mensagem'));

    await waitFor(() => expect(screen.getByText('Resumo')).toBeInTheDocument());

    const detalhar = screen.getByRole('button', { name: 'Detalhar' });
    expect(detalhar).not.toBeDisabled();
    await userEvent.click(detalhar);

    await waitFor(() =>
      expect(streamMock).toHaveBeenLastCalledWith(
        '/api/x',
        expect.objectContaining({
          messages: expect.arrayContaining([
            expect.objectContaining({ role: 'user', content: expect.stringContaining('detalhar') }),
          ]),
        }),
        expect.anything(),
      ),
    );
  });
});
