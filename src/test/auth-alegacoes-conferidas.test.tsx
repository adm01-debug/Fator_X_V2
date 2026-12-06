/**
 * Etapas 292 e 293 do `docs/qa/04-PLANO.md` (MKT-01, 2 e 3 de 3).
 *
 * A pagina publica de login trazia prova social e alegacoes de seguranca que ninguem
 * podia demonstrar:
 *  - depoimento com nome de pessoa e empresa ("Marcos Costa, Head de Operacoes, TechBR")
 *    e metrica de 60%, sem nenhuma autorizacao no repositorio -- uso de nome/imagem e
 *    afirmacao de resultado comercial sao risco juridico, nao texto de maquete;
 *  - "Criptografia ponta-a-ponta" sem escopo: o E2EE existe, mas so nas notas do Super
 *    Cerebro (src/services/e2eeService.ts) -- para o resto o backend le e processa;
 *  - "LGPD Compliant": autodeclaracao de estado. Existe trabalho documentado (/lgpd,
 *    autenticada), nao atestacao.
 *
 * A frase passou a dizer o que e conferivel em arquivo e linha.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const PAINEL = fs.readFileSync(
  path.join(ROOT, 'src/components/auth/AuthBrandingPanel.tsx'),
  'utf8',
);

describe('alegações da página de login conferidas contra o código (etapas 292 e 293)', () => {
  it('o depoimento com nome, empresa e métrica saiu', () => {
    expect(PAINEL).not.toMatch(/Marcos Costa/);
    expect(PAINEL).not.toMatch(/TechBR/);
    expect(PAINEL).not.toMatch(/Reduzimos 60/);
  });

  it('o E2EE aparece com o escopo que existe no código', () => {
    expect(PAINEL).toContain('Criptografia ponta-a-ponta nas notas do Super Cérebro');
    // O servico que sustenta a afirmacao precisa existir: se sumir, a frase vira mentira.
    expect(fs.existsSync(path.join(ROOT, 'src/services/e2eeService.ts'))).toBe(true);
    expect(fs.readFileSync(path.join(ROOT, 'src/services/e2eeService.ts'), 'utf8')).toMatch(
      /export function getSessionPassphrase/,
    );
  });

  it('não afirma conformidade LGPD como estado ("Compliant")', () => {
    expect(PAINEL).not.toMatch(/LGPD Compliant/i);
    expect(PAINEL).toContain('LGPD: tratamento documentado');
  });

  it('o resto do painel continua de pé (headline e feature pills)', () => {
    expect(PAINEL).toMatch(/Multi-modelo \(GPT, Gemini, Claude\)/);
    expect(PAINEL).toContain('Guardrails & Observabilidade');
    expect(PAINEL).toContain('Deploy em 1 clique');
    expect(PAINEL).toContain('export function MeshGradient');
    expect(PAINEL).toContain('export function GridBackground');
  });
});
