/** Agente de navegador pela tela: executar, rever o resultado e excluir a sessão. */
import { test, expect } from '../playwright-fixture';
import {
  entrar,
  prepararBackend,
  MOTIVO_SEM_SUPABASE,
  SEM_SUPABASE_NO_BUILD,
  USUARIO_ID,
} from './helpers/backend-simulado';

const SESSAO_ID = '44444444-4444-4444-8444-444444444444';

test.describe('Agente de navegador', () => {
  test.skip(SEM_SUPABASE_NO_BUILD, MOTIVO_SEM_SUPABASE);

  test('executa um objetivo, mostra o resultado no replay e exclui', async ({ page }) => {
    const backend = await prepararBackend(page, {
      funcoes: {
        'browser-agent-run': (corpo, { tabelas }) => {
          const agora = new Date().toISOString();
          (tabelas.browser_sessions ??= []).push({
            id: SESSAO_ID,
            user_id: USUARIO_ID,
            workspace_id: null,
            agent_id: null,
            goal: corpo.goal,
            start_url: corpo.start_url,
            status: 'completed',
            steps: [],
            steps_count: 0,
            max_steps: corpo.max_steps,
            final_result: 'Preço encontrado na página de ofertas',
            error_message: null,
            cost_cents: 2,
            started_at: agora,
            ended_at: agora,
            created_at: agora,
          });
          return {
            session_id: SESSAO_ID,
            status: 'completed',
            steps_count: 0,
            final_result: 'Preço encontrado na página de ofertas',
            cost_cents: 2,
          };
        },
      },
    });
    await entrar(page);
    await page.goto('/browser-agent');

    await page.getByLabel('Objetivo').fill('Encontrar o preço da caneca');
    await page.getByLabel('URL inicial').fill('https://exemplo.invalid');
    await page.getByRole('button', { name: 'Executar agente' }).click();

    await expect(page.getByRole('cell', { name: 'Encontrar o preço da caneca' })).toBeVisible();
    expect(backend.chamadas.find((c) => c.funcao === 'browser-agent-run')?.corpo).toMatchObject({
      goal: 'Encontrar o preço da caneca',
      start_url: 'https://exemplo.invalid',
      max_steps: 10,
    });

    await page.getByRole('button', { name: 'Replay' }).click();
    const replay = page.getByRole('dialog');
    await expect(replay.getByText('Preço encontrado na página de ofertas')).toBeVisible();
    await replay.press('Escape');

    await page
      .getByRole('row', { name: /caneca/ })
      .getByRole('button')
      .last()
      .click();
    await expect(page.getByText('Nenhuma sessão ainda. Execute a primeira acima.')).toBeVisible();
    expect(backend.tabelas.browser_sessions).toHaveLength(0);
  });
});
