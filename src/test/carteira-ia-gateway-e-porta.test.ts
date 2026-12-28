import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  aplicarEscolha,
  conferirCarteira,
  registrarNaCarteira,
  tokensDaResposta,
  type BancoDaCarteira,
} from '../../supabase/functions/llm-gateway/carteira.ts';
import {
  atender,
  segredosDoSistema,
  sistemaDeclarado,
  VALIDADE_SEGUNDOS,
} from '../../supabase/functions/ia-carteira/porta.ts';

type Rpc = BancoDaCarteira['rpc'];
const banco = (resposta: Awaited<ReturnType<Rpc>>) => ({
  rpc: vi.fn<Rpc>(() => Promise.resolve(resposta)),
});
const elo = (provider: string, model = 'm', apiKey = `chave-${provider}`, priority = 2) => ({
  apiKey,
  provider,
  model,
  priority,
});

afterEach(() => vi.restoreAllMocks());

describe('gateway: conferir antes', () => {
  it('pergunta por quem pediu e deixa passar quando autorizado', async () => {
    const b = banco({
      data: { aplicavel: true, autorizado: true, motivo: 'com_saldo' },
      error: null,
    });
    const r = await conferirCarteira(b, { userId: 'u1', funcao: 'chat' });
    expect(r.allowed).toBe(true);
    expect(b.rpc).toHaveBeenCalledWith('ia_creditos_autorizar', {
      p_sistema: 'fator_x',
      p_funcao: 'chat',
      p_user_id: 'u1',
      p_rotina: false,
    });
  });

  it('servidor sem pessoa conta como rotina, não como livre', async () => {
    const b = banco({
      data: { aplicavel: true, autorizado: false, motivo: 'sem_credito' },
      error: null,
    });
    const r = await conferirCarteira(b, { userId: null, funcao: 'cron' });
    expect(r).toMatchObject({ allowed: false, reason: 'sem_credito' });
    expect(b.rpc.mock.calls[0][1]).toMatchObject({ p_user_id: null, p_rotina: true });
  });

  it('sem resposta válida a IA segue, e o erro fica registrado', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const quem = { userId: 'u1', funcao: 'chat' };
    const quedas: BancoDaCarteira[] = [
      banco({ data: null, error: { code: '57014', message: 'tempo esgotado' } }),
      banco({ data: null, error: { code: 'PGRST202' } }),
      banco({ data: null, error: null }),
      banco({ data: {}, error: null }),
      banco({ data: { autorizado: false }, error: null }),
      { rpc: () => Promise.reject(new Error('rede')) },
    ];
    for (const b of quedas) expect(await conferirCarteira(b, quem)).toEqual({ allowed: true });
    expect(erro).toHaveBeenCalledTimes(quedas.length);
    for (const [linha] of erro.mock.calls) {
      expect(JSON.parse(linha)).toMatchObject({
        event: 'carteira_ia_sem_resposta',
        funcao: 'chat',
      });
    }
  });

  it('banco pendurado: espera 3 segundos, segue e registra', async () => {
    vi.useFakeTimers();
    try {
      const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
      const pendente = conferirCarteira(
        { rpc: () => new Promise(() => {}) },
        { userId: 'u1', funcao: 'chat' },
      );
      await vi.advanceTimersByTimeAsync(2_999);
      expect(erro).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(await pendente).toEqual({ allowed: true });
      expect(erro).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('com a chave de barrar desligada ninguém para, nem com resposta negativa', async () => {
    const b = banco({ data: { aplicavel: false, autorizado: false }, error: null });
    expect((await conferirCarteira(b, { userId: 'u1', funcao: 'chat' })).allowed).toBe(true);
  });
});

describe('gateway: registrar depois', () => {
  it('usa os tokens do provedor e só estima o que ele não informou', () => {
    const texto = { entrada: 'a'.repeat(40), saida: 'b'.repeat(9) };
    expect(tokensDaResposta({ entrada: 100, saida: 200 }, texto)).toEqual({
      entrada: 100,
      saida: 200,
    });
    expect(tokensDaResposta({ entrada: 0, saida: 0 }, texto)).toEqual({ entrada: 10, saida: 3 });
    expect(tokensDaResposta({ entrada: 7, saida: 0 }, texto)).toEqual({ entrada: 7, saida: 3 });
  });

  it('cada chamada tem referência própria, nascida no servidor', async () => {
    const b = banco({ data: {}, error: null });
    const uso = { tokens: 10, modelo: 'm' };
    await registrarNaCarteira(b, { userId: 'u1', funcao: 'chat' }, uso);
    await registrarNaCarteira(b, { userId: 'u1', funcao: 'chat' }, uso);
    const [r1, r2] = b.rpc.mock.calls.map((c) => c[1]?.p_referencia);
    expect(r1).toMatch(/^[0-9a-f-]{36}$/);
    expect(r1).not.toBe(r2);
  });

  it('não registra zero e não derruba a resposta quando o banco falha', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const b = banco({ data: null, error: { message: 'x' } });
    await registrarNaCarteira(b, { userId: 'u1', funcao: 'chat' }, { tokens: 0, modelo: 'm' });
    expect(b.rpc).not.toHaveBeenCalled();
    await registrarNaCarteira(b, { userId: 'u1', funcao: 'chat' }, { tokens: 5, modelo: 'm' });
    expect(erro).toHaveBeenCalled();
  });
});

describe('gateway: provedor e modelo da tela', () => {
  const escolha = { aplicavel: true, autorizado: true, provedor: 'openrouter', modelo: 'x/y' };
  const semEnv = () => undefined;

  it('sem escolha, a cadeia não muda', () => {
    const cadeia = [elo('deepseek')];
    expect(aplicarEscolha(cadeia, undefined, semEnv)).toBe(cadeia);
    expect(aplicarEscolha(cadeia, { ...escolha, modelo: null }, semEnv)).toBe(cadeia);
  });

  it('a escolha vai na frente e a cadeia de sempre fica de reserva', () => {
    const r = aplicarEscolha([elo('deepseek')], escolha, (n) =>
      n === 'OPENROUTER_API_KEY' ? 'k' : undefined,
    );
    expect(r.map((e) => [e.provider, e.model, e.apiKey])).toEqual([
      ['openrouter', 'x/y', 'k'],
      ['deepseek', 'm', 'chave-deepseek'],
    ]);
  });

  it('usa a chave do próprio cliente antes da chave da plataforma', () => {
    const r = aplicarEscolha(
      [elo('openrouter', 'outro', 'do-cliente')],
      escolha,
      () => 'da-plataforma',
    );
    expect(r[0]).toMatchObject({ provider: 'openrouter', model: 'x/y', apiKey: 'do-cliente' });
  });

  it('provedor sem chave: avisa no log e segue a cadeia', () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    const cadeia = [elo('deepseek')];
    expect(aplicarEscolha(cadeia, escolha, semEnv)).toBe(cadeia);
    expect(erro.mock.calls[0][0]).toContain('escolha_de_ia_sem_chave');
  });
});

