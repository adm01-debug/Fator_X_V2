/** Sessão de voz pela tela: abrir o microfone, encerrar, ver no histórico e excluir. */
import { test, expect } from '../playwright-fixture';
import {
  entrar,
  prepararBackend,
  MOTIVO_SEM_SUPABASE,
  SEM_SUPABASE_NO_BUILD,
  USUARIO_ID,
  WORKSPACE_ID,
} from './helpers/backend-simulado';

test.describe('Agente de voz', () => {
  test.skip(SEM_SUPABASE_NO_BUILD, MOTIVO_SEM_SUPABASE);

  test('inicia, encerra e exclui uma sessão', async ({ page }) => {
    const backend = await prepararBackend(page, {
      funcoes: {
        'voice-session': (corpo, { tabelas }) => {
          const sessoes = (tabelas.voice_sessions ??= []);
          if (corpo.action === 'end') {
            const sessao = sessoes.find((s) => s.id === corpo.session_id);
            Object.assign(sessao ?? {}, { status: 'ended', duration_ms: 4200 });
            return sessao;
          }
          const sessao = {
            id: '33333333-3333-4333-8333-333333333333',
            user_id: USUARIO_ID,
            workspace_id: WORKSPACE_ID,
            agent_id: null,
            status: 'active',
            started_at: new Date().toISOString(),
            ended_at: null,
            duration_ms: 0,
            transcript: [],
            cost_cents: 0,
          };
          sessoes.push(sessao);
          return sessao;
        },
      },
    });
    // O runner não tem microfone: entrega um fluxo de áudio mudo.
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () =>
        new AudioContext().createMediaStreamDestination().stream;
    });
    await entrar(page);
    await page.goto('/voice-agents');

    await page.getByRole('button', { name: 'Iniciar Conversa' }).click();
    await expect(page.getByText('Aguardando sua fala...')).toBeVisible();
    await page.getByRole('button', { name: 'Encerrar Sessão' }).click();

    await expect(page.getByText('4.2s · 0 turnos')).toBeVisible();
    const daVoz = backend.chamadas.filter((c) => c.funcao === 'voice-session');
    expect(daVoz.map((c) => c.corpo.action)).toEqual(['start', 'end']);

    await page.getByRole('button', { name: 'Excluir sessão' }).click();
    await expect(page.getByText('Nenhuma sessão ainda.')).toBeVisible();
    expect(backend.tabelas.voice_sessions).toHaveLength(0);
  });
});
