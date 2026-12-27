/**
 * SpanTreeView tests (improvement #2)
 *
 * Verifies the tree builder uses parent_span_id correctly, sorts by
 * start_time at each level, computes timing bar bounds, and renders
 * the empty state when no spans are passed.
 */
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SpanTreeView, type SpanLike } from '@/components/monitoring/SpanTreeView';

const baseSpan = (overrides: Partial<SpanLike>): SpanLike => ({
  span_id: 'sp-x',
  parent_span_id: null,
  name: 'span',
  kind: 'custom',
  start_time: 1000,
  end_time: 1100,
  duration_ms: 100,
  status: 'ok',
  ...overrides,
});

/** Linha da árvore que mostra o span, com o recuo (nível) e a barra de tempo. */
function linha(nome: string) {
  const el = screen.getByTitle(nome).closest<HTMLElement>('.grid')!;
  const barra = el.querySelector<HTMLElement>('[title*="ms @"]')!;
  return { el, recuo: parseFloat(el.style.paddingLeft), barra: barra.style };
}
/** Nomes dos spans na ordem em que aparecem na tela. */
const ordem = (container: HTMLElement) =>
  [...container.querySelectorAll('span.truncate')].map((e) => e.textContent);

describe('SpanTreeView', () => {
  it('shows empty fallback when no spans', () => {
    render(<SpanTreeView spans={[]} />);
    expect(screen.getByText(/Sem spans/)).toBeInTheDocument();
  });

  it('renders header row when spans are present', () => {
    render(
      <SpanTreeView spans={[baseSpan({ span_id: 's1', name: 'one' })]} />
    );
    expect(screen.getByText('Span')).toBeInTheDocument();
    expect(screen.getByText('Duração')).toBeInTheDocument();
    expect(screen.getByText(/Linha do tempo/)).toBeInTheDocument();
  });

  it('renders flat spans as multiple roots', () => {
    const spans: SpanLike[] = [
      baseSpan({ span_id: 's1', name: 'first' }),
      baseSpan({ span_id: 's2', name: 'second', start_time: 1200 }),
    ];
    render(<SpanTreeView spans={spans} />);
    expect(screen.getByText('first')).toBeInTheDocument();
    expect(screen.getByText('second')).toBeInTheDocument();
  });

  it('renders nested spans hierarchically', () => {
    const spans: SpanLike[] = [
      baseSpan({ span_id: 'parent', name: 'parent-span', kind: 'workflow' }),
      baseSpan({ span_id: 'child', name: 'child-span', parent_span_id: 'parent', start_time: 1010 }),
    ];
    render(<SpanTreeView spans={spans} defaultExpanded />);
    // Parent shows; child shows because defaultExpanded=true
    expect(screen.getByText('parent-span')).toBeInTheDocument();
    expect(screen.getByText('child-span')).toBeInTheDocument();
    // Filho mais recuado que o pai, e some quando o pai é recolhido: lista plana não passa.
    expect(linha('child-span').recuo).toBeGreaterThan(linha('parent-span').recuo);
    fireEvent.click(screen.getByRole('button', { name: 'Recolher' }));
    expect(screen.queryByText('child-span')).toBeNull();
    expect(screen.getByText('parent-span')).toBeInTheDocument();
  });

  it('ordena cada nível por start_time, mesmo com a lista e os pais fora de ordem', () => {
    const { container } = render(
      <SpanTreeView
        spans={[
          baseSpan({ span_id: 'neto', name: 'neto', parent_span_id: 'f1', start_time: 1015 }),
          baseSpan({ span_id: 'f2', name: 'filho-2', parent_span_id: 'p', start_time: 1050 }),
          baseSpan({ span_id: 'r2', name: 'raiz-2', start_time: 2000 }),
          baseSpan({ span_id: 'f1', name: 'filho-1', parent_span_id: 'p', start_time: 1010 }),
          baseSpan({ span_id: 'p', name: 'raiz-1', start_time: 1000 }),
        ]}
      />,
    );
    expect(ordem(container)).toEqual(['raiz-1', 'filho-1', 'neto', 'filho-2', 'raiz-2']);
    const degrau = linha('filho-1').recuo - linha('raiz-1').recuo;
    expect(linha('neto').recuo - linha('raiz-1').recuo).toBe(2 * degrau);
  });

  it('posiciona a barra de tempo proporcional ao trace', () => {
    render(
      <SpanTreeView
        spans={[
          baseSpan({ span_id: 'p', name: 'todo', start_time: 1000, end_time: 1200, duration_ms: 200 }),
          baseSpan({
            span_id: 'c',
            name: 'metade',
            parent_span_id: 'p',
            start_time: 1100,
            end_time: 1150,
            duration_ms: 50,
          }),
        ]}
      />,
    );
    expect(linha('todo').barra).toMatchObject({ left: '0%', width: '100%' });
    expect(linha('metade').barra).toMatchObject({ left: '50%', width: '25%' });
  });

  it('shows error message inline when span has status=error', () => {
    const spans: SpanLike[] = [
      baseSpan({ span_id: 'p', name: 'parent' }),
      baseSpan({
        span_id: 'c',
        parent_span_id: 'p',
        name: 'failed-call',
        status: 'error',
        status_message: 'Connection refused',
      }),
    ];
    render(<SpanTreeView spans={spans} defaultExpanded />);
    expect(screen.getByText(/Connection refused/)).toBeInTheDocument();
  });

  it('promotes orphan spans (parent not in array) to root', () => {
    const spans: SpanLike[] = [
      baseSpan({ span_id: 'orphan', name: 'orphan', parent_span_id: 'missing-parent' }),
    ];
    render(<SpanTreeView spans={spans} />);
    expect(screen.getByText('orphan')).toBeInTheDocument();
  });

  it('renders kind badge with the span kind label', () => {
    const spans: SpanLike[] = [
      baseSpan({ span_id: 's1', name: 'llm-call', kind: 'llm' }),
    ];
    render(<SpanTreeView spans={spans} />);
    expect(screen.getByText('llm')).toBeInTheDocument();
  });

  it('shows duration in ms', () => {
    const spans: SpanLike[] = [
      baseSpan({ span_id: 's1', name: 'op', duration_ms: 250 }),
    ];
    render(<SpanTreeView spans={spans} />);
    expect(screen.getByText('250ms')).toBeInTheDocument();
  });
});
