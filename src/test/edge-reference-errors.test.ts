import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const EDGES = 'supabase/functions';

/**
 * `tsc` não cobre `supabase/functions/`, e a CI não roda `deno check` nas edges.
 * Isso deixou passar ReferenceErrors reais (`purpose`, `corsHeaders`,
 * `requireEnv`) que derrubam a requisição em runtime. Este guard reproduz a
 * detecção: nomes não definidos (TS2304/TS2552) reprovam; divergência de versão
 * do supabase-js (TS2345 `SupabaseClient<...>`) é dívida conhecida e é ignorada.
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
  return readdirSync(join(EDGES))
    .map((nome) => join(EDGES, nome, 'index.ts'))
    .filter((caminho) => {
      try {
        return statSync(caminho).isFile();
      } catch {
        return false;
      }
    });
}

describe('edges: nomes não definidos', () => {
  const roda = temDeno();

  it.skipIf(!roda)('nenhuma edge tem ReferenceError em potencial', () => {
    const falhas: string[] = [];
    for (const edge of edges()) {
      let saida = '';
      try {
        saida = execFileSync('deno', ['check', edge], { encoding: 'utf8', stdio: 'pipe' });
      } catch (erro) {
        const e = erro as { stdout?: string; stderr?: string };
        saida = `${e.stdout ?? ''}${e.stderr ?? ''}`;
      }
      const limpo = saida.replace(/\x1b\[[0-9;]*m/g, '');
      for (const linha of limpo.split('\n')) {
        if (CRITICOS.test(linha.trim())) falhas.push(`${edge}: ${linha.trim()}`);
      }
    }
    expect(falhas).toEqual([]);
  }, 300_000);
});
