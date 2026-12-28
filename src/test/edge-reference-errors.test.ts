import { execFile, execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const EDGES = 'supabase/functions';

/**
 * `tsc` não cobre `supabase/functions/` e a CI não roda `deno check` nas edges.
 * Isso deixou passar ReferenceErrors reais (`purpose`, `corsHeaders`,
 * `requireEnv`) que derrubam a requisição em runtime.
 *
 * Este guard reprova nomes não definidos (TS2304/TS2552/TS2448/TS2451). A
 * divergência de versão do supabase-js (TS2345 `SupabaseClient<...>`) é dívida
 * conhecida e fica de fora.
 */
const CRITICOS = /^TS(2304|2552|2448|2451) \[ERROR\]/;

function temDeno(): boolean {
  try {
    execFileSync('deno', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function edges(): string[] {
  return readdirSync(EDGES)
    .map((nome) => join(EDGES, nome, 'index.ts'))
    .filter((caminho) => {
      try {
        return statSync(caminho).isFile();
      } catch {
        return false;
      }
    });
}

function verificar(edge: string): Promise<string> {
  return new Promise((resolve) => {
    execFile('deno', ['check', edge], { encoding: 'utf8' }, (erro, stdout, stderr) => {
      if (!erro) return resolve(stdout);
      resolve(`${stdout ?? ''}${stderr ?? ''}`);
    });
  });
}

describe('edges: nomes não definidos', { timeout: 300_000 }, () => {
  const roda = temDeno();

  it.skipIf(!roda)('nenhuma edge tem ReferenceError em potencial', async () => {
    const saidas = await Promise.all(
      edges().map((edge) => verificar(edge).then((s) => ({ edge, s }))),
    );
    const falhas: string[] = [];
    for (const { edge, s } of saidas) {
      const ansi = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g');
      const limpo = s.replace(ansi, '');
      for (const linha of limpo.split('\n')) {
        if (CRITICOS.test(linha.trim())) falhas.push(`${edge}: ${linha.trim()}`);
      }
    }
    expect(falhas).toEqual([]);
  });
});
