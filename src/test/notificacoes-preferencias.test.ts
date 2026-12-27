import { describe, it, expect, beforeEach, vi } from 'vitest';

const filtros = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('@/services/userFilterPreferencesService', () => ({
  getUserFilters: filtros.get,
}));

import {
  PADRAO_NOTIFICACOES,
  ESCOPO_NOTIFICACOES,
  normalizarNotificacoes,
  avisoPermitido,
  carregarNotificacoes,
  notificarMudanca,
  limparCacheNotificacoes,
  EVENTO_PARA_CHAVE,
} from '@/lib/notifications/preferencias';

describe('preferências da matriz de notificações', () => {
  beforeEach(() => {
    filtros.get.mockReset();
    limparCacheNotificacoes();
  });

  it('mantém o padrão para chave ausente ou de tipo errado', () => {
    const r = normalizarNotificacoes({ errors: false, slack: 'sim', lixo: true });
    expect(r.errors).toBe(false);
    expect(r.slack).toBe(PADRAO_NOTIFICACOES.slack);
    expect(r).not.toHaveProperty('lixo');
  });

  it('evento desligado na matriz não gera aviso; ligado gera', () => {
    const desligado = { ...PADRAO_NOTIFICACOES, errors: false };
    expect(avisoPermitido('agent.error', desligado)).toBe(false);
    expect(avisoPermitido('agent.error', PADRAO_NOTIFICACOES)).toBe(true);
  });

  it('evento sem chave mapeada nunca é silenciado', () => {
    const tudoDesligado = Object.fromEntries(
      Object.keys(PADRAO_NOTIFICACOES).map((k) => [k, false]),
    ) as unknown as typeof PADRAO_NOTIFICACOES;
    expect(avisoPermitido('evento.novo.sem.mapa', tudoDesligado)).toBe(true);
    expect(avisoPermitido('evento.novo.sem.mapa', null)).toBe(true);
  });

  it('lê a matriz do escopo certo e usa cache curto', async () => {
    filtros.get.mockResolvedValue({ billing: true });
    const primeira = await carregarNotificacoes();
    expect(filtros.get).toHaveBeenCalledWith(ESCOPO_NOTIFICACOES, { lancarErro: true });
    expect(primeira.billing).toBe(true);
    await carregarNotificacoes();
    expect(filtros.get).toHaveBeenCalledTimes(1);
  });

  it('gravação avisa o observador e vale para os próximos avisos', async () => {
    const visto: boolean[] = [];
    const { observarNotificacoes } = await import('@/lib/notifications/preferencias');
    const parar = observarNotificacoes((v) => visto.push(v.errors));
    notificarMudanca({ ...PADRAO_NOTIFICACOES, errors: false });
    parar();
    expect(visto).toEqual([false]);
    const atuais = await carregarNotificacoes();
    expect(ativos(atuais)).toBe(false);
    expect(filtros.get).not.toHaveBeenCalled();
  });

  it('falha de leitura devolve o padrão em vez de quebrar', async () => {
    filtros.get.mockRejectedValue(new Error('sem rede'));
    const r = await carregarNotificacoes(true);
    expect(r).toEqual(PADRAO_NOTIFICACOES);
  });

  it('todo evento mapeado aponta para uma chave existente', () => {
    for (const chave of Object.values(EVENTO_PARA_CHAVE)) {
      expect(PADRAO_NOTIFICACOES).toHaveProperty(chave);
    }
  });
});

function ativos(v: Record<string, boolean>) {
  return v.errors;
}
