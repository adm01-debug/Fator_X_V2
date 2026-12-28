import { describe, expect, it } from 'vitest';

const NBSP = String.fromCharCode(160);
import {
  formatDate,
  formatDateTime,
  formatDateTimeLong,
  formatDateTimeShort,
  formatDateShort,
  formatDateTimeCompact,
  formatDuration,
  formatMoney,
  formatNumber,
  formatPercent,
  formatRelative,
  formatTime,
} from '@/lib/format';

describe('formatos unicos do sistema', () => {
  it('mostra dinheiro em real com virgula decimal', () => {
    // O Intl separa simbolo e numero com espaco nao separavel.
    expect(formatMoney(12345.67, 'BRL')).toBe(`R$${NBSP}12.345,67`);
  });

  it('mostra dinheiro em dolar', () => {
    expect(formatMoney(1234.5, 'USD')).toBe(`US$${NBSP}1.234,50`);
  });

  it('nao inventa valor quando falta o dado', () => {
    expect(formatMoney(null)).toBe('\u2014');
    expect(formatDate(undefined)).toBe('\u2014');
    expect(formatNumber(Number.NaN)).toBe('\u2014');
  });

  it('data no padrao dia/mes/ano', () => {
    expect(formatDate('2026-12-25T12:00:00Z')).toMatch(/^\d{2}\/\d{2}\/2026$/);
  });

  it('data curta com ano de dois digitos', () => {
    expect(formatDateShort('2026-12-25T12:00:00Z')).toMatch(/^25\/12\/26$/);
  });

  it('data e hora curta e longa', () => {
    expect(formatDateTimeShort('2026-12-25T12:00:00Z')).toMatch(/\d{2}:\d{2}$/);
    expect(formatDateTimeLong('2026-12-25T12:00:00Z')).toContain('2026');
    expect(formatDateTime('2026-12-25T12:00:00Z')).toMatch(/\d{2}:\d{2}$/);
  });

  it('duracao em unidade legivel', () => {
    expect(formatDuration(450)).toBe('450 ms');
    expect(formatDuration(12_300)).toBe('12,3 s');
    expect(formatDuration(65_000)).toBe('1min 05s');
    expect(formatDuration(3_930_000)).toBe('1h 05min');
    expect(formatDuration(90_000_000)).toBe('1d 1h');
  });

  it('tempo passado em texto curto', () => {
    expect(formatRelative(new Date())).toBe('agora');
    expect(formatRelative(Date.now() - 5 * 60_000)).toBe('5min');
    expect(formatRelative(Date.now() - 3 * 3_600_000)).toBe('3h');
    expect(formatRelative(Date.now() - 2 * 86_400_000)).toBe('2d');
  });

  it('porcentagem aceita fracao ou valor em cem', () => {
    expect(formatPercent(0.1234, 1)).toBe('12,3%');
    expect(formatPercent(12.34, 1, 'cem')).toBe('12,3%');
  });

  it('numero com casas fixas', () => {
    expect(formatNumber(1234.5, 2)).toBe('1.234,50');
    expect(formatNumber(1234.56)).toBe('1.235');
  });

  it('hora sai no fuso de Sao Paulo e so com hora e minuto', () => {
    expect(formatTime('2026-12-25T17:00:00Z')).toBe('14:00');
  });

  it('data e hora compactas usam a mesma fonte', () => {
    expect(formatDateTimeCompact('2026-12-25T17:00:00Z')).toBe('25/12/2026, 14:00');
  });
});
