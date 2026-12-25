/**
 * D1-S03 / etapa 291 do `docs/qa/04-PLANO.md`.
 *
 * `ComplianceFrameworks.tsx` somava heuristicas ao placar de postura
 * (`postureScore + 10` para LGPD, `* 0.8 + 15` para SOC 2, `* 0.7 + 10` para
 * ISO 27001) e imprimia o resultado como percentual de conformidade. SOC 2 e
 * ISO 27001 sao atestacoes de auditor externo: nenhuma existe no repositorio,
 * entao o numero era invencao com aparencia de auditoria.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const COMPONENTE = fs.readFileSync(
  path.join(ROOT, 'src/components/security/ComplianceFrameworks.tsx'),
  'utf8',
);

describe('cobertura de compliance medida, nao estimada (D1-S03)', () => {
  it('nao soma bonus ao placar de postura', () => {
    // Só casar o identificador que existia no cálculo antigo (evita casar o comentário de origem).
    expect(COMPONENTE).not.toMatch(/let\s+postureScore/);
    expect(COMPONENTE).not.toMatch(/postureScore\s*[+*]=?\s*\d/);
  });

  it('marca SOC 2 e ISO 27001 como sem atestacao', () => {
    expect(COMPONENTE).toMatch(/name: ['"]SOC 2['"][^\n]*sem-atestacao/);
    expect(COMPONENTE).toMatch(/name: ['"]ISO 27001['"][^\n]*sem-atestacao/);
    expect(COMPONENTE).toContain('Sem atestação');
  });

  it('calcula LGPD/GDPR a partir dos controles realmente verificados', () => {
    expect(COMPONENTE).toContain('itensPostura');
    expect(COMPONENTE).toContain('checksPassados / checksTotal');
  });
});
