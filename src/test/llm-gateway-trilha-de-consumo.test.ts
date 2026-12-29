/**
 * llm-gateway: registro de consumo que falha derruba a chamada (etapa 023).
 *
 * Antes cada escrita logava e seguia — o provedor cobrava e o gasto não entrava na
 * carteira nem em `usage_records`, sem ninguém saber. O dono foi explícito: se o
 * registro falhar, a chamada falha.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const FONTE = readFileSync(
  join(process.cwd(), 'supabase/functions/llm-gateway/index.ts'),
  'utf8',
).replace(/^\s*\/\/.*$/gm, '');

describe('llm-gateway: trilha de consumo', () => {
  it('o registro devolve as falhas em vez de engolir', () => {
    expect(FONTE).toMatch(/Promise<string\[\]> \{/);
    expect(FONTE).toMatch(/const falhas: string\[\] = \[\];/);
    expect(FONTE).toMatch(/falhas\.push\(`usage_records:/);
    expect(FONTE).toMatch(/falhas\.push\(`carteira:/);
    expect(FONTE).toMatch(/falhas\.push\(`agent_usage read:/);
    expect(FONTE).toMatch(/falhas\.push\(`agent_usage write:/);
  });

  it('a resposta HTTP recusa quando a trilha falha e diz o gasto que ficou sem registro', () => {
    expect(FONTE).toMatch(
      /falhasDeTrilha\.length > 0[\s\S]{0,200}?error: 'audit_failed'[\s\S]{0,700}?gasto_nao_registrado/,
    );
    expect(FONTE).toMatch(/status: 500,/);
  });

  it('em streaming, onde já houve entrega, avisa em vez de apagar o que o cliente leu', () => {
    expect(FONTE).toMatch(/aoFalharTrilha: \(falhas\) =>/);
    expect(FONTE).toMatch(/stream sem trilha de consumo/);
  });

  it('o aviso do aviso não pode derrubar nada', () => {
    expect(FONTE).toMatch(/p\.aoFalharTrilha\(falhas\)[\s\S]{0,200}?o aviso do aviso/);
  });
});