describe('porta ia-carteira', () => {
  it('cada sistema só tem o próprio segredo', () => {
    const env = 'zapp:a, gifts:b ,zapp:c,zapp_web:d,ruim';
    expect(segredosDoSistema(env, 'zapp')).toEqual(['a', 'c']);
    expect(segredosDoSistema(env, 'gifts')).toEqual(['b']);
    expect(segredosDoSistema(env, '')).toEqual([]);
    expect(segredosDoSistema(undefined, 'zapp')).toEqual([]);
  });

  it('lê só o nome do sistema antes de conferir a assinatura', () => {
    expect(sistemaDeclarado('{"sistema":"zapp"}')).toBe('zapp');
    for (const ruim of ['', 'x', 'null', '[]', '{"sistema":1}', '{"sistema":"a,b:c"}']) {
      expect(sistemaDeclarado(ruim)).toBe('');
    }
  });

  const base = { sistema: 'zapp', funcao: 'copiloto', referencia: 'ref-00000001' } as const;

  it('autorizar devolve a validade e não devolve o cadastro da pessoa', async () => {
    const b = banco({
      data: { autorizado: true, aplicavel: true, motivo: 'com_saldo', dp_colaborador_id: 'dp-1' },
      error: null,
    });
    const r = await atender(b, { ...base, acao: 'autorizar', email_corporativo: 'a@x.com' });
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({
      autorizado: true,
      aplicavel: true,
      validade_segundos: VALIDADE_SEGUNDOS,
    });
    expect(r.corpo).not.toHaveProperty('dp_colaborador_id');
  });

  it('consumir soma entrada e saída e leva a referência do sistema', async () => {
    const b = banco({
      data: { registrado: true, aplicavel: true, saldo_tokens: -5, acabou: true },
      error: null,
    });
    const r = await atender(b, {
      ...base,
      acao: 'consumir',
      rotina: true,
      tokens_entrada: 7,
      tokens_saida: 3,
      modelo: 'm',
    });
    expect(b.rpc).toHaveBeenCalledWith(
      'ia_creditos_registrar',
      expect.objectContaining({ p_tokens: 10, p_referencia: 'ref-00000001', p_rotina: true }),
    );
    expect(r.corpo).toEqual({ registrado: true, motivo: null, saldo_tokens: -5, acabou: true });
  });

  it('banco com erro ou resposta torta vira 503, nunca autorização', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const resposta of [
      { data: null, error: { message: 'x' } },
      { data: {}, error: null },
      { data: { autorizado: false }, error: null },
    ]) {
      const r = await atender(banco(resposta), { ...base, acao: 'autorizar', rotina: true });
      expect(r).toEqual({ status: 503, corpo: { error: 'carteira_indisponivel' } });
    }
  });
});
