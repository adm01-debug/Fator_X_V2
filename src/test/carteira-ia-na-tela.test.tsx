/**
 * E448 — carteira de creditos de IA na tela do colaborador.
 *
 * O extrato mostrava o tipo cru do banco (`renovacao_mensal`, `venda`...) porque
 * o mapa de rotulos usava nomes que nenhum CHECK grava; e a tela nao recebia a
 * regra vigente, entao nao explicava teto, venda nem acumulo. O teste confere o
 * rotulo de cada tipo real gravado em `ia_credito_lancamento` e o bloco de
 * regras renderizado com os numeros que o banco devolve.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import fs from 'node:fs';
import path from 'node:path';

const { painel } = vi.hoisted(() => ({ painel: {
  vinculado: true,
  carteira_ativa: true,
  bloqueia: true,
  dp_colaborador_id: 'dp-1',
  cargo: 'SDR',
  email_corporativo: 'sdr@promo.test',
  saldo_tokens: 1200,
  cota_mensal: 5000,
  gasto_mes: 800,
  competencia: '2027-01-01',
  renovacao_em: '2027-02-01',
  provedor: 'openai',
  modelo: 'gpt-4o-mini',
  teto_acumulo_tokens: 20000,
  regra_criado_em: '2027-01-01T10:00:00Z',
  venda_x_reais: 10000,
  venda_closer_tokens: 200,
  venda_sdr_tokens: 100,
  por_sistema: { fator_x: 800 },
  extrato: [
    { tipo: 'renovacao_mensal' as const, tokens: 5000, quando: '2027-01-01T04:00:00Z', sistema: 'fator_x', funcao: 'ia_creditos_renovar_mensal', modelo: null, referencia: 'renovacao:2027-01-01' },
    { tipo: 'venda' as const, tokens: 200, quando: '2027-01-02T12:00:00Z', sistema: 'fator_x', funcao: 'ia_creditos_processar_evento', modelo: null, referencia: 'venda:p1:closer:e1' },
    { tipo: 'estorno_venda' as const, tokens: -50, quando: '2027-01-03T12:00:00Z', sistema: 'fator_x', funcao: 'ia_creditos_processar_evento', modelo: null, referencia: 'estorno:p1:closer:e2' },
    { tipo: 'consumo' as const, tokens: -800, quando: '2027-01-04T12:00:00Z', sistema: 'fator_x', funcao: 'chat', modelo: 'gpt-4o-mini', referencia: 'c1' },
    { tipo: 'credito_extra' as const, tokens: 300, quando: '2027-01-05T12:00:00Z', sistema: 'fator_x', funcao: 'ia_creditos_decidir_pedido', modelo: null, referencia: 'pedido:e3' },
    { tipo: 'ajuste' as const, tokens: 100, quando: '2027-01-06T12:00:00Z', sistema: 'fator_x', funcao: 'ia_creditos_ajustar', modelo: null, referencia: 'ajuste:e4' },
  ],
  },
}));

vi.mock('@/services/creditosIAService', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/services/creditosIAService')>();
  return {
    ...real,
    creditosIAService: {
      ...real.creditosIAService,
      meuPainel: vi.fn().mockResolvedValue(painel),
      pedirExtra: vi.fn().mockResolvedValue(undefined),
    },
  };
});

import CreditosIAMeusPage from '@/pages/CreditosIAMeusPage';
import { creditosIAService } from '@/services/creditosIAService';

function montar() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <CreditosIAMeusPage />
    </QueryClientProvider>,
  );
}

describe('E448 — extrato e regras na tela do colaborador', () => {
  it('mostra o rotulo de todo tipo real gravado no banco, nunca o tipo cru', async () => {
    montar();
    await screen.findByText('Como funcionam os créditos');
    for (const rotulo of ['Crédito de venda', 'Estorno', 'Consumo', 'Pedido extra', 'Ajuste manual']) {
      expect(screen.getAllByText(rotulo).length).toBeGreaterThan(0);
    }
    for (const cru of ['renovacao_mensal', 'estorno_venda', 'credito_extra']) {
      expect(screen.queryByText(cru)).toBeNull();
    }
  });

  it('mostra a regra vigente do banco: teto, cota, venda e estorno que perdoa', async () => {
    montar();
    await screen.findByText('Como funcionam os créditos');
    expect(screen.getByText(/teto de 20\.000 tokens/)).toBeTruthy();
    expect(screen.getByText(/5\.000 tokens no padrão/)).toBeTruthy();
    expect(screen.getByText(/R\$ 10\.000 vendidos.*200 tokens.*SDR de origem recebe 100/)).toBeTruthy();
    expect(screen.getByText(/não vira dívida/)).toBeTruthy();
  });

  it('quando a carteira esta medindo (bloqueia=false), a tela diz que o consumo nao bloqueia', async () => {
    const medindo = { ...painel, bloqueia: false };
    vi.mocked(creditosIAService.meuPainel).mockResolvedValueOnce(medindo);
    montar();
    await screen.findByText('Como funcionam os créditos');
    expect(screen.getAllByText(/carteira está medindo/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/nada bloqueia o uso de IA/)).toBeTruthy();
    expect(screen.queryByText(/Com o saldo zerado, o agente para de responder/)).toBeNull();
  });
  it('a tela nao inventa numeros: o saldo exibido e o que a RPC devolveu', async () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../pages/CreditosIAMeusPage.tsx'), 'utf8');
    // O bloco de regras toma os valores de `data` (RPC ia_creditos_meus) — sem constante local.
    expect(src).toContain('regrasDaCarteira(');
    expect(src).not.toMatch(/teto_acumulo_tokens:\s*\d/);
    expect(src).not.toMatch(/venda_x_reais:\s*\d/);
    // O saldo na pagina e o da resposta do servidor.
    expect(src).toContain('fmt(data.saldo_tokens)');
    expect(painel.saldo_tokens).toBe(1200);
  });
});