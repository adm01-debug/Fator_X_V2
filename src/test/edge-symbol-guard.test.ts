import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Guard: helpers compartilhados usados em Edge Functions precisam estar
 * importados (ou definidos localmente). O bug original — `getCorsHeaders`
 * usado sem import em 7 funções — só aparecia em runtime, como
 * `ReferenceError`, e apenas no caminho de erro (rate limit atingido),
 * que é justamente quando o log é mais necessário.
 */
const SHARED_HELPERS = [
  'getCorsHeaders',
  'handleCorsPreflight',
  'jsonResponse',
  'errorResponse',
  'checkRateLimit',
  'createRateLimitResponse',
  'getRateLimitIdentifier',
  'requireEnv',
  'parseBody',
];

function collectFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) collectFiles(full, acc);
    else if (full.endsWith('.ts')) acc.push(full);
  }
  return acc;
}

/**
 * Helpers usados sem import nem definição. O import é procurado só nas declarações `import … from`:
 * a regex `import[\\s\\S]*?{…helper…}` atravessava o arquivo a partir do primeiro import e tratava
 * o próprio uso, dentro de qualquer bloco, como se fosse a importação.
 */
function semOrigem(source: string): string[] {
  const semComentario = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const imports = (semComentario.match(/^\s*import\b[^;'"]*?\bfrom\s*['"][^'"]+['"]/gm) ?? []).join('\n');
  return SHARED_HELPERS.filter((helper) => {
    if (!new RegExp(`(?<![.\\w])${helper}\\s*\\(`).test(semComentario)) return false;
    if (new RegExp(`\\b${helper}\\b`).test(imports)) return false;
    return !new RegExp(`(function|const|let)\\s+${helper}\\b`).test(semComentario);
  });
}

describe('Edge Functions — símbolos compartilhados', () => {
  const root = 'supabase/functions';
  const files = collectFiles(root);

  it('varre um conjunto representativo de arquivos', () => {
    // Sem esta asserção, uma mudança de layout de pastas faria a varredura
    // devolver zero arquivos e o teste passaria vazio (falsa cobertura).
    expect(files.length).toBeGreaterThan(20);
  });

  it('não usa helper compartilhado sem import nem definição local', () => {
    const offenders: string[] = [];

    for (const file of files) {
      if (file.includes('/_shared/')) continue;
      for (const helper of semOrigem(readFileSync(file, 'utf8'))) offenders.push(`${file} → ${helper}`);
    }

    expect(offenders).toEqual([]);
  });

  it('uso dentro de bloco não passa por import (prova negativa)', () => {
    const edge = (lista: string) =>
      `import { serve } from 'https://x/server.ts';\nimport {\n  ${lista}\n} from '../_shared/mod.ts';\n` +
      'serve(async (req) => { if (x) { return errorResponse(req, "a", 400); } });';
    expect(semOrigem(edge('jsonResponse,'))).toEqual(['errorResponse']);
    expect(semOrigem(edge('jsonResponse,\n  errorResponse,'))).toEqual([]);
    expect(semOrigem('// import { errorResponse } from "./x.ts"\nerrorResponse(1);')).toEqual(['errorResponse']);
  });
});
