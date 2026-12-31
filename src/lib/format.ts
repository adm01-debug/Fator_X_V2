const MOEDA = { BRL: 'BRL', USD: 'USD' } as const;

/** Converte texto, numero ou Date em Date, sem estourar em valor vazio. */
function paraData(valor: string | number | Date | null | undefined): Date | null {
  if (valor === null || valor === undefined || valor === '') return null;
  // Coluna DATE (`AAAA-MM-DD`) não tem hora: lida como UTC, viraria o dia anterior em São Paulo.
  const soData = typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor);
  const d = valor instanceof Date ? valor : new Date(soData ? `${valor}T12:00:00-03:00` : valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Fuso do sistema: toda data/hora exibida e a de Sao Paulo, independente do computador. */
const FUSO = 'America/Sao_Paulo';

export function formatDate(valor: string | number | Date | null | undefined): string {
  const d = paraData(valor);
  if (!d) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatDateTime(valor: string | number | Date | null | undefined): string {
  const d = paraData(valor);
  if (!d) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatMoney(
  valor: number | null | undefined,
  moeda: keyof typeof MOEDA = 'BRL',
  casas = 2,
): string {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return '—';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: MOEDA[moeda],
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  }).format(valor);
}

/** Data e hora curtas (`dd/mm/aa hh:mm`), o formato que a maior parte das telas usa. */
export function formatDateTimeShort(valor: string | number | Date | null | undefined): string {
  const d = paraData(valor);
  if (!d) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO,
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(d);
}

/** Data e hora com o mes por extenso abreviado (`25 de dez. de 2026, 14:30`). */
export function formatDateTimeLong(valor: string | number | Date | null | undefined): string {
  const d = paraData(valor);
  if (!d) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

/** Data curta com ano de dois digitos, como nas listagens do DataHub. */
export function formatDateShort(valor: string | number | Date | null | undefined): string {
  const d = paraData(valor);
  if (!d) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO,
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  }).format(d);
}

/** Data curta com a hora local (`25/12/2026, 14:30`), no fuso do sistema. */
export function formatDateTimeCompact(valor: string | number | Date | null | undefined): string {
  const d = paraData(valor);
  if (!d) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO,
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(d);
}

/** So o horario (`14:30`), no fuso do sistema. */
export function formatTime(valor: string | number | Date | null | undefined): string {
  const d = paraData(valor);
  if (!d) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUSO,
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

/** Duracao legivel a partir de milissegundos (`1h 05min`, `12,3 s`). */
export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const segundos = ms / 1000;
  if (segundos < 60) return `${formatNumber(segundos, 1)} s`;
  const minutos = Math.floor(segundos / 60);
  if (minutos < 60) return `${minutos}min ${String(Math.round(segundos % 60)).padStart(2, '0')}s`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `${horas}h ${String(minutos % 60).padStart(2, '0')}min`;
  const dias = Math.floor(horas / 24);
  return `${dias}d ${horas % 24}h`;
}

/** Tempo passado em texto curto (`agora`, `12min`, `3h`, `5d`) com data depois de uma semana. */
export function formatRelative(valor: string | number | Date | null | undefined): string {
  const d = paraData(valor);
  if (!d) return '—';
  const segundos = (Date.now() - d.getTime()) / 1000;
  if (segundos < 60) return 'agora';
  if (segundos < 3600) return `${Math.floor(segundos / 60)}min`;
  if (segundos < 86400) return `${Math.floor(segundos / 3600)}h`;
  if (segundos < 86400 * 7) return `${Math.floor(segundos / 86400)}d`;
  return formatDate(d);
}

/** Numero em pt-BR com casas decimais fixas. */
export function formatNumber(valor: number | null | undefined, casas = 0): string {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return '—';
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  }).format(valor);
}

/** Fracao em porcentagem (`0.1234` vira `12,3%`); `escala` quando o valor ja vem em 0-100. */
export function formatPercent(
  valor: number | null | undefined,
  casas = 0,
  escala: 'fracao' | 'cem' = 'fracao',
): string {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return '—';
  const base = escala === 'fracao' ? valor * 100 : valor;
  return `${formatNumber(base, casas)}%`;
}
