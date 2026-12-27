/**
 * Etapa 288 do `docs/qa/04-PLANO.md` (fecha UI-ORPH-01).
 *
 * Existiam duas telas de automacao: `/automation` (Centro, na sidebar) e `/automations`
 * (regras com gatilho -> acao e "Executar agora"), que nenhuma porta alcancava. Os 9
 * paineis do Centro NAO cobrem regras -- nenhum toca em `automation_rules`. Entao a
 * pagina de regras nao morreu: virou a aba "Regras" do Centro, e `/automations` passou
 * a redirecionar para la.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fs from 'node:fs';
import path from 'node:path';

const h = vi.hoisted(() => ({
  hook: vi.fn(),
  createRule: vi.fn(),
  toggleRule: vi.fn(),
  deleteRule: vi.fn(),
  runRule: vi.fn(),
}));
vi.mock('@/hooks/useAutomationRules', () => ({ useAutomationRules: h.hook }));
vi.mock('@/hooks/use-data', () => ({ useWorkspaceId: () => ({ data: 'ws-1' }) }));

import { AutomationRulesPanel } from '@/components/automation/AutomationRulesPanel';

const ROOT = path.resolve(__dirname, '../..');
const ler = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const APP = ler('src/App.tsx');
const CENTRO = ler('src/pages/AutomationCenterPage.tsx');
const PREFETCH = ler('src/lib/routePrefetch.ts');

const regra = (id: string, name: string, is_active: boolean) => ({
  id,
  name,
  is_active,
  description: null,
  trigger_type: 'manual',
  action_type: 'full_pipeline',
  run_count: 3,
  last_run_at: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.hook.mockReturnValue({
    rules: [regra('r1', 'Regra ligada', true), regra('r2', 'Regra desligada', false)],
    logs: [],
    loading: false,
    createRule: h.createRule,
    toggleRule: h.toggleRule,
    deleteRule: h.deleteRule,
    runRule: h.runRule,
  });
});

describe('automação com uma porta de entrada (etapa 288)', () => {
  it('/automations redireciona para /automation', () => {
    expect(APP).toContain('path="/automations" element={<Navigate to="/automation" replace />}');
    expect(APP).not.toContain('AutomationsPage');
  });

  it('as regras aparecem numa aba do Centro de Automacao', () => {
    // O painel pode vir por import estatico ou por `lazy()` (code-split por aba),
    // e o prettier pode quebrar o JSX em varias linhas. O que se prova e o vinculo:
    // o modulo e carregado, a aba existe e o painel fica dentro dela.
    expect(CENTRO).toContain("import('@/components/automation/AutomationRulesPanel')");
    expect(CENTRO).toContain('const AutomationRulesPanel = lazy(');
    expect(CENTRO).toMatch(/id: 'rules'/);
    expect(CENTRO).toMatch(
      /<TabsContent value="rules">\s*<AutomationRulesPanel \/>\s*<\/TabsContent>/,
    );
  });

  /** O cartão da regra: o menor elemento que tem o nome dela e o botão de executar. */
  const cartao = (nome: string) => {
    let no = screen.getByText(nome).parentElement as HTMLElement;
    while (!within(no).queryByTitle('Executar agora')) no = no.parentElement as HTMLElement;
    return within(no);
  };

  it('o painel manteve as acoes que a pagina tinha: cada botao age na regra da sua linha', async () => {
    render(<AutomationRulesPanel />);
    expect(h.hook).toHaveBeenCalledWith('ws-1');

    await userEvent.click(cartao('Regra desligada').getByTitle('Executar agora'));
    expect(h.runRule).toHaveBeenCalledExactlyOnceWith('r2');

    await userEvent.click(cartao('Regra ligada').getByRole('switch'));
    expect(h.toggleRule).toHaveBeenLastCalledWith('r1', false);
    await userEvent.click(cartao('Regra desligada').getByRole('switch'));
    expect(h.toggleRule).toHaveBeenLastCalledWith('r2', true);

    await userEvent.click(cartao('Regra ligada').getByTitle('Excluir'));
    expect(h.deleteRule).toHaveBeenCalledExactlyOnceWith('r1');
  });

  it('Nova Regra grava no workspace ativo, e sem nome nao grava nada', async () => {
    render(<AutomationRulesPanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Nova Regra' }));
    const dialogo = within(await screen.findByRole('dialog'));
    const salvar = dialogo.getByRole('button', { name: /criar|salvar/i });

    if (!(salvar as HTMLButtonElement).disabled) await userEvent.click(salvar);
    expect(h.createRule).not.toHaveBeenCalled();

    await userEvent.type(dialogo.getByPlaceholderText('Ex.: Analisar interações longas'), '  Minha regra ');
    await userEvent.click(salvar);
    expect(h.createRule).toHaveBeenCalledExactlyOnceWith({
      workspace_id: 'ws-1',
      name: 'Minha regra',
      description: null,
      trigger_type: 'manual',
      trigger_config: {},
      action_type: 'full_pipeline',
      action_config: {},
      is_active: true,
    });
  });

  it('/automations saiu do prefetch (rota agora e redirect)', () => {
    expect(PREFETCH).not.toContain("'/automations'");
  });

  it('as duas rotas de entrada externa seguem vivas e comentadas', () => {
    for (const [rota, pagina] of [
      ['/reset-password', 'ResetPasswordPage'],
      ['/share/n', 'PublicNoteView'],
    ]) {
      expect(APP).toContain(`path="${rota}"`);
      expect(APP).toContain(pagina);
    }
    const antesReset = APP.slice(
      Math.max(0, APP.indexOf('path="/reset-password"') - 300),
      APP.indexOf('path="/reset-password"'),
    );
    expect(antesReset).toContain('Entrada externa');
    const antesShare = APP.slice(
      Math.max(0, APP.indexOf('path="/share/n"') - 300),
      APP.indexOf('path="/share/n"'),
    );
    expect(antesShare).toContain('Entrada externa');
  });
});
