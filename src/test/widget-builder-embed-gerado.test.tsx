import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import WidgetBuilderPage from '@/pages/WidgetBuilderPage';

vi.mock('@/hooks/use-data', () => ({ useAgents: () => ({ data: [], isLoading: false }) }));

// `escapeJsString` sozinho não protege nada: o que o cliente cola no site é o snippet montado
// pela página. Aqui o snippet gerado é lido como um navegador leria.
const HOSTIL = '"};</script><script>alert(1)</script>\\';

/** Texto do snippet mostrado na aba de embed, depois de preencher os campos. */
function snippet(preencher: () => void) {
  const { container } = render(
    <MemoryRouter>
      <WidgetBuilderPage />
    </MemoryRouter>,
  );
  preencher();
  fireEvent.mouseDown(screen.getByRole('tab', { name: /embed|código/i }), { button: 0 });
  return container.querySelector('pre')!.textContent!;
}

/** Configuração que o navegador de quem colou o snippet enxergaria. */
function configLida(codigo: string) {
  const doc = new DOMParser().parseFromString(codigo, 'text/html');
  const scripts = [...doc.querySelectorAll('script')];
  expect(scripts, 'um valor encerrou o <script> e abriu outro').toHaveLength(2);
  const janela: { NEXUS_WIDGET_CONFIG?: Record<string, unknown> } = {};
  new Function('window', scripts[0].textContent!)(janela);
  return janela.NEXUS_WIDGET_CONFIG!;
}

describe('snippet gerado pelo Widget Builder', () => {
  it('título, subtítulo e saudação hostis chegam como texto, sem abrir script', () => {
    const codigo = snippet(() => {
      fireEvent.change(screen.getByDisplayValue('Assistente Nexus'), { target: { value: HOSTIL } });
      fireEvent.change(screen.getByDisplayValue('Como posso te ajudar hoje?'), {
        target: { value: HOSTIL },
      });
      fireEvent.change(screen.getByDisplayValue(/Sou o assistente virtual/), {
        target: { value: `linha 1\nlinha 2 ${HOSTIL}` },
      });
    });
    expect(configLida(codigo)).toMatchObject({
      title: HOSTIL,
      subtitle: HOSTIL,
      greeting: `linha 1\nlinha 2 ${HOSTIL}`,
      theme: { from: '#4D96FF', to: '#6BCB77' },
      position: 'bottom-right',
    });
  });
});
