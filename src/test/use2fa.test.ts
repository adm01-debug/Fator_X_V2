import { act, renderHook, waitFor } from '@testing-library/react';
import { Secret, TOTP } from 'otpauth';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  upsert: vi.fn(),
  del: vi.fn(),
  eq: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { rpc: mocks.rpc, from: mocks.from },
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-fixture', email: 'fixture@example.invalid' } }),
}));

import { generateBackupCodes, use2FA } from '@/hooks/use2FA';

const SECRET = new Secret({ size: 20 }).base32;
const BACKUP_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/;

function currentCode(secret: string) {
  return new TOTP({ secret: Secret.fromBase32(secret) }).generate();
}

function wrongCodeFor(secret: string) {
  const valid = currentCode(secret);
  const flipped = (Number(valid[valid.length - 1]) + 5) % 10;
  return valid.slice(0, -1) + String(flipped);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockImplementation((fn: string) => {
    if (fn === 'enable_my_2fa') return Promise.resolve({ data: true, error: null });
    if (fn === 'disable_my_2fa') return Promise.resolve({ data: null, error: null });
    return Promise.resolve({
      data: [
        {
          enabled: true,
          last_verified_at: '2026-01-02T03:04:05.000Z',
          configured_at: '2025-12-01T00:00:00.000Z',
        },
      ],
      error: null,
    });
  });
});

describe('use2FA lê o status pela RPC get_my_2fa_status', () => {
  it('usa a RPC como fonte e não consulta a tabela direto', async () => {
    const { result } = renderHook(() => use2FA());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(mocks.rpc).toHaveBeenCalledWith('get_my_2fa_status');
    expect(mocks.from).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({
      enabled: true,
      hasRecord: true,
      lastVerifiedAt: '2026-01-02T03:04:05.000Z',
      configuredAt: '2025-12-01T00:00:00.000Z',
    });
  });

  it('RPC com erro não vira "não tem 2FA": estado desconhecido bloqueia a ativação', async () => {
    mocks.rpc.mockImplementation((fn: string) =>
      fn === 'get_my_2fa_status'
        ? Promise.resolve({ data: null, error: { code: '42501', message: 'permission denied' } })
        : Promise.resolve({ data: true, error: null }),
    );
    const { result } = renderHook(() => use2FA());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.error).toBe('permission denied');

    await act(async () => {
      await expect(result.current.enable(SECRET, currentCode(SECRET))).rejects.toThrow(
        'Não foi possível confirmar o estado atual do 2FA',
      );
    });
    // Nenhuma RPC de gravação: ativar sobrescreveria o segredo de quem já tem 2FA.
    expect(mocks.rpc).not.toHaveBeenCalledWith('enable_my_2fa', expect.anything());
    expect(result.current.enabled).toBe(false);
  });

  it('sem linha na RPC, o usuário aparece como desativado', async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    const { result } = renderHook(() => use2FA());

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current).toMatchObject({
      enabled: false,
      hasRecord: false,
      lastVerifiedAt: null,
      configuredAt: null,
      error: null,
    });
  });
});

describe('enable grava pela RPC enable_my_2fa', () => {
  it('o banco recusando o código não ativa o fator', async () => {
    mocks.rpc.mockImplementation((fn: string) =>
      fn === 'enable_my_2fa'
        ? Promise.resolve({ data: null, error: { message: 'código inválido' } })
        : Promise.resolve({ data: [{ enabled: false }], error: null }),
    );
    const { result } = renderHook(() => use2FA());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await expect(result.current.enable(SECRET, wrongCodeFor(SECRET))).rejects.toThrow(
        'código inválido',
      );
    });

    // Colunas secret/backup_codes são REVOKE para authenticated: gravar direto
    // falharia sempre, então nunca se escreve na tabela pelo cliente.
    expect(mocks.from).not.toHaveBeenCalled();
    expect(result.current.enabled).toBe(false);
  });

  it('código válido grava o segredo e devolve 8 códigos de recuperação únicos', async () => {
    const { result } = renderHook(() => use2FA());
    await waitFor(() => expect(result.current.loading).toBe(false));

    let codes: string[] = [];
    await act(async () => {
      codes = await result.current.enable(SECRET, currentCode(SECRET));
    });

    expect(mocks.rpc).toHaveBeenCalledWith('enable_my_2fa', {
      _secret: SECRET,
      _token: expect.stringMatching(/^[0-9]{6}$/),
      _backup_codes: codes,
    });
    expect(mocks.from).not.toHaveBeenCalled();
    expect(result.current.enabled).toBe(true);
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    codes.forEach((code) => expect(code).toMatch(BACKUP_PATTERN));
  });
});

