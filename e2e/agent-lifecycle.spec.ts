/** Ciclo de vida do agente pela tela: criar, listar, arquivar. */
import { test, expect } from '../playwright-fixture';
import {
  entrar,
  prepararBackend,
  MOTIVO_SEM_SUPABASE,
  SEM_SUPABASE_NO_BUILD,
  USUARIO_ID,
  WORKSPACE_ID,
} from './helpers/backend-simulado';

test.describe('Ciclo de vida do agente', () => {
  test.skip(SEM_SUPABASE_NO_BUILD, MOTIVO_SEM_SUPABASE);

  test('cria pelo assistente, aparece na lista e é arquivado', async ({ page }) => {
    const backend = await prepararBackend(page, {
      funcoes: {
        // O último passo do assistente mostra o custo estimado do prompt.
        'cost-calculator': () => ({ costUsd: 0.001, costBrl: 0.005, estLatencyMs: 800 }),
      },
    });
    await entrar(page);

    await page.goto('/agents/new');
    await page.getByRole('button', { name: 'Criação Assistida' }).click();

    await page.locator('#qa-name').fill('Agente E2E');
    await page.locator('#qa-mission').fill('Responder dúvidas sobre pedidos de brindes');
    const proximo = page.getByRole('button', { name: 'Próximo' });
    const criar = page.getByRole('button', { name: 'Criar agente' });
    // Identidade, tipo, modelo e skills: o resto vem preenchido pelo padrão.
    for (let passo = 1; passo <= 4; passo++) {
      await proximo.click();
      await expect(page.getByText(`Passo ${passo + 1} de 5`)).toBeVisible();
    }
    await page
      .locator('#qa-prompt')
      .fill(
        [
          '## Persona',
          'Você é o assistente de pedidos da empresa, cordial e direto com cada cliente.',
          '## Escopo',
          'Responder dúvidas sobre prazo, quantidade mínima e andamento de pedidos de brindes.',
          '## Formato',
          'Respostas curtas em português, com os próximos passos em lista quando couber.',
          '## Regras',
          'Nunca inventar preço nem prazo; quando não souber, encaminhar para uma pessoa.',
        ].join('\n'),
      );
    await criar.click();
    await page.getByRole('dialog').getByRole('button', { name: /criar/i }).click();

    await expect(page).toHaveURL(/\/agents$/);
    await expect(page.getByText('Agente E2E').first()).toBeVisible();
    expect(backend.tabelas.agents).toHaveLength(1);
    expect(backend.tabelas.agents[0]).toMatchObject({
      name: 'Agente E2E',
      status: 'draft',
      user_id: USUARIO_ID,
      workspace_id: WORKSPACE_ID,
    });

    await page.getByRole('checkbox').first().click();
    await page.getByRole('button', { name: 'Arquivar' }).click();
    await expect(page.getByText('1 agente(s) arquivado(s)')).toBeVisible();
    expect(backend.tabelas.agents[0].status).toBe('archived');
  });
});
