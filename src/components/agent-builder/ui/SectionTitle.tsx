import type { LucideIcon } from 'lucide-react';

interface SectionTitleProps {
  icon?: LucideIcon;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
}

export function SectionTitle({ icon: Icon, title, subtitle, badge }: SectionTitleProps) {
  return (
    <div className="flex items-start gap-3 mb-5">
      {Icon && <Icon className="h-4 w-4 mt-1 shrink-0 text-muted-foreground" aria-hidden="true" />}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <h2 className="text-title-sm font-semibold text-foreground tracking-tight font-heading">
            {title}
          </h2>
          {badge}
        </div>
        {subtitle && <p className="text-meta text-muted-foreground mt-0.5">{subtitle}</p>}
      </div>
    </div>
  );
}
