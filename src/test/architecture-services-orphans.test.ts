/**
 * Guard: export de service sem consumidor não pode CRESCER.
 *
 * Contexto (por que este arquivo existe):
 * A etapa 206 mediu, pela primeira vez de forma reprodutível, quantos exports
 * de `src/services/` não têm nenhum consumidor de produção. O número (94 na
 * categoria "morto de verdade" em 05/12/2026) nasceu de uma medição manual que
 * envelheceu em silêncio: o inventário contava 287 exports e cinco dos itens
 * que ele dizia "sem consumidor" já tinham consumidor. O que não é medido
 * repetidamente volta — e o repositório já carrega 3.741 linhas de componente
 * órfão (achado UI-ORPH-02) pela mesma razão.
 *
 * Trava SÓ a categoria (i): export sem nenhuma referência fora do próprio
 * arquivo. As categorias (ii) "vivo só pelo barril" e (iii) "vivo só em teste"
 * são legítimas em vários casos (`inv/services.md` §7.4 documenta quais) e
 * travá-las agora reprovaria código correto — caminho mais curto para alguém
 * desligar o guard.
 *
 * Baseline, não zero: é o padrão que a etapa 148 estabeleceu para o ADR-006.
 * O guard reprova quando o número sobe e o baseline desce a cada limpeza.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { medirExportsMortos } from '../../scripts/services-dead-exports.mjs';

const RAIZ = resolve(__dirname, '../..');
const BASELINE = JSON.parse(
  readFileSync(resolve(RAIZ, 'scripts/services-dead-exports-baseline.json'), 'utf-8'),
) as { categoriaI: number };

type Medicao = ReturnType<typeof medirExportsMortos>;

describe('architecture — export de service sem consumidor não cresce', () => {
  let medicao: Medicao;

  // A varredura le todos os .ts/.tsx de src/ contra cada export de service.
  // Nao cabe no timeout padrao de 20s por teste, e um guard que morre por tempo
  // nao protege nada — por isso roda uma vez, em beforeAll, com folga.
  beforeAll(() => {
    medicao = medirExportsMortos(RAIZ);
  }, 300_000);

  it('a medição viu services (se der zero, o guard virou decoração)', () => {
    // Sobre o que foi LIDO, não sobre o que está morto: exigir um mínimo de exports órfãos
    // reprovaria justamente quem os limpasse.
    expect(medicao.arquivosVarridos).toBeGreaterThan(100);
    expect(medicao.exportsVarridos).toBeGreaterThan(medicao.arquivosVarridos);
  });

  it('categoria (i) não passa do baseline', () => {
    const mortos = medicao.i;
    const nomes = mortos.map((o) => `${o.arquivo}:${o.nome}`).sort();
    expect(
      mortos.length,
      mortos.length > BASELINE.categoriaI
        ? `Exports sem consumidor subiram de ${BASELINE.categoriaI} para ${mortos.length}. ` +
          `Novos: ${nomes.slice(BASELINE.categoriaI).join(', ')}. Use o export onde foi criado, ` +
          `ou remova-o. Baixar o baseline é o caminho; subir não.`
        : `Baseline diz ${BASELINE.categoriaI}, a medição viu ${mortos.length}. ` +
          `Aperte scripts/services-dead-exports-baseline.json.`,
    ).toBeLessThanOrEqual(BASELINE.categoriaI);
  });

  it('os casos conhecidos continuam classificados onde a medição os pôs', () => {
    const emAlgumaCategoria = [...medicao.i, ...medicao.ii, ...medicao.iii].map((o) => o.nome);
    // (iii) só teste toca — feature não chegou ao produto (etapas 186 e 195).
    for (const nome of ['learnSkill', 'updateSkillOutcome', 'getRiskLevel', 'getRiskLevelColor']) {
      expect(emAlgumaCategoria, `${nome} desapareceu da medição`).toContain(nome);
    }
    // Cada export órfão cai em UMA categoria, e nenhum além dos que foram varridos.
    const chaves = [...medicao.i, ...medicao.ii, ...medicao.iii].map((o) => `${o.arquivo}:${o.nome}`);
    expect(new Set(chaves).size).toBe(chaves.length);
    expect(medicao.total).toBeLessThanOrEqual(medicao.exportsVarridos);
  });
});
