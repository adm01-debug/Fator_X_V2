/**
 * Guard: componente/pagina sem consumidor nao pode CRESCER.
 *
 * Contexto (por que este arquivo existe):
 * O guard de services (architecture-services-orphans.test.ts) trava export morto
 * de `src/services/`, e a razao que ele registra vale igual para a UI: o achado
 * UI-ORPH-02 — "3.741 linhas de componente orfao" — saiu de uma medicao manual
 * que envelheceu em silencio, sem teste nenhum olhando. A UI era o unico lado do
 * codigo sem medicao repetida, entao era onde trabalho parcial de agente sumia
 * sem ninguem notar.
 *
 * A 1a medicao reprodutivel (08/12/2026) achou 22 arquivos / 2.921 linhas de
 * grau 1 — quase 8x menos que o numero manual, porque a varredura manual casava
 * so `from '...'` e dava por orfao todo `lazy(() => import('@/pages/X'))`.
 * O medidor conta qualquer string entre aspas que termine em `/<basename>`.
 *
 * Baseline, nao zero: mesmo padrao do guard de services e do ADR-006. A
 * varredura reprova quando o numero sobe — e quando desce sem o baseline ser
 * apertado, senao o baseline vira decoração e a limpeza nao fica registrada.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  medirComponentesOrfaos,
  medirInalcancaveis,
  medirOrfaosNaoUi,
} from '../../scripts/components-orphans.mjs';

const RAIZ = resolve(__dirname, '../..');
const BASELINE = JSON.parse(
  readFileSync(resolve(RAIZ, 'scripts/components-orphans-baseline.json'), 'utf-8'),
) as {
  grau1: number;
  grau1Arquivos: string[];
  naoUi: { grau1: number; grau1Arquivos: string[] };
  alcancabilidade: { total: number; arquivos: string[] };
};

type Medicao = ReturnType<typeof medirComponentesOrfaos>;

describe('architecture — componente sem consumidor nao cresce', () => {
  let medicao: Medicao;

  // A varredura le todos os .ts/.tsx de src/ contra cada candidato; nao cabe no
  // timeout padrao de 20s. Guard que morre por tempo nao protege nada.
  beforeAll(() => {
    medicao = medirComponentesOrfaos(RAIZ);
  }, 300_000);

  it('a medicao viu candidatos (se der zero, o guard virou decoracao)', () => {
    // Sobre o que foi lido: exigir orfao > 0 reprovaria quem ligasse o ultimo deles.
    expect(medicao.candidatos).toBeGreaterThan(300);
  });

  it('orfaos de grau 1 ficam exatamente no baseline', () => {
    // A lista, nao a contagem: um orfao novo no lugar de um limpo deixava o numero igual.
    const nomes = medicao.grau1.map((o) => o.arquivo).sort();
    const novos = nomes.filter((n) => !BASELINE.grau1Arquivos.includes(n));
    const sairam = BASELINE.grau1Arquivos.filter((n) => !nomes.includes(n));
    expect(
      nomes,
      novos.length
        ? `Componentes sem consumidor novos: ${novos.join(', ')}. Use o componente onde foi criado, ` +
            `ou remova-o. Baixar o baseline e o caminho; subir nao.`
        : `Sairam da lista: ${sairam.join(', ')}. Aperte scripts/components-orphans-baseline.json.`,
    ).toEqual([...BASELINE.grau1Arquivos].sort());
    expect(nomes.length).toBe(BASELINE.grau1);
  });

  it('nenhum componente e orfao por transicao (cadeia de codigo morto)', () => {
    expect(
      medicao.transitivos.map((o) => o.arquivo),
      'Arquivo cujo unico consumidor ja e orfao: a cadeia inteira e codigo morto e precisa do mesmo veredito.',
    ).toEqual([]);
  });
});

describe('architecture — codigo morto fora da UI tambem nao cresce', () => {
  let naoUi: Medicao;

  beforeAll(() => {
    naoUi = medirOrfaosNaoUi(RAIZ);
  }, 300_000);

  it('orfaos de hooks/lib/utils/config/services ficam exatamente no baseline', () => {
    const nomes = naoUi.grau1.map((o) => o.arquivo).sort();
    const novos = nomes.filter((n) => !BASELINE.naoUi.grau1Arquivos.includes(n));
    const sairam = BASELINE.naoUi.grau1Arquivos.filter((n) => !nomes.includes(n));
    expect(
      nomes,
      novos.length
        ? `Arquivos sem consumidor fora da UI novos: ${novos.join(', ')}. ` +
            `Use o arquivo onde ele foi criado, ou remova-o.`
        : `Sairam da lista: ${sairam.join(', ')}. Aperte scripts/components-orphans-baseline.json.`,
    ).toEqual([...BASELINE.naoUi.grau1Arquivos].sort());
    expect(nomes.length).toBe(BASELINE.naoUi.grau1);
  });
});

describe('architecture — arquivo inalcancavel a partir de src/main.tsx nao cresce', () => {
  let inalcancaveis: string[];

  // Monta o programa TypeScript inteiro (tsconfig.app.json); leva dezenas de segundos.
  beforeAll(() => {
    inalcancaveis = medirInalcancaveis(RAIZ);
  }, 300_000);

  it('a lista de inalcancaveis e exatamente a do baseline', () => {
    const esperado = BASELINE.alcancabilidade.arquivos;
    const novos = inalcancaveis.filter((a) => !esperado.includes(a));
    const sairam = esperado.filter((a) => !inalcancaveis.includes(a));
    expect(
      inalcancaveis,
      novos.length
        ? `Arquivo(s) que nenhum caminho a partir de src/main.tsx alcanca: ${novos.join(', ')}. ` +
            `Ligue o arquivo onde ele deveria ser usado, ou remova-o. Subir o baseline nao e caminho.`
        : `Sairam da lista: ${sairam.join(', ')}. Aperte scripts/components-orphans-baseline.json.`,
    ).toEqual(esperado);
    expect(inalcancaveis.length).toBe(BASELINE.alcancabilidade.total);
  });
});
