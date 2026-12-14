import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  consultarFatosInstitucionais,
  resolverFato,
  fatosAguardandoFonte,
} from '@/services/autoFactsService';
import { AUTO_FACTS_CALCULATED } from '@/config/auto-facts';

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

  it('usa a contagem real do DataHub, entidade por entidade', async () => {
    const consultadas: string[] = [];
    const fatos = await consultarFatosInstitucionais(undefined, async (entity) => {
      consultadas.push(entity);
      return { total: entity === 'cliente' ? 7 : 3 };
    });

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
    );
    expect(fatos[0].status).toBe('indisponivel');
    expect(fatos[0].erro).toContain('total');
  });

  it('a aba está registrada no Super Cérebro', () => {
    const pagina = readFileSync(resolve(raiz, 'pages/SuperCerebroPage.tsx'), 'utf8');
    expect(pagina).toContain("import { AutoFactsTab } from \"@/components/super-cerebro/AutoFactsTab\";");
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
