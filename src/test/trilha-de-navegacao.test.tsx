import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BreadcrumbsDaPagina } from '@/components/shared/Breadcrumbs';
import { rotuloDoSegmento } from '@/components/shared/breadcrumbsRotulos';

function renderizar(rota: string) {
  return render(
    <MemoryRouter initialEntries={[rota]}>
      <BreadcrumbsDaPagina forcarVisivel />
    </MemoryRouter>,
  );
}

describe('Trilha de navegação legível (E128)', () => {
  it('traduz os segmentos conhecidos do caminho', () => {
    renderizar('/agents/builder');
    const trilha = screen.getByLabelText('Navegação hierárquica');
    expect(trilha.textContent).toContain('Agentes');
    expect(trilha.textContent).toContain('Construtor');
  });

  it('não mostra id nem código como degrau', () => {
    renderizar('/agents/9f3a1c8e-3d2b-4f4a-9c1e-8a1b2c3d4e5f');
    const trilha = screen.getByLabelText('Navegação hierárquica');
    expect(trilha.textContent).not.toMatch(/9f3a1c8e|\?\?\?/);
    // A tela atual é o registro, sem nome na trilha: "Agentes" serve para voltar à lista.
    expect(screen.getByRole('link', { name: 'Agentes' })).toHaveAttribute('href', '/agents');
  });

  it('segmentos sem nome não viram degrau', () => {
    expect(rotuloDoSegmento('agents')).toBe('Agentes');
    expect(rotuloDoSegmento('id-desconhecido')).toBeUndefined();
    expect(rotuloDoSegmento('a1b2c3d4-0000-0000-0000-000000000000')).toBeUndefined();
  });

  it('mostra um único item atual e sem caixa alta artificial', () => {
    renderizar('/security/secrets-rotation');
    const trilha = screen.getByLabelText('Navegação hierárquica');
    expect(trilha.className).toContain('text-caption');
    expect(trilha.className).not.toContain('uppercase');
  });

  it('usa o nome da tela quando a rota tem dois níveis', () => {
    renderizar('/security/vendors');
    expect(screen.getByText('Fornecedores')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Segurança' })).toHaveAttribute('href', '/security');
  });
});
