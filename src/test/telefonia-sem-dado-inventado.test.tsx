/** A tela de telefonia não tem integração: não pode mostrar número nem sucesso falso. */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import VoiceTelephonyPage from '@/pages/VoiceTelephonyPage';

describe('VoiceTelephonyPage', () => {
  it('mostra estado vazio, sem métricas, chamadas ou números inventados', () => {
    const { container } = render(<VoiceTelephonyPage />);

    expect(screen.getByText('Nenhuma chamada registrada')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(4);
    expect(container.textContent).not.toMatch(/128|3:42|47\.20|94%|\+55|\+1 415/);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it.each([
    ['Configuração', 'Configuração de voz indisponível'],
    ['Números', 'Nenhum número conectado'],
  ])('aba %s não oferece salvar nem adicionar', async (aba, titulo) => {
    render(<VoiceTelephonyPage />);
    await userEvent.click(screen.getByRole('tab', { name: aba }));

    expect(screen.getByText(titulo)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
