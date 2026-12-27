/**
 * Etapa 288 do `docs/qa/04-PLANO.md` (fecha UI-ORPH-01).
 *
 * Existiam duas telas de automacao: `/automation` (Centro, na sidebar) e `/automations`
 * (regras com gatilho -> acao e "Executar agora"), que nenhuma porta alcancava. Os 9
 * paineis do Centro NAO cobrem regras -- nenhum toca em `automation_rules`. Entao a
 * pagina de regras nao morreu: virou a aba "Regras" do Centro, e `/automations` passou
 * a redirecionar para la.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const ler = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const APP = ler('src/App.tsx');
const CENTRO = ler('src/pages/AutomationCenterPage.tsx');
const PAINEL = ler('src/components/automation/AutomationRulesPanel.tsx');
const PREFETCH = ler('src/lib/routePrefetch.ts');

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

  it('o painel manteve as acoes que a pagina tinha', () => {
    for (const acao of ['createRule', 'toggleRule', 'deleteRule', 'runRule']) {
      expect(PAINEL).toContain(acao);
    }
    expect(PAINEL).toContain('Nova Regra');
    expect(PAINEL).toContain('Executar agora');
    // Ligue o botao ao hook: procurar o nome solto nao prova que existe handler.
    for (const handler of [
      'onClick={() => runRule(r.id)}',
      'onCheckedChange={(v) => toggleRule(r.id, v)}',
      'onConfirm={() => deleteRule(r.id)}',
      'onClick={submit}',
    ]) {
      expect(PAINEL).toContain(handler);
    }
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
