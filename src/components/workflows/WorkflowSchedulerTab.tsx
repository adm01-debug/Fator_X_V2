import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { InfoHint } from '@/components/shared/InfoHint';
import { Plus, Clock, Calendar, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { QueryErrorState } from '@/components/shared/QueryErrorState';
import {
  createSchedule,
  listSchedules,
  deleteSchedule,
  updateSchedule,
  type ScheduleFrequency,
  type CronSchedule,
} from '@/services/cronSchedulerService';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { toastError } from '@/lib/feedback';
import { formatDateTimeCompact } from '@/lib/format';

interface WorkflowSchedulerTabProps {
  workflows: Array<{ id: string; name: string }>;
}

const cronLabels: Record<string, { label: string; cron: string; next: () => string }> = {
  'every-5m': {
    label: 'A cada 5 min',
    cron: '*/5 * * * *',
    next: () => {
      const d = new Date();
      d.setMinutes(d.getMinutes() + 5);
      return d.toLocaleString('pt-BR');
    },
  },
  hourly: {
    label: 'A cada hora',
    cron: '0 * * * *',
    next: () => {
      const d = new Date();
      d.setHours(d.getHours() + 1, 0);
      return d.toLocaleString('pt-BR');
    },
  },
  daily: {
    label: 'Diariamente (9h)',
    cron: '0 9 * * *',
    next: () => {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0);
      return d.toLocaleString('pt-BR');
    },
  },
  weekly: {
    label: 'Semanal (seg 9h)',
    cron: '0 9 * * 1',
    next: () => {
      const d = new Date();
      d.setDate(d.getDate() + ((8 - d.getDay()) % 7));
      d.setHours(9, 0);
      return d.toLocaleString('pt-BR');
    },
  },
};

export function WorkflowSchedulerTab({ workflows }: WorkflowSchedulerTabProps) {
  const queryClient = useQueryClient();
  const {
    data: schedules = [],
    error,
    refetch,
  } = useQuery({
    queryKey: ['workflow-schedules'],
    queryFn: () => listSchedules(),
  });
  const erroConsulta = error;
  const recarregar = refetch;
  const [selWf, setSelWf] = useState('');
  const [selCron, setSelCron] = useState('daily');

  const handleAdd = async () => {
    if (!selWf) {
      toast.error('Selecione um workflow');
      return;
    }
    const cronInfo = cronLabels[selCron];
    const wf = workflows.find((w) => w.id === selWf);
    try {
      await createSchedule({
        name: `Agendamento: ${wf?.name || 'Workflow'}`,
        frequency: selCron as ScheduleFrequency,
        cron_expression: cronInfo.cron,
        timezone: 'America/Sao_Paulo',
        target_type: 'workflow',
        target_id: selWf,
        target_config: {},
      });
      queryClient.invalidateQueries({ queryKey: ['workflow-schedules'] });
      toast.success('Agendamento criado!');
      setSelWf('');
    } catch (e) {
      toastError('criar agendamento', e);
    }
  };

  const handleToggle = async (id: string, currentlyEnabled: boolean) => {
    try {
      await updateSchedule(id, { status: currentlyEnabled ? 'paused' : 'active' });
      queryClient.invalidateQueries({ queryKey: ['workflow-schedules'] });
    } catch (e) {
      toastError('atualizar agendamento', e);
    }
  };

  const handleRemove = async (id: string) => {
    try {
      await deleteSchedule(id);
      queryClient.invalidateQueries({ queryKey: ['workflow-schedules'] });
      toast.success('Agendamento removido');
    } catch (e) {
      toastError('remover agendamento', e);
    }
  };

  return (
    <div className="space-y-4">
      <InfoHint title="Agendamento de Workflows">
        Configure execuções automáticas de workflows em intervalos regulares. Os agendamentos são
        persistidos no banco de dados e executados pelo serviço de cron.
      </InfoHint>

      <div className="p-5">
        <h3 className="text-body-sm font-heading font-semibold text-foreground mb-3 flex items-center gap-2">
          <Clock className="h-4 w-4 text-primary" /> Novo Agendamento
        </h3>
        <div className="flex items-end gap-3 flex-wrap">
          <div className="space-y-1 flex-1 min-w-[180px]">
            <Label className="text-meta">Workflow</Label>
            <Select value={selWf} onValueChange={setSelWf}>
              <SelectTrigger className="bg-secondary/50" aria-label="SelWf">
                <SelectValue placeholder="Selecione..." />
              </SelectTrigger>
              <SelectContent>
                {workflows.map((wf) => (
                  <SelectItem key={wf.id} value={wf.id}>
                    {wf.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1 min-w-[160px]">
            <Label className="text-meta">Frequência</Label>
            <Select value={selCron} onValueChange={setSelCron}>
              <SelectTrigger className="bg-secondary/50" aria-label="SelCron">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(cronLabels).map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={handleAdd} className="gap-1.5 text-primary-foreground">
            <Plus className="h-3.5 w-3.5" /> Agendar
          </Button>
        </div>
      </div>

      {erroConsulta && <QueryErrorState error={erroConsulta} onRetry={recarregar} />}

      {schedules.length > 0 && (
        <div className="space-y-2">
          {schedules.map((s: CronSchedule) => {
            const isActive = s.status === 'active';
            const wf = workflows.find((w) => w.id === String(s.target_id));
            const nextRun = s.next_run_at
              ? formatDateTimeCompact(new Date(String(s.next_run_at)))
              : '—';
            return (
              <div key={String(s.id)} className="flex items-center gap-3 p-5">
                <Calendar
                  className={`h-4 w-4 shrink-0 ${isActive ? 'text-primary' : 'text-muted-foreground'}`}
                />
                <div className="flex-1 min-w-0">
                  <p className="text-body-sm font-medium text-foreground">
                    {String(s.name || wf?.name || 'Workflow')}
                  </p>
                  <p className="text-meta text-muted-foreground font-mono">
                    {String(s.cron_expression)} • Próxima: {nextRun}
                  </p>
                </div>
                <Switch
                  checked={isActive}
                  onCheckedChange={() => handleToggle(String(s.id), isActive)}
                />
                <ConfirmDialog
                  trigger={
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-7 text-destructive"
                      aria-label="Excluir"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  }
                  title={`Excluir o agendamento “${String(s.cron_expression)}”?`}
                  description={`O fluxo deixará de rodar nesse horário.`}
                  confirmLabel="Excluir"
                  onConfirm={() => handleRemove(String(s.id))}
                />
              </div>
            );
          })}
        </div>
      )}

      {schedules.length === 0 && !erroConsulta && (
        <div className="text-center py-8 text-body-sm text-muted-foreground">
          Nenhum agendamento configurado.
        </div>
      )}
    </div>
  );
}
