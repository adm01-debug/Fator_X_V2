import { describe, expect, it, vi } from 'vitest';

// Prova ponta a ponta: o SDK de verdade, com a configuração de verdade; o que
// sairia pela rede é interceptado e conferido.
describe('initSentry: o que sai do navegador', () => {
  it('envia o erro e o desempenho sem dado de pessoa e sem gravação de tela', async () => {
    const enviados: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: unknown, opcoes?: { body?: unknown }) => {
        const corpo = opcoes?.body;
        enviados.push(typeof corpo === 'string' ? corpo : new TextDecoder().decode(corpo as never));
        return new Response('{}', { status: 200 });
      }),
    );
    vi.stubEnv('VITE_SENTRY_DSN', 'https://0000000000000000000000000000dead@o1.ingest.example/1');
    vi.spyOn(Math, 'random').mockReturnValue(0); // força a amostragem de desempenho
    window.history.pushState({}, '', '/help/acme/forum/segredotopico?nome=segredoquery');
    Object.defineProperty(document, 'referrer', { value: 'https://r.exemplo.com/?q=segredoref' });
    const botao = document.createElement('button');
    botao.setAttribute('aria-label', 'Excluir segredorotulo');
    document.body.appendChild(botao);

    const { initSentry, captureException, Sentry } = await import('./sentry');
    initSentry();
    Sentry.setUser({ id: 'u-1', email: 'segredo@exemplo.com', username: 'segredonome' });
    botao.click();
    globalThis.console.warn('segredoconsole');
    Sentry.startSpan(
      {
        name: 'GET /rest/v1/x?nome=ilike.segredospan',
        op: 'http.client',
        attributes: { 'url.full': 'https://p.co/rest/v1/x?nome=segredoatributo' },
      },
      () => undefined,
    );
    captureException(new Error('falha de segredo2@exemplo.com'), { cpf: '123.456.789-09' });
    captureException({ code: '23505', message: 'duplicado', details: 'segredodetalhe' } as never, {
      senha: 'segredosenha',
      token: 'segredochave',
    });
    // Alternado com outro aviso para o SDK não descartar como duplicado antes do teto.
    for (let i = 0; i < 5; i += 1) {
      Sentry.captureMessage('aviso repetido de segredo3@exemplo.com');
      Sentry.captureMessage(`outro aviso ${i}`);
    }
    await Sentry.flush(3000);

    const tudo = enviados.join('\n');
    // Conta os eventos, não as trilhas que citam o aviso.
    const avisos = tudo
      .split('\n')
      .filter((linha) => linha.startsWith('{'))
      .map((linha) => JSON.parse(linha) as { event_id?: string; message?: string })
      .filter((item) => item.message === 'aviso repetido de [email]');
    expect(avisos).toHaveLength(2);
    expect(tudo).not.toContain('Referer');
    expect(tudo).toContain('falha de [email]');
    expect(tudo).toContain('GET /rest/v1/x');
    expect(tudo).not.toContain('segredo');
    expect(tudo).not.toContain('123.456.789-09');
    expect(tudo).not.toContain('replay_');
    expect(tudo).not.toContain('ip_address');
    await Sentry.close(1000);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
});
