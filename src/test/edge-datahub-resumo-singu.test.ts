import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * A aba Fatos do Super Cérebro lê os totais de cliente/fornecedor/transportadora e as regras de
 * `config_regras_negocio` pela RPC `fator_x_resumo_institucional` do Singu: a chave anon do
 * DataHub não lê as tabelas do cadastro (42501). O guard impede a volta dos dois defeitos que
 * escondiam isso: `.from()` direto em `read_config` e `const { count } = await query;`, que
 * engolia o erro e devolvia 0 como se fosse medição.
 */
describe('datahub-query: resumo institucional do Singu', () => {
  const fonte = readFileSync(join('supabase/functions', 'datahub-query/handler.ts'), 'utf8');

  it('o ponto de entrada usa o handler verificado', () => {
    const index = readFileSync(join('supabase/functions', 'datahub-query/index.ts'), 'utf8');
    expect(index).toContain("import { datahubQueryHandler } from './handler.ts'");
    expect(index).toContain("serve(handlerComTelemetria('datahub-query', datahubQueryHandler))");
  });

  it('chama a RPC do Singu pelo nome literal (o schema-contract enxerga a chamada)', () => {
    expect(fonte).toContain(".rpc('fator_x_resumo_institucional'");
  });

  it('list_entities e read_config em paralelo esperam a mesma chamada ao Singu', () => {
    expect(fonte).toContain('resumoEmVoo');
  });

  it('read_config devolve o motivo da falha do Singu', () => {
    expect(fonte).toContain("JSON.stringify({ error: 'Singu indisponível', motivo })");
  });

  it('não engole o erro da contagem em list_entities', () => {
    expect(fonte).not.toContain('const { count } = await query;');
  });

  it('read_config não lê tabela direto', () => {
    const inicio = fonte.indexOf("if (action === 'read_config')");
    expect(inicio).toBeGreaterThan(-1);
    const fim = fonte.indexOf('// ═══ ACTION:', inicio);
    const bloco = fonte.slice(inicio, fim > inicio ? fim : undefined);
    expect(bloco).toContain('lerResumoSingu()');
    expect(bloco).not.toContain('.from(');
  });

  it('só cliente, fornecedor e transportadora vêm do resumo', () => {
    const casamento = fonte.match(/const ENTIDADES_DO_RESUMO[^=]*=\s*\{([^}]*)\}/);
    expect(casamento).not.toBeNull();
    const chaves = [...(casamento?.[1] ?? '').matchAll(/(\w+)\s*:/g)].map((m) => m[1]).sort();
    expect(chaves).toEqual(['cliente', 'fornecedor', 'transportadora']);
  });

  it('o limite de chamadas é checado depois do parse, com cota própria para leitura', () => {
    // `DatahubBodySchema.safeParse` virou `parseBody(req, DatahubQueryContracts, ...)`
    // no commit e0dae1b (contrato 422 único). O que o guard prende é a ORDEM:
    // o limite de chamadas vem depois do parse, não antes.
    const parse = fonte.indexOf('parseBody(req, DatahubQueryContracts');
    const limite = fonte.indexOf('checkRateLimit(');
    expect(parse).toBeGreaterThan(-1);
    expect(limite).toBeGreaterThan(parse);
    expect(fonte.match(/checkRateLimit\(/g)).toHaveLength(1);
    expect(fonte).toContain('`${getRateLimitIdentifier(req, user.id)}:leitura`');
    expect(fonte).toContain('RATE_LIMITS.datahub');
  });
});
