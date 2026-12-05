/**
 * Etapa 294 do `docs/qa/04-PLANO.md` (A11Y-01).
 *
 * O formulario de regra de alerta tinha um `eslint-disable` de arquivo inteiro
 * (`jsx-a11y/label-has-associated-control`) justificando "visual caption for
 * composite/custom control" -- mas os 5 rotulos estavam sobre controles NATIVOS
 * (input/select) sem `id`. Efeito real: leitor de tela anunciava 5 campos sem nome
 * e clicar no texto do rotulo nao focava o campo.
 *
 * O teste mede a associacao de verdade (nome acessivel resolvido pelo rotulo),
 * nao a presenca do atributo `id` no arquivo.
 */
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('@/services/monitoringService', () => ({
  listAlertRules: vi.fn().mockResolvedValue({ data: [], total: 0 }),
  createAlertRule: vi.fn().mockResolvedValue({ id: 'r1' }),
  deleteAlertRule: vi.fn().mockResolvedValue(undefined),
  toggleAlertRule: vi.fn().mockResolvedValue(undefined),
}));

import { AlertRulesPanel } from '@/components/monitoring/AlertRulesPanel';

const ROOT = path.resolve(__dirname, '../..');
const FONTE = path.join(ROOT, 'src/components/monitoring/AlertRulesPanel.tsx');

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AlertRulesPanel />
    </QueryClientProvider>,
  );
}

const ROTULOS = ['Nome', 'Métrica', 'Operador', 'Threshold', 'Severidade'];

describe('regras de alerta: cada rótulo nomeia e foca o seu campo (etapa 294)', () => {
  it.each(ROTULOS)('o campo "%s" é alcançável pelo nome do rótulo', (texto) => {
    montar();
    // getByLabelText só resolve se o rótulo estiver ligado ao controle.
    expect(screen.getByLabelText(texto)).toBeTruthy();
  });

  // jsdom nao implementa o encaminhamento de clique do <label> para o controle (isso e
  // comportamento de navegador). O que o DOM prova aqui e a associacao explicita que o
  // navegador usa para encaminhar: `<label for>` == id do controle.
  it('o rótulo aponta para o id do controle (é isso que o navegador segue ao clicar)', () => {
    montar();
    for (const texto of ROTULOS) {
      const campo = screen.getByLabelText(texto);
      const rotulo = screen.getByText(texto).closest('label');
      expect(rotulo?.getAttribute('for')).toBe(campo.id);
      expect(campo.id).not.toBe('');
    }
  });

  it('a supressão de a11y do arquivo inteiro não voltou', () => {
    const fonte = fs.readFileSync(FONTE, 'utf8');
    expect(fonte).not.toContain('eslint-disable jsx-a11y/label-has-associated-control');
  });
});