describe('disable remove o fator do usuário', () => {
  it('apaga a linha do próprio usuário e volta o estado a inativo', async () => {
    const { result } = renderHook(() => use2FA());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.disable();
    });

    expect(mocks.rpc).toHaveBeenCalledWith('disable_my_2fa');
    expect(result.current).toMatchObject({ enabled: false, hasRecord: false });
  });
});

describe('generateBackupCodes', () => {
  it('usa CSPRNG e alfabeto sem caracteres ambíguos', () => {
    const first = generateBackupCodes();
    expect(first).toHaveLength(8);
    first.forEach((code) => expect(code).toMatch(BACKUP_PATTERN));
    expect(generateBackupCodes()).not.toEqual(first);
  });
});

describe('generateBackupCodes — distribuição', () => {
  it('1.000 códigos: comprimento 10, alfabeto fechado e zero duplicata', () => {
    const codigos = generateBackupCodes(1000);
    expect(codigos).toHaveLength(1000);
    for (const codigo of codigos) expect(codigo).toMatch(BACKUP_PATTERN);
    expect(new Set(codigos).size).toBe(1000);
  });

  it('os bytes vêm do CSPRNG, e os >= 248 são descartados em vez de virar símbolo', () => {
    // 248..255 enviesariam os 8 primeiros símbolos; 0..30 e 31..61 cobrem o alfabeto 2 vezes.
    const lote = [...Array.from({ length: 8 }, (_, i) => 248 + i), ...Array.from({ length: 56 }, (_, i) => i)];
    const sorteio = vi.spyOn(crypto, 'getRandomValues').mockImplementation((alvo) => {
      (alvo as Uint8Array).set(lote);
      return alvo;
    });
    const aleatorio = vi.spyOn(Math, 'random');
    try {
      const [um, dois, tres, quatro] = generateBackupCodes(4);
      expect(sorteio).toHaveBeenCalled();
      expect(aleatorio).not.toHaveBeenCalled();
      const seguidos = um + dois + tres + quatro;
      // Descartados os 8 primeiros, os bytes 0..39 viram o alfabeto em ordem e recomeçam em 31.
      expect(new Set(seguidos.slice(0, 31)).size).toBe(31);
      expect(seguidos.slice(31)).toBe(seguidos.slice(0, 9));
    } finally {
      sorteio.mockRestore();
      aleatorio.mockRestore();
    }
  });

  it('sem viés de módulo: nenhum símbolo domina a amostra', () => {
    const simbolos = generateBackupCodes(1000).join('').split('');
    const contagem = new Map<string, number>();
    for (const s of simbolos) contagem.set(s, (contagem.get(s) ?? 0) + 1);
    const esperado = simbolos.length / 31;
    // Com 10.000 símbolos, 322 esperados por símbolo; ±35% cobre a variação
    // aleatória e ainda reprova o viés antigo (9/256 contra 8/256 nos 8
    // primeiros símbolos acumulava desvio sistemático).
    expect(contagem.size).toBe(31);
    for (const [, n] of contagem) {
      expect(n).toBeGreaterThan(esperado * 0.65);
      expect(n).toBeLessThan(esperado * 1.35);
    }
  });
});
