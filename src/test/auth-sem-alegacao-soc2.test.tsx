/**
 * Etapa 291 do `docs/qa/04-PLANO.md` (MKT-01, 1 de 3).
 *
 * A pagina publica de login imprimia "SOC 2" para todo visitante. SOC 2 e atestacao
 * emitida por auditor independente, e o repositorio nao tem relatorio, auditor nem data
 * de atestacao de nada -- so um percentual que `ComplianceFrameworks.tsx` CALCULA por
 * heuristica. Alegar atestacao inexistente na porta de entrada de um produto B2B e
 * declaracao enganosa, nao detalhe estetico.
 *
 * As outras duas alegacoes da mesma linha e o depoimento tem etapas proprias (292/293)
 * porque o dono pode aprovar uma e nao as outras.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const PAINEL = fs.readFileSync(
  path.join(ROOT, 'src/components/auth/AuthBrandingPanel.tsx'),
  'utf8'
);

describe('página de login sem alegação de SOC 2 (etapa 291)', () => {
  it('o painel de branding não publica SOC 2', () => {
    expect(PAINEL).not.toMatch(/SOC ?2/);
  });

  it('não trocou por variação equivalente ("SOC 2 Ready", "alinhado ao SOC 2"…)', () => {
    expect(PAINEL).not.toMatch(/SOC[ -]?2[^.\n]{0,20}(ready|em curso|andamento|alinhad)/i);
  });

  it('as outras alegações da linha e o depoimento seguem lá (etapas 292 e 293)', () => {
    expect(PAINEL).toContain('Criptografia ponta-a-ponta');
    expect(PAINEL).toContain('LGPD Compliant');
  });
});
