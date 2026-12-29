/**
 * GenerativeUI — Renders dynamic UI components from agent responses.
 * Implements A2UI spec basics: agents can output structured UI instead of just text.
 *
 * Supported widgets: table, form, chart, card, progress, alert, code, text, list
 */
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { UIWidget } from '@/lib/a2ui';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export type { UIWidget } from '@/lib/a2ui';

export interface GenerativeUIProps {
  widgets: UIWidget[];
  onAction?: (action: string, data: Record<string, unknown>) => void;
}

function TableWidget({ widget }: { widget: UIWidget }) {
  const rows = (widget.data.rows || []) as Array<Record<string, string>>;
  const columns = (widget.data.columns || Object.keys(rows[0] || {})) as string[];
  return (
    <div className="bg-secondary/30 rounded-lg overflow-hidden border border-border/30">
      {widget.title && (
        <div className="px-3 py-2 text-meta font-bold text-foreground border-b border-border/30">
          {widget.title}
        </div>
      )}
      <Table className="text-meta">
        <TableHeader>
          <TableRow>
            {columns.map((c) => (
              <TableHead key={c} className="text-muted-foreground">
                {c}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow key={i}>
              {columns.map((c) => (
                <TableCell key={c} className="text-foreground">
                  {row[c]}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function CardWidget({
  widget,
  onAction,
}: {
  widget: UIWidget;
  onAction?: (action: string, data: Record<string, unknown>) => void;
}) {
  const {
    title: cardTitle,
    description,
    metrics,
    actions,
  } = widget.data as {
    title?: string;
    description?: string;
    metrics?: Array<{ label: string; value: string; color?: string }>;
    actions?: Array<{ label: string; action: string }>;
  };
  return (
    <div className="space-y-3 p-5">
      {(cardTitle || widget.title) && (
        <h4 className="text-body-sm font-bold text-foreground">{cardTitle || widget.title}</h4>
      )}
      {description && <p className="text-meta text-muted-foreground">{description}</p>}
      {metrics && (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
          {metrics.map((m, i) => (
            <div
              key={i}
              className="bg-secondary/30 rounded p-2 text-center border border-border/20"
            >
              <div className="text-title-sm font-bold text-primary">{m.value}</div>
              <div className="text-meta text-muted-foreground">{m.label}</div>
            </div>
          ))}
        </div>
      )}
      {actions && (
        <div className="flex gap-2">
          {actions.map((a, i) => (
            <Button
              key={i}
              size="sm"
              variant="outline"
              className="text-meta"
              disabled={!onAction}
              aria-label={a.label}
              onClick={() => onAction?.(a.action, widget.data)}
            >
              {a.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function ProgressWidget({ widget }: { widget: UIWidget }) {
  const { steps, current } = widget.data as { steps: string[]; current: number };
  return (
    <div className="space-y-2 p-5">
      {widget.title && <h4 className="text-body-sm font-bold text-foreground">{widget.title}</h4>}
      {steps.map((step, i) => (
        <div
          key={i}
          className={`flex items-center gap-2 text-meta ${i < current ? 'text-nexus-emerald' : i === current ? 'text-primary' : 'text-muted-foreground'}`}
        >
          <span>{i < current ? null : i === current ? '⏳' : '○'}</span>
          <span>{step}</span>
        </div>
      ))}
    </div>
  );
}

function AlertWidget({ widget }: { widget: UIWidget }) {
  const { severity, message } = widget.data as {
    severity: 'info' | 'warning' | 'error' | 'success';
    message: string;
  };
  const colorMap = {
    info: 'bg-primary/10 border-primary/30 text-primary',
    warning: 'bg-nexus-amber/10 border-nexus-amber/30 text-nexus-amber',
    error: 'bg-destructive/10 border-destructive/30 text-destructive',
    success: 'bg-nexus-emerald/10 border-nexus-emerald/30 text-nexus-emerald',
  };
  return (
    <div className={`rounded-lg p-3 text-meta border ${colorMap[severity]}`}>
      <Badge variant="outline" className="mb-1">
        {severity}
      </Badge>
      <p className="text-foreground">{message}</p>
    </div>
  );
}

function CodeWidget({ widget }: { widget: UIWidget }) {
  const { language, code } = widget.data as { language?: string; code: string };
  return (
    <div className="bg-secondary/30 rounded-lg overflow-hidden border border-border/30">
      {(widget.title || language) && (
        <div className="px-3 py-1.5 text-meta text-muted-foreground border-b border-border/30">
          {widget.title || language}
        </div>
      )}
      <pre className="p-3 text-meta text-foreground overflow-x-auto font-mono">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function ListWidget({ widget }: { widget: UIWidget }) {
  const items = (widget.data.items || []) as Array<string | Record<string, unknown>>;
  if (items.length === 0) {
    return <div className="text-meta text-muted-foreground">Lista vazia</div>;
  }
  return (
    <div className="space-y-1 p-5">
      {widget.title && <h4 className="text-body-sm font-bold text-foreground">{widget.title}</h4>}
      <ul className="list-disc pl-5 space-y-0.5 text-meta text-foreground">
        {items.map((item, i) => (
          <li key={i}>
            {typeof item === 'string'
              ? item
              : String(
                  (item as Record<string, unknown>).label ??
                    (item as Record<string, unknown>).text ??
                    JSON.stringify(item),
                )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ChartWidget({ widget }: { widget: UIWidget }) {
  const { series, unit } = widget.data as {
    series?: Array<{ label: string; value: number }>;
    unit?: string;
  };
  const data = series || [];
  const max = data.reduce((m, s) => Math.max(m, Number(s.value) || 0), 0);
  if (data.length === 0) {
    return <div className="text-meta text-muted-foreground">Gráfico sem dados</div>;
  }
  return (
    <div className="space-y-2 p-5">
      {widget.title && <h4 className="text-body-sm font-bold text-foreground">{widget.title}</h4>}
      {data.map((s, i) => {
        const pct = max > 0 ? Math.round(((Number(s.value) || 0) / max) * 100) : 0;
        return (
          <div key={i} className="space-y-0.5">
            <div className="flex justify-between text-meta text-muted-foreground">
              <span>{s.label}</span>
              <span className="text-foreground">
                {s.value}
                {unit ? ` ${unit}` : ''}
              </span>
            </div>
            <div
              className="h-2 rounded bg-secondary/40 overflow-hidden"
              role="img"
              aria-label={`${s.label}: ${s.value}${unit ? ' ' + unit : ''}`}
            >
              <div className="h-full bg-primary rounded" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function FormWidget({
  widget,
  onAction,
}: {
  widget: UIWidget;
  onAction?: GenerativeUIProps['onAction'];
}) {
  const { fields, submitLabel } = widget.data as {
    fields?: Array<{
      name: string;
      label?: string;
      type?: string;
      placeholder?: string;
      required?: boolean;
      options?: string[];
    }>;
    submitLabel?: string;
  };
  const [values, setValues] = useState<Record<string, string>>({});
  const campos = fields || [];
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        onAction?.('submit', { ...widget.data, values });
      }}
    >
      {widget.title && <h4 className="text-body-sm font-bold text-foreground">{widget.title}</h4>}
      {campos.map((f) => (
        <label key={f.name} className="block text-meta text-muted-foreground">
          {f.label || f.name}
          {f.type === 'select' ? (
            <span data-campo={f.name} data-obrigatorio={f.required ? 'sim' : undefined}>
              <Select
                value={values[f.name] || ''}
                onValueChange={(v) => setValues((prev) => ({ ...prev, [f.name]: v }))}
                required={f.required}
              >
                <SelectTrigger
                  aria-label={f.label || f.name}
                  className="mt-1 h-9 w-full rounded border-border bg-muted text-body-sm text-foreground"
                >
                  <SelectValue placeholder={f.placeholder || 'Selecione...'} />
                </SelectTrigger>
                <SelectContent>
                  {(f.options || []).map((o) => (
                    <SelectItem key={o} value={o}>
                      {o}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </span>
          ) : (
            <Input
              type={f.type || 'text'}
              value={values[f.name] || ''}
              onChange={(e) => setValues((prev) => ({ ...prev, [f.name]: e.target.value }))}
              placeholder={f.placeholder}
              required={f.required}
              aria-label={f.label || f.name}
              className="mt-1 w-full bg-muted border border-border rounded px-2 py-1 text-body-sm text-foreground"
            />
          )}
        </label>
      ))}
      <Button
        type="submit"
        size="sm"
        variant="outline"
        className="text-meta"
        disabled={!onAction || campos.length === 0}
      >
        {submitLabel || 'Enviar'}
      </Button>
    </form>
  );
}

export function GenerativeUI({ widgets, onAction }: GenerativeUIProps) {
  return (
    <div className="space-y-3">
      {widgets.map((w, i) => {
        switch (w.type) {
          case 'form':
            return <FormWidget key={i} widget={w} onAction={onAction} />;
          case 'chart':
            return <ChartWidget key={i} widget={w} />;
          case 'list':
            return <ListWidget key={i} widget={w} />;
          case 'table':
            return <TableWidget key={i} widget={w} />;
          case 'card':
            return <CardWidget key={i} widget={w} onAction={onAction} />;
          case 'progress':
            return <ProgressWidget key={i} widget={w} />;
          case 'alert':
            return <AlertWidget key={i} widget={w} />;
          case 'code':
            return <CodeWidget key={i} widget={w} />;
          case 'text':
            return (
              <p key={i} className="text-body-sm text-foreground">
                {String(w.data.content)}
              </p>
            );
          default:
            return (
              <div key={i} className="text-meta text-muted-foreground">
                [Widget: {w.type}]
              </div>
            );
        }
      })}
    </div>
  );
}
