const MOEDA = { BRL: "BRL", USD: "USD" } as const;

/** Converte texto, numero ou Date em Date, sem estourar em valor vazio. */
function paraData(valor: string | number | Date | null | undefined): Date | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const d = valor instanceof Date ? valor : new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(valor: string | number | Date | null | undefined): string {
  const d = paraData(valor);
  if (!d) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

export function formatDateTime(valor: string | number | Date | null | undefined): string {
  const d = paraData(valor);
  if (!d) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatMoney(
  valor: number | null | undefined,
  moeda: keyof typeof MOEDA = "BRL",
  casas = 2,
): string {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return "—";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: MOEDA[moeda],
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  }).format(valor);
}