import { type LegendItem } from './types';

export function ChartLegend({ items }: { items: LegendItem[] }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-2">
      {items.map((item) => (
        <div key={item.label} className="flex items-center gap-1.5 text-meta text-muted-foreground">
          <div className="h-2 w-2 rounded-sm shrink-0" style={{ backgroundColor: item.color }} />
          <span className="whitespace-nowrap">{item.label}</span>
        </div>
      ))}
    </div>
  );
}
