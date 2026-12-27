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
 *
 * Também reprova quando o `deno check` não chegou a verificar: módulo não encontrado
 * (TS2307, `Could not find a matching package`) ou qualquer saída com erro sem nenhum
 * `TSnnnn [ERROR]`. Antes isso virava "nenhuma falha" e o guard passava sem ter medido.
 *
 * Sem o binário do Deno o caso é pulado, com aviso. `EDGE_CHECK_REQUIRED=1` transforma a
 * ausência em falha (mesmo modelo do `RLS_TESTS_REQUIRED` de tests/rls/setup.ts): é o que o
 * job da CI que instalar o Deno deve definir.
 */
const CRITICOS = /^TS(2304|2307|2552|2448|2451) \[ERROR\]/;
const ERRO_DE_TIPO = /^TS\d+ \[ERROR\]/;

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

/**
 * Falhas que importam na saída do `deno check`, com o arquivo:linha que ele aponta.
 * Saída com erro e sem nenhum diagnóstico de tipo = não verificou, e isso também é falha.
 */
function falhasDoCheck(saida: string, codigo: number): string[] {
  const ansi = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g');
  const linhas = saida.replace(ansi, '').split('\n').map((l) => l.trim());
  const falhas = linhas.flatMap((linha, i) => {
    if (!CRITICOS.test(linha)) return [];
    const onde = linhas.slice(i + 1, i + 8).find((l) => l.startsWith('at file://')) ?? '';
    return [`${linha} ${onde}`.trim()];
  });
  if (codigo !== 0 && !linhas.some((l) => ERRO_DE_TIPO.test(l))) {
    falhas.push(`deno check não verificou as edges (saída ${codigo}): ${saida.trim().slice(0, 600)}`);
  }
  return falhas;
}

/**
 * Um processo só para todas as edges: uma cópia do Deno por edge refazia o mesmo grafo ~90
 * vezes. `--node-modules-dir=none` porque o package.json da raiz é o do front e, com ele, o
 * Deno recusa todo import `npm:`; `--no-lock` para o guard não reescrever o deno.lock.
 */
function verificar(alvos: string[]): Promise<string[]> {
  const args = ['check', '--no-lock', '--node-modules-dir=none', ...alvos];
  return new Promise((resolve) => {
    execFile('deno', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }, (erro, stdout, stderr) => {
      const codigo = erro ? (typeof erro.code === 'number' ? erro.code : -1) : 0;
      resolve(falhasDoCheck(`${stdout ?? ''}${stderr ?? ''}`, codigo));
    });
  });
}

describe('edges: nomes não definidos', { timeout: 300_000 }, () => {
  const roda = temDeno();
  const exigido = process.env.EDGE_CHECK_REQUIRED === '1';
  if (!roda && !exigido) {
    // eslint-disable-next-line no-console -- aviso deliberado: o caso foi pulado, não aprovado.
    console.warn('[edge-reference-errors] Deno ausente: as edges NÃO foram verificadas.');
  }

  it.skipIf(!roda && !exigido)('nenhuma edge tem ReferenceError em potencial', async () => {
    expect(roda, 'EDGE_CHECK_REQUIRED=1 e o Deno não está instalado neste ambiente').toBe(true);
    const alvos = edges();
    expect(alvos.length).toBeGreaterThan(50);
    expect(await verificar(alvos)).toEqual([]);
  });

  it('nome não definido e módulo não resolvido reprovam; dívida de tipo conhecida, não', () => {
    const saida = (linha: string) =>
      `Check x.ts\n\u001b[1m${linha}\u001b[0m\n    at file:///x.ts:1:18\n\nerror: Type checking failed.`;
    expect(falhasDoCheck(saida("TS2304 [ERROR]: Cannot find name 'purpose'."), 1)).toEqual([
      "TS2304 [ERROR]: Cannot find name 'purpose'. at file:///x.ts:1:18",
    ]);
    expect(falhasDoCheck(saida("TS2307 [ERROR]: Cannot find module 'file:///y.ts'."), 1)).toHaveLength(1);
    expect(falhasDoCheck(saida("TS2345 [ERROR]: Argument of type 'SupabaseClient<any>'"), 1)).toEqual([]);
    expect(falhasDoCheck('Check x.ts', 0)).toEqual([]);
  });

  it('deno check que falha sem verificar nada é falha, não sucesso', () => {
    const semPacote = "error: Could not find a matching package for 'npm:@supabase/supabase-js@2.49.4'";
    expect(falhasDoCheck(semPacote, 1)[0]).toContain('não verificou as edges');
    expect(falhasDoCheck('', -1)[0]).toContain('não verificou as edges');
  });
});
