import { memo, type ReactNode } from 'react';
import { LucideIcon } from 'lucide-react';

interface SparklineProps {
  data: number[];
  color?: string;
  width?: number;
  height?: number;
}

function Sparkline({
  data,
  color = 'hsl(var(--primary))',
  width = 64,
  height = 24,
}: SparklineProps) {
  if (!data.length) return null;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * width;
      const y = height - ((v - min) / range) * (height - 4) - 2;
      return `${x},${y}`;
    })
    .join(' ');

  // Area fill
  const areaPoints = `0,${height} ${points} ${width},${height}`;

  return (
    <svg width={width} height={height} className="overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id="sparkGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={areaPoints} fill="url(#sparkGrad)" />
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Last point dot */}
      {data.length > 1 && (
        <circle
          cx={width}
          cy={height - ((data[data.length - 1] - min) / range) * (height - 4) - 2}
          r="2"
          fill={color}
        />
      )}
    </svg>
  );
}

interface MetricCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: LucideIcon | ReactNode;
  trend?: { value: string; positive: boolean };
  sparklineData?: number[];
  sparklineColor?: string;
  className?: string;
  /** Faixas de quatro ou mais números na mesma tela. */
  compact?: boolean;
  /** Cor do número (alerta, erro, sucesso). Padrão: cor do texto. */
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'muted' | 'primary';
  /** Destaque de borda para cartão em atenção. */
  highlight?: boolean;
  loading?: boolean;
}

export const MetricCard = memo(function MetricCard({
  title,
  value,
  subtitle,
  icon: Icon,
  trend,
  sparklineData,
  sparklineColor,
  className = '',
  compact = false,
  tone = 'default',
  highlight = false,
  loading = false,
}: MetricCardProps) {
  // `memo` e `forwardRef` não são componentes válidos como child: desembrulha.
  const Icone: LucideIcon | null =
    typeof Icon === 'function'
      ? (Icon as LucideIcon)
      : Icon && typeof Icon === 'object' && 'type' in Icon
        ? ((Icon as { type: LucideIcon }).type ?? null)
        : null;
  const iconeElemento = Icon && !Icone ? (Icon as ReactNode) : null;
  const temIcone = Boolean(Icone || iconeElemento);

  const toneClass = {
    default: '',
    success: 'text-nexus-emerald',
    warning: 'text-nexus-amber',
    danger: 'text-destructive',
    muted: 'text-muted-foreground',
    primary: 'text-primary',
  }[tone];
  const texto = String(value ?? '');
  return (
    <div
      className={`nexus-metric-card group rounded-xl border bg-card text-card-foreground shadow-nexus-sm ${highlight ? 'border-destructive/40' : 'border-border/50'} ${className} ${compact ? 'p-4' : 'p-5'}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            {Icone && (
              <Icone className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
            {iconeElemento}
            <p className="truncate text-meta font-medium text-muted-foreground uppercase tracking-wider">
              {title}
            </p>
          </div>
          {loading ? (
            <div
              className={`mt-1.5 w-24 animate-pulse rounded bg-muted ${compact ? 'h-5' : 'h-7'}`}
              aria-hidden="true"
            />
          ) : (
            <p
              className={`mt-1.5 truncate font-extrabold text-numeric animate-number-pop ${
                tone !== 'default' ? toneClass : 'text-foreground'
              } ${compact ? 'text-title-lg' : 'text-hero'}`}
              title={texto}
            >
              {texto}
            </p>
          )}
          {subtitle && (
            <p className="mt-0.5 truncate text-meta text-muted-foreground/70" title={subtitle}>
              {subtitle}
            </p>
          )}
          {trend && (
            <div className="flex items-center gap-1.5 mt-1.5">
              <span
                className={`inline-flex items-center gap-0.5 text-meta font-semibold px-1.5 py-0.5 rounded-md ${
                  trend.positive
                    ? 'bg-nexus-emerald/10 text-nexus-emerald'
                    : 'bg-nexus-rose/10 text-nexus-rose'
                }`}
              >
                {trend.positive ? '↑' : '↓'} {trend.value}
              </span>
            </div>
          )}
        </div>
        {(temIcone || (sparklineData && sparklineData.length > 1)) && (
          <div className="flex shrink-0 flex-col items-end gap-2">
            {temIcone && (
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary transition-all group-hover:bg-primary/15 group-hover:scale-110"
                aria-hidden="true"
              >
                {Icone ? <Icone className="h-4 w-4 icon-hover-bounce" /> : iconeElemento}
              </div>
            )}
            {sparklineData && sparklineData.length > 1 && (
              <Sparkline data={sparklineData} color={sparklineColor} />
            )}
          </div>
        )}
      </div>
    </div>
  );
});
