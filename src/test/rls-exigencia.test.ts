import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Guarda a semântica de `rlsTestsRequired`: é ela que decide se a ausência de
 * credencial de RLS é erro (CI) ou skip (local). Se alguém trocar a condição,
 * o único teste da fronteira entre clientes volta a ficar verde sem rodar.
 *
 * O módulo é carregado por import dinâmico com RLS_TESTS_REQUIRED=0 porque ele
 * lança no topo quando é exigido e não há credencial — e a suíte principal roda
 * em CI sem os secrets de RLS.
 */
let rlsTestsRequired: (env: Record<string, string | undefined>) => boolean;

beforeAll(async () => {
  process.env.RLS_TESTS_REQUIRED = '0';
  ({ rlsTestsRequired } = await import('../../tests/rls/setup'));
});

describe('rlsTestsRequired', () => {
  it('exige quando CI está definido e nada foi dito explicitamente', () => {
    expect(rlsTestsRequired({ CI: 'true' })).toBe(true);
    expect(rlsTestsRequired({ CI: '1' })).toBe(true);
  });

  it('não exige fora de CI', () => {
    expect(rlsTestsRequired({})).toBe(false);
    expect(rlsTestsRequired({ CI: '' })).toBe(false);
  });

  it('RLS_TESTS_REQUIRED vence CI nos dois sentidos', () => {
    expect(rlsTestsRequired({ CI: 'true', RLS_TESTS_REQUIRED: '0' })).toBe(false);
    expect(rlsTestsRequired({ CI: 'true', RLS_TESTS_REQUIRED: 'false' })).toBe(false);
    expect(rlsTestsRequired({ CI: 'true', RLS_TESTS_REQUIRED: 'FALSE' })).toBe(false);
    expect(rlsTestsRequired({ RLS_TESTS_REQUIRED: '1' })).toBe(true);
    expect(rlsTestsRequired({ RLS_TESTS_REQUIRED: 'yes' })).toBe(true);
  });

  it('RLS_TESTS_REQUIRED vazio não conta como decisão explícita', () => {
    expect(rlsTestsRequired({ CI: 'true', RLS_TESTS_REQUIRED: '' })).toBe(true);
    expect(rlsTestsRequired({ RLS_TESTS_REQUIRED: '' })).toBe(false);
  });
});
