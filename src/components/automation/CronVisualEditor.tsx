import { useState, useEffect } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { describeCronExpression } from '@/services/cronSchedulerService';

interface CronVisualEditorProps {
  value: string;
  onChange: (expression: string) => void;
}

export function CronVisualEditor({ value, onChange }: CronVisualEditorProps) {
  const [parts, setParts] = useState(value.split(/\s+/));

  useEffect(() => {
    setParts(value.split(/\s+/));
  }, [value]);

  const updatePart = (index: number, newVal: string) => {
    const newParts = [...parts];
    newParts[index] = newVal || '*';
    const newExpr = newParts.join(' ');
    onChange(newExpr);
  };

  return (
    <div className="space-y-4 p-4 bg-muted/20 rounded-xl border border-border/40">
      <div className="grid grid-cols-5 gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="cronvisualeditor-minuto">Minuto</Label>
          <Input
            id="cronvisualeditor-minuto"
            value={parts[0] || '*'}
            onChange={(e) => updatePart(0, e.target.value)}
            className="h-8 text-meta font-mono"
            placeholder="0-59"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cronvisualeditor-hora">Hora</Label>
          <Input
            id="cronvisualeditor-hora"
            value={parts[1] || '*'}
            onChange={(e) => updatePart(1, e.target.value)}
            className="h-8 text-meta font-mono"
            placeholder="0-23"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cronvisualeditor-dia">Dia</Label>
          <Input
            id="cronvisualeditor-dia"
            value={parts[2] || '*'}
            onChange={(e) => updatePart(2, e.target.value)}
            className="h-8 text-meta font-mono"
            placeholder="1-31"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cronvisualeditor-mes">Mês</Label>
          <Input
            id="cronvisualeditor-mes"
            value={parts[3] || '*'}
            onChange={(e) => updatePart(3, e.target.value)}
            className="h-8 text-meta font-mono"
            placeholder="1-12"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cronvisualeditor-semana">Semana</Label>
          <Input
            id="cronvisualeditor-semana"
            value={parts[4] || '*'}
            onChange={(e) => updatePart(4, e.target.value)}
            className="h-8 text-meta font-mono"
            placeholder="0-6"
          />
        </div>
      </div>

      <div className="flex items-center justify-between pt-2 border-t border-border/20">
        <div className="space-y-0.5">
          <p className="text-meta font-bold uppercase text-primary tracking-widest">
            Expressão Cron
          </p>
          <code className="text-meta font-mono text-foreground">{value}</code>
        </div>
        <div className="text-right">
          <p className="text-meta font-bold uppercase text-muted-foreground tracking-widest">
            Descrição
          </p>
          <p className="text-meta font-medium text-foreground">{describeCronExpression(value)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Button
          variant="ghost"
          size="sm"
          className="h-8 text-meta font-bold uppercase border border-border/20"
          onClick={() => onChange('* * * * *')}
        >
          Reset para *
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 text-meta font-bold uppercase border border-border/20"
          onClick={() => onChange('0 0 * * *')}
        >
          Meia-noite
        </Button>
      </div>
    </div>
  );
}
