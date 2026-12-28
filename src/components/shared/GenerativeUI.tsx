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

export type { UIWidget } from '@/lib/a2ui';

/** O `data` vem do modelo: campo ausente ou de outro formato não pode derrubar a conversa. */
function lista<T>(valor: unknown): T[] {
  return Array.isArray(valor) ? valor.filter((v) => v !== null && v !== undefined) : [];
}
function objetos<T extends object>(valor: unknown): T[] {
  return lista<T>(valor).filter((v) => typeof v === 'object');
}
function texto(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  return typeof valor === 'object' ? JSON.stringify(valor) : String(valor);
}

export interface GenerativeUIProps {
  widgets: UIWidget[];
  onAction?: (action: string, data: Record<string, unknown>) => void;
}

function TableWidget({ widget }: { widget: UIWidget }) {
  const rows = objetos<Record<string, unknown>>(widget.data.rows);
  const colunas = lista<unknown>(widget.data.columns).map(texto);
  const columns = colunas.length > 0 ? colunas : Object.keys(rows[0] || {});
  return (
    <div className="bg-secondary/30 rounded-lg overflow-hidden border border-border/30">
      {widget.title && (
        <div className="px-3 py-2 text-meta font-bold text-foreground border-b border-border/30">
          {widget.title}
        </div>
      )}
      <table className="w-full text-meta">
        <thead>
          <tr>
            {columns.map((c) => (
              <th
                key={c}
                className="px-3 py-2 text-left text-muted-foreground border-b border-border/30"
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-border/20 hover:bg-secondary/50">
              {columns.map((c) => (
                <td key={c} className="px-3 py-2 text-foreground">
                  {texto(row[c])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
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
  const cardTitle = texto(widget.data.title);
  const description = texto(widget.data.description);
  const metrics = objetos<{ label?: unknown; value?: unknown }>(widget.data.metrics);
  const actions = objetos<{ label?: unknown; action?: unknown }>(widget.data.actions);
  return (
    <div className="nexus-card space-y-3">
      {(cardTitle || widget.title) && (
        <h4 className="text-body-sm font-bold text-foreground">{cardTitle || widget.title}</h4>
      )}
      {description && <p className="text-meta text-muted-foreground">{description}</p>}
      {metrics.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {metrics.map((m, i) => (
            <div
              key={i}
              className="bg-secondary/30 rounded p-2 text-center border border-border/20"
            >
              <div className="text-title-sm font-bold text-primary">{texto(m.value)}</div>
              <div className="text-meta text-muted-foreground">{texto(m.label)}</div>
            </div>
          ))}
        </div>
      )}
      {actions.length > 0 && (
        <div className="flex gap-2">
          {actions.map((a, i) => (
            <Button
              key={i}
              size="sm"
              variant="outline"
              className="text-meta"
              disabled={!onAction}
              aria-label={texto(a.label)}
              onClick={() => onAction?.(texto(a.action), widget.data)}
            >
              {texto(a.label)}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function ProgressWidget({ widget }: { widget: UIWidget }) {
  const steps = lista<unknown>(widget.data.steps).map(texto);
  const current = Number(widget.data.current) || 0;
  return (
    <div className="nexus-card space-y-2">
      {widget.title && <h4 className="text-body-sm font-bold text-foreground">{widget.title}</h4>}
      {steps.map((step, i) => (
        <div
          key={i}
          className={`flex items-center gap-2 text-meta ${i < current ? 'text-nexus-emerald' : i === current ? 'text-primary' : 'text-muted-foreground/50'}`}
        >
          <span>{i < current ? '✅' : i === current ? '⏳' : '○'}</span>
          <span>{step}</span>
        </div>
      ))}
    </div>
  );
}

function AlertWidget({ widget }: { widget: UIWidget }) {
  const message = texto(widget.data.message);
  const colorMap = {
    info: 'bg-primary/10 border-primary/30 text-primary',
    warning: 'bg-nexus-amber/10 border-nexus-amber/30 text-nexus-amber',
    error: 'bg-destructive/10 border-destructive/30 text-destructive',
    success: 'bg-nexus-emerald/10 border-nexus-emerald/30 text-nexus-emerald',
  };
  const severity = (
    texto(widget.data.severity) in colorMap ? widget.data.severity : 'info'
  ) as keyof typeof colorMap;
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
  const language = texto(widget.data.language);
  const code = texto(widget.data.code);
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
  const items = lista<unknown>(widget.data.items);
  if (items.length === 0) {
    return <div className="text-meta text-muted-foreground">Lista vazia</div>;
  }
  return (
    <div className="nexus-card space-y-1">
      {widget.title && <h4 className="text-body-sm font-bold text-foreground">{widget.title}</h4>}
      <ul className="list-disc pl-5 space-y-0.5 text-meta text-foreground">
        {items.map((item, i) => (
          <li key={i}>
            {typeof item === 'object'
              ? texto(
                  (item as Record<string, unknown>).label ??
                    (item as Record<string, unknown>).text ??
                    item,
                )
              : texto(item)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ChartWidget({ widget }: { widget: UIWidget }) {
  const unit = texto(widget.data.unit);
  const data = objetos<{ label?: unknown; value?: unknown }>(widget.data.series).map((s) => ({
    label: texto(s.label),
    value: Number(s.value) || 0,
  }));
  const max = data.reduce((m, s) => Math.max(m, Number(s.value) || 0), 0);
  if (data.length === 0) {
    return <div className="text-meta text-muted-foreground">Gráfico sem dados</div>;
  }
  return (
    <div className="nexus-card space-y-2">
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
  const submitLabel = texto(widget.data.submitLabel);
  const [values, setValues] = useState<Record<string, string>>({});
  const campos = objetos<Record<string, unknown>>(widget.data.fields).map((f, i) => ({
    name: texto(f.name) || `campo_${i + 1}`,
    label: texto(f.label),
    type: texto(f.type),
    placeholder: texto(f.placeholder) || undefined,
    required: f.required === true,
    options: lista<unknown>(f.options).map(texto),
  }));
  return (
    <form
      className="nexus-card space-y-2"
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
            <select
              value={values[f.name] || ''}
              onChange={(e) => setValues((prev) => ({ ...prev, [f.name]: e.target.value }))}
              required={f.required}
              aria-label={f.label || f.name}
              className="mt-1 w-full bg-muted border border-border rounded px-2 py-1 text-body-sm text-foreground"
            >
              <option value="">{f.placeholder || 'Selecione...'}</option>
              {f.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          ) : (
            <input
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
      {widgets.map((bruto, i) => {
        const w = { ...bruto, title: texto(bruto.title) || undefined };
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
                {texto(w.data.content)}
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
