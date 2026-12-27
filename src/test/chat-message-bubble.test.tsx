import { describe, it, expect, vi, afterEach } from 'vitest';
import type { ComponentProps } from 'react';
import type ReactMarkdown from 'react-markdown';
import { render, screen } from '@testing-library/react';
import { MessageBubble } from '@/components/chat/MessageBubble';

/**
 * O react-markdown já escapa HTML cru sozinho: sem plugin nenhum, "não há <iframe>" passa mesmo
 * que o balão perca a lista de bloqueio. `injetadas` simula o plugin que produziria a tag.
 */
const h = vi.hoisted(() => ({ injetadas: [] as string[] }));
vi.mock('react-markdown', async (importOriginal) => {
  const real = await importOriginal<{ default: typeof ReactMarkdown }>();
  const Real = real.default;
  const injetar = () => (arvore: { children: unknown[] }) => {
    for (const tagName of h.injetadas) {
      arvore.children.push({ type: 'element', tagName, properties: {}, children: [] });
    }
  };
  return {
    ...real,
    default: (props: ComponentProps<typeof ReactMarkdown>) => (
      <Real {...props} rehypePlugins={[...(props.rehypePlugins ?? []), injetar]} />
    ),
  };
});
afterEach(() => {
  h.injetadas = [];
});

const balao = (content: string) =>
  render(<MessageBubble message={{ id: 'm', role: 'assistant', content, timestamp: 0 }} />);

describe('MessageBubble — sanitization', () => {
  it('não executa <script> em payload malicioso', () => {
    const { container } = render(
      <MessageBubble
        message={{
          id: 'x',
          role: 'assistant',
          content: '<script>window.__pwn=1</script>texto seguro',
          timestamp: Date.now(),
        }}
      />,
    );
    expect((window as unknown as { __pwn?: number }).__pwn).toBeUndefined();
    expect(container.querySelector('script')).toBeNull();
  });

  it('bloqueia <iframe>', () => {
    const { container } = render(
      <MessageBubble
        message={{
          id: 'y',
          role: 'assistant',
          content: '<iframe src="javascript:alert(1)"></iframe>texto',
          timestamp: Date.now(),
        }}
      />,
    );
    expect(container.querySelector('iframe')).toBeNull();
  });

  it.each(['script', 'iframe', 'style', 'object', 'embed', 'link', 'meta'])(
    'a lista de bloqueio remove <%s> mesmo que um plugin a produza',
    (tag) => {
      h.injetadas = [tag, 'section'];
      const { container } = balao('texto');
      // `section` prova que a injeção chegou à tela: sem isso a ausência não diria nada.
      expect(container.querySelector('section')).not.toBeNull();
      expect(container.querySelector(`.prose ${tag}`)).toBeNull();
    },
  );

  it('HTML cru some do balão, em vez de aparecer escapado no texto', () => {
    const { container } = balao('antes <iframe src="https://x.test"></iframe>depois');
    expect(container.querySelector('.prose')?.textContent).toBe('antes depois');
  });

  it('link com javascript: perde o destino', () => {
    const { container } = balao('[clique](javascript:alert(1))');
    expect(container.querySelector('a')?.getAttribute('href') ?? '').not.toContain('javascript');
  });

  it('renderiza anexos como links clicáveis com nome e tamanho', () => {
    render(
      <MessageBubble
        message={{
          id: 'a1',
          role: 'user',
          content: 'veja',
          timestamp: Date.now(),
          attachments: [
            {
              name: 'relatorio.pdf',
              size: 2_048,
              mime: 'application/pdf',
              storagePath: 'u/t/0-relatorio.pdf',
            },
            {
              name: 'nao-gerado.png',
              size: 1024,
              mime: 'image/png',
              url: 'https://exemplo.test/n.png',
            },
          ],
        }}
      />,
    );

    expect(screen.getByText('relatorio.pdf')).toBeInTheDocument();
    expect(screen.getByText('2 KB')).toBeInTheDocument();
    expect(screen.getByText('nao-gerado.png')).toBeInTheDocument();
    // storagePath real gera signed URL; quando só existe url, usa direto.
    expect(screen.getAllByRole('button').length).toBeGreaterThan(0);
  });

  it('renderiza mensagem falha com botão de retry', () => {
    render(
      <MessageBubble
        message={{ id: 'z', role: 'user', content: 'oi', timestamp: Date.now(), failed: true }}
        onRetry={() => {}}
      />,
    );
    expect(screen.getByLabelText('Reenviar mensagem')).toBeInTheDocument();
    expect(screen.getByLabelText('Falha ao entregar')).toBeInTheDocument();
  });
});
