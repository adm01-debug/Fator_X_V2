#!/usr/bin/env node
/**
 * Etapa 109 do `docs/qa/04-PLANO.md` (E2E-01).
 *
 * O repositório acumulou verificações que rodam e não podem reprovar — CodeQL com
 * `upload: never`, baseline visual regravada antes da comparação, teste de RLS que
 * pula e sai 0, E2E cujo veredito era substituído por erro de ffmpeg. Cada etapa
 * corrigiu uma; nada verificava que a correção continua valendo.
 *
 * Este guard faz a verificação que fecha o ciclo: injeta uma falha **conhecida** no
 * spec e exige que o Playwright reprove. Se o runner voltar a mascarar o resultado
 * (codec ausente, `--passWithNoTests`, retry engolindo tudo, spec virando skip),
 * o guard reprova antes de alguém concluir "os testes estão verdes".
 *
 * Uso:
 *   node scripts/ci/check-e2e-can-fail.mjs            # roda a prova de verdade
 *   node scripts/ci/check-e2e-can-fail.mjs --estatico # só confere a configuração
 *
 * Sai 0 quando o spec reprova com a asserção injetada e volta 0 sem ela. Sai 1 em
 * qualquer outro desfecho, e sempre restaura o arquivo original.
 */
import { readFileSync, writeFileSync, copyFileSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SPEC = 'e2e/navigation.spec.ts';

/** Texto que o spec espera e que o guard troca por uma string impossível. */
export const ALVO = "await expect(page.getByLabel('E-mail')).toBeVisible();";
export const INJETADO =
  "await expect(page.getByLabel('Este-campo-nao-existe-etapa-109')).toBeVisible({ timeout: 1000 });";

/**
 * Confere a configuração que faria o veredito ser mascarado, sem rodar nada.
 * Devolve a lista de problemas (vazia = ok).
 */
export function conferirConfiguracao(configPlaywright, fonteSpec) {
  const problemas = [];
  if (!fonteSpec.includes(ALVO)) {
    problemas.push(`${SPEC} não tem a asserção-alvo; o guard precisa ser atualizado junto do spec`);
  }
  // Retry reexecuta o teste; um teste que só falha na primeira tentativa passa verde.
  const retries = /retries:\s*(\d+)/.exec(configPlaywright);
  if (retries && Number(retries[1]) > 0) {
    problemas.push(
      `playwright.config.ts usa retries: ${retries[1]} — a falha injetada pode passar na retentativa`,
    );
  }
  if (/passWithNoTests/.test(configPlaywright)) {
    problemas.push('passWithNoTests faria um spec não coletado sair 0');
  }
  return problemas;
}

function estaVerde(arquivo) {
  try {
    execFileSync(
      'npx',
      ['playwright', 'test', arquivo, '--reporter=line', '--retries=0', '--workers=1'],
      { cwd: RAIZ, stdio: 'pipe', env: { ...process.env, CI: '1' } },
    );
    return true;
  } catch {
    return false;
  }
}

function main(argv) {
  const config = readFileSync(join(RAIZ, 'playwright.config.ts'), 'utf8');
  const fonte = readFileSync(join(RAIZ, SPEC), 'utf8');
  const problemas = conferirConfiguracao(config, fonte);
  if (problemas.length > 0) {
    for (const p of problemas) console.error(`✗ ${p}`);
    return 1;
  }

  if (argv.includes('--estatico')) {
    console.log(`✓ configuração permite reprovar (${SPEC} tem a asserção-alvo)`);
    return 0;
  }

  if (!estaVerde(SPEC)) {
    console.error(`✗ ${SPEC} já reprova sem nenhuma falha injetada — o veredito não é confiável`);
    return 1;
  }

  const original = join(RAIZ, `${SPEC}.etapa109.bak`);
  copyFileSync(join(RAIZ, SPEC), original);
  try {
    writeFileSync(join(RAIZ, SPEC), fonte.replace(ALVO, INJETADO), 'utf8');
    if (estaVerde(SPEC)) {
      console.error(
        '✗ falha injetada passou como verde — o Playwright não está reprovando (ffmpeg, skip ou retry)',
      );
      return 1;
    }
    console.log(`✓ falha injetada reprovou ${SPEC}; o veredito do E2E é real`);
    return 0;
  } finally {
    copyFileSync(original, join(RAIZ, SPEC));
    unlinkSync(original);
  }
}

if (process.argv[1] && process.argv[1].endsWith('check-e2e-can-fail.mjs')) {
  process.exit(main(process.argv.slice(2)));
}
