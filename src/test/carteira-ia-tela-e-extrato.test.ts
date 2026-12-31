import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ler = (p: string) => readFileSync(resolve(import.meta.dirname, '../..', p), 'utf8');
const admin = ler('src/pages/CreditosIAAdminPage.tsx');
const meus = ler('src/pages/CreditosIAMeusPage.tsx');
const servico = ler('src/services/creditosIAService.ts');

describe('E448 — a tela administra a carteira inteira', () => {
  it('salvar a regra manda carteira_ativa e bloqueia', () => {
    const montar = admin.slice(admin.indexOf('function montarRegra'), admin.indexOf('function salvarExcecao'));
    expect(montar).toMatch(/carteira_ativa:\s*campos\.carteira_ativa/);
    expect(montar).toMatch(/bloqueia:\s*campos\.bloqueia/);
  });

  it('a regra carregada traz o bloqueia para os campos', () => {
    const efeito = admin.slice(admin.indexOf('useEffect('), admin.indexOf('const salvar'));
    expect(efeito).toMatch(/bloqueia:\s*regra\.bloqueia/);
  });

  it('o tipo do servico declara bloqueia', () => {
    expect(servico).toMatch(/bloqueia\?: boolean/);
  });

  it('o colaborador ve que a carteira esta so medindo', () => {
    expect(meus).toMatch(/carteira_ativa && !data\.bloqueia/);
  });
});

describe('E448 — o extrato mostra os tipos que o banco grava', () => {
  const tiposDoBanco = ['renovacao_mensal', 'venda', 'estorno_venda', 'consumo', 'credito_extra', 'ajuste'];

  it.each(tiposDoBanco)('traduz %s', (tipo) => {
    expect(servico).toMatch(new RegExp(`'${tipo}'`));
    expect(meus).toMatch(new RegExp(`\\n  ${tipo}: \\{`));
  });

  it('nao usa mais os nomes antigos', () => {
    for (const velho of ['cota_mensal:', 'ajuste_manual', 'venda_credito', 'pedido_extra:']) {
      expect(meus).not.toContain(velho);
    }
    expect(servico).not.toContain(`'cota_mensal'`);
  });
});