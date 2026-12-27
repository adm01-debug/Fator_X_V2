/**
 * Etapa 182 do `docs/qa/04-PLANO.md` (item D-02 do inventário de regras, parte 1).
 *
 * O ANTES, medido: a RPC `purchase_skill` grava `status='completed'` com
 * `payment_provider='mock'` — não existe gateway de pagamento ligado —, e a tela
 * anunciava "Compra concluída" e exibia o comprador como concluída sem nenhum
 * selo de simulação. O desfecho escolhido é o (A) do plano: o banco continua
 * como está e a UI diz que a cobrança é simulada.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const pagina = () =>
  readFileSync(resolve(process.cwd(), 'src/pages/MarketplaceMonetizedPage.tsx'), 'utf8');

describe('marketplace diz que a cobrança é simulada (etapa 182)', () => {
  it('o selo existe e é exibido no histórico de compras', () => {
    const src = pagina();
    expect(src).toContain('const MOCK_BADGE');
    expect(src).toMatch(/payment_provider === 'mock' && MOCK_BADGE/);
  });

  it('o selo acompanha o botão de compra de skill paga', () => {
    const src = pagina();
    expect(src).toMatch(/skill\.price_cents > 0 && MOCK_BADGE/);
  });

  it('o toast não afirma compra concluída', () => {
    const src = pagina();
    expect(src).not.toContain('Compra concluída');
    expect(src).toContain('Cobrança simulada');
  });

  it('a RPC continua gravando o split no servidor (preço não vem do cliente)', () => {
    // Vale a ÚLTIMA definição: com o arquivo fixo, uma migration nova podia reescrever a RPC
    // aceitando o preço do cliente e este caso seguiria verde lendo a antiga.
    const pasta = resolve(process.cwd(), 'supabase/migrations');
    const DEFINICAO = /CREATE OR REPLACE FUNCTION public\.purchase_skill\(([^)]*)\)/gi;
    const sql = readdirSync(pasta)
      .filter((f) => f.endsWith('.sql'))
      .sort()
      .map((f) => readFileSync(resolve(pasta, f), 'utf8'))
      .filter((s) => s.search(DEFINICAO) > -1)
      .at(-1)!;
    const ultima = [...sql.matchAll(DEFINICAO)].at(-1)!;
    const inicio = ultima.index;
    // Nenhum parâmetro de preço: o cliente só diz qual skill quer.
    expect(ultima[1].trim().toLowerCase()).toBe('p_skill_id uuid');
    const corpo = sql.slice(
      inicio,
      sql.indexOf('$function$;', sql.indexOf('AS $function$', inicio)),
    );
    expect(inicio).toBeGreaterThan(-1);
    expect(corpo).toContain('SECURITY DEFINER');
    expect(corpo).toContain("'mock'");
    // O cálculo do split tem de sair de v_meta (servidor), nunca de um parâmetro.
    expect(corpo).toContain('v_meta.price_cents');
  });
});
