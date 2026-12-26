import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  consultarFatosDeConfiguracoes,
  consultarFatosInstitucionais,
  resolverFato,
  fatosAguardandoFonte,
} from '@/services/autoFactsService';
import { AUTO_FACTS_CALCULATED, AUTO_FACTS_FROM_CONFIG } from '@/config/auto-facts';

/**
 * `src/config/auto-facts.ts` existia sem consumidor desde a foto de 29/11, com os
 * fatos calculados apontando para SQL livre nos bancos externos (caminho que o
 * app não tem: `datahub-query` só executa entidade mapeada). O guard protege a
 * ligação real: fato com contagem medida, falha visível e zero número fixo.
 */
const raiz = resolve(__dirname, '..');

describe('fatos institucionais', () => {
  it('substitui {value} pelo número medido e mantém o template quando não há medição', () => {
    expect(resolverFato('Temos {value} clientes ativos', 1234)).toBe('Temos 1.234 clientes ativos');
    expect(resolverFato('Temos {value} clientes ativos', 0)).toBe('Temos 0 clientes ativos');
    expect(resolverFato('Temos {value} clientes ativos', null)).not.toMatch(/\{value\}/);
  });

  it('sem contagem em lote, usa a contagem real do DataHub entidade por entidade', async () => {
    const consultadas: string[] = [];
    const fatos = await consultarFatosInstitucionais(
      undefined,
      async (entity) => {
        consultadas.push(entity);
        return { total: entity === 'cliente' ? 7 : 3 };
      },
      async () => ({}),
    );

    expect(consultadas).toEqual(AUTO_FACTS_CALCULATED.map((d) => d.entity));
    expect(fatos.every((f) => f.status === 'ok')).toBe(true);
    expect(fatos.find((f) => f.origem.includes('cliente'))?.fact).toContain('7');
    expect(fatos.find((f) => f.origem.includes('cliente'))?.valor).toBe(7);
  });

  it('marca indisponível com o erro medido em vez de inventar número', async () => {
    const fatos = await consultarFatosInstitucionais(
      [{ entity: 'produto', fact: 'Temos {value} produtos', domain: 'produtos' }],
      async () => {
        throw new Error('DataHub query failed: 401');
      },
      async () => ({}),
    );
    expect(fatos[0].status).toBe('indisponivel');
    expect(fatos[0].valor).toBeNull();
    expect(fatos[0].erro).toContain('401');
    expect(fatos[0].fact).not.toMatch(/\d/);
  });

  it('trata resposta sem total como indisponível', async () => {
    const fatos = await consultarFatosInstitucionais(
      [{ entity: 'cliente', fact: 'Temos {value} clientes', domain: 'comercial' }],
      async () => ({}),
      async () => ({}),
    );
    expect(fatos[0].status).toBe('indisponivel');
    expect(fatos[0].erro).toContain('total');
  });

  it('com a contagem em lote, não faz uma chamada por fato (o datahub-query aceita 5 por minuto)', async () => {
    const consultadas: string[] = [];
    const lote = Object.fromEntries(AUTO_FACTS_CALCULATED.map((d, i) => [d.entity, i + 10]));
    const fatos = await consultarFatosInstitucionais(
      undefined,
      async (entity) => {
        consultadas.push(entity);
        return { total: 1 };
      },
      async () => ({ entities: lote }),
    );
    expect(AUTO_FACTS_CALCULATED.length).toBeGreaterThan(5);
    expect(consultadas).toEqual([]);
    expect(fatos.every((f) => f.status === 'ok')).toBe(true);
    expect(fatos[0].valor).toBe(10);
  });

  it('com zero_confiavel, 0 do lote é medição: ok sem chamada individual', async () => {
    const consultadas: string[] = [];
    const fatos = await consultarFatosInstitucionais(
      [{ entity: 'transportadora', fact: 'Temos {value} transportadoras', domain: 'logistica' }],
      async (entity) => {
        consultadas.push(entity);
        return { total: 9 };
      },
      async () => ({ entities: { transportadora: 0 }, zero_confiavel: true }),
    );
    expect(consultadas).toEqual([]);
    expect(fatos[0].status).toBe('ok');
    expect(fatos[0].valor).toBe(0);
  });

  it('sem a marca zero_confiavel (edge antiga), 0 do lote é reconfirmado na consulta individual', async () => {
    const consultadas: string[] = [];
    const fatos = await consultarFatosInstitucionais(
      [
        { entity: 'cliente', fact: 'Temos {value} clientes', domain: 'comercial' },
        { entity: 'produto', fact: 'Temos {value} produtos', domain: 'produtos' },
      ],
      async (entity) => {
        consultadas.push(entity);
        if (entity === 'produto') throw new Error('DataHub query failed: 500');
        return { total: 0 };
      },
      async () => ({ entities: { cliente: 0, produto: 0 } }),
    );
    expect(consultadas).toEqual(['cliente', 'produto']);
    expect(fatos[0].status).toBe('ok');
    expect(fatos[0].valor).toBe(0);
    expect(fatos[1].status).toBe('indisponivel');
    expect(fatos[1].erro).toContain('500');
  });

  it('-1 no lote é falha de conexão: indisponível sem nova chamada', async () => {
    const consultadas: string[] = [];
    const fatos = await consultarFatosInstitucionais(
      [{ entity: 'colaborador', fact: 'Temos {value} colaboradores', domain: 'rh' }],
      async (entity) => {
        consultadas.push(entity);
        return { total: 5 };
      },
      async () => ({ entities: { colaborador: -1 } }),
    );
    expect(consultadas).toEqual([]);
    expect(fatos[0].status).toBe('indisponivel');
    expect(fatos[0].erro).toMatch(/conexão/);
  });

  it('-1 com motivo em erros mostra o motivo medido pela edge', async () => {
    const fatos = await consultarFatosInstitucionais(
      [{ entity: 'cliente', fact: 'Temos {value} clientes', domain: 'comercial' }],
      async () => ({ total: 5 }),
      async () => ({
        entities: { cliente: -1 },
        erros: { cliente: 'Função fator_x_resumo_institucional ausente no Singu' },
        zero_confiavel: true,
      }),
    );
    expect(fatos[0].status).toBe('indisponivel');
    expect(fatos[0].valor).toBeNull();
    expect(fatos[0].erro).toContain('fator_x_resumo_institucional ausente');
  });

  it('resolve as regras de config_regras_negocio com o valor real, em uma chamada só', async () => {
    const pedidas: string[][] = [];
    const regras = Object.fromEntries(
      AUTO_FACTS_FROM_CONFIG.map((d, i) => [d.source, String(i + 1)]),
    );
    const fatos = await consultarFatosDeConfiguracoes(undefined, async (chaves) => {
      pedidas.push(chaves);
      return { regras };
    });

    expect(pedidas).toHaveLength(1);
    expect(pedidas[0]).toEqual(AUTO_FACTS_FROM_CONFIG.map((d) => d.source));
    expect(fatos.every((f) => f.status === 'ok')).toBe(true);
    expect(fatos.every((f) => !/\{value\}/.test(f.fact))).toBe(true);
    expect(fatos[0].valor).toBe(1);
    expect(fatos[0].origem).toContain('config_regras_negocio');
  });

  it('chave ausente vira indisponível com o motivo, sem número inventado', async () => {
    const fatos = await consultarFatosDeConfiguracoes(
      [{ source: 'PESO_SCORE_PRECO', fact: 'Preço pesa {value}%', domain: 'compras' }],
      async () => ({ regras: {} }),
    );
    expect(fatos[0].status).toBe('indisponivel');
    expect(fatos[0].valor).toBeNull();
    expect(fatos[0].erro).toContain('PESO_SCORE_PRECO');
    expect(fatos[0].fact).not.toMatch(/\d/);
  });

  it('regra com descrição "SEM USO" vira indisponível, mesmo com valor numérico', async () => {
    const fatos = await consultarFatosDeConfiguracoes(
      [{ source: 'PESO_SCORE_ENTREGA', fact: 'Entrega pesa {value}%', domain: 'compras' }],
      async () => ({
        regras: { PESO_SCORE_ENTREGA: '0' },
        descricoes: { PESO_SCORE_ENTREGA: 'SEM USO desde a DD-137' },
      }),
    );
    expect(fatos[0].status).toBe('indisponivel');
    expect(fatos[0].valor).toBeNull();
    expect(fatos[0].erro).toMatch(/sem uso/i);
    expect(fatos[0].fact).not.toMatch(/\d/);
  });

  it.each(['', 'false', '0x1A'])('valor não numérico %j vira indisponível', async (bruto) => {
    const fatos = await consultarFatosDeConfiguracoes(
      [{ source: 'PESO_SCORE_PRECO', fact: 'Preço pesa {value}%', domain: 'compras' }],
      async () => ({ regras: { PESO_SCORE_PRECO: bruto } }),
    );
    expect(fatos[0].status).toBe('indisponivel');
    expect(fatos[0].valor).toBeNull();
    expect(fatos[0].erro).toMatch(/não numérico/);
    expect(fatos[0].fact).not.toContain('false');
  });

  it('valor com vírgula decimal é lido como número', async () => {
    const fatos = await consultarFatosDeConfiguracoes(
      [{ source: 'PESO_SCORE_PRECO', fact: 'Preço pesa {value}%', domain: 'compras' }],
      async () => ({ regras: { PESO_SCORE_PRECO: ' 12,5 ' } }),
    );
    expect(fatos[0].status).toBe('ok');
    expect(fatos[0].valor).toBe(12.5);
  });

  it('leitura que falha marca todos como indisponíveis com o erro real', async () => {
    const fatos = await consultarFatosDeConfiguracoes(undefined, async () => {
      throw new Error('Falha ao ler config_regras_negocio: 503');
    });
    expect(fatos).toHaveLength(AUTO_FACTS_FROM_CONFIG.length);
    expect(fatos.every((f) => f.status === 'indisponivel')).toBe(true);
    expect(fatos.every((f) => f.erro?.includes('503'))).toBe(true);
  });

  it('a aba está registrada no Super Cérebro', () => {
    const pagina = readFileSync(resolve(raiz, 'pages/SuperCerebroPage.tsx'), 'utf8');
    expect(pagina).toMatch(
      /import \{ AutoFactsTab \} from ["']@\/components\/super-cerebro\/AutoFactsTab["'];?/,
    );
    expect(pagina).toContain('<TabsTrigger value="facts"');
    expect(pagina).toContain('<TabsContent value="facts"');
    expect(pagina).toContain('<AutoFactsTab />');
  });

  it('não volta a apontar os fatos calculados para SQL livre', () => {
    const catalogo = readFileSync(resolve(raiz, 'config/auto-facts.ts'), 'utf8');
    const blocoCalculado = catalogo.slice(catalogo.indexOf('AUTO_FACTS_CALCULATED'));
    expect(blocoCalculado).not.toMatch(/SELECT /i);
    expect(blocoCalculado).toMatch(/entity:/);
    expect(fatosAguardandoFonte().length).toBeGreaterThan(0);
  });
});
