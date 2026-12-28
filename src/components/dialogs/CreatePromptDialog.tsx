import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Plus } from 'lucide-react';
import { createPromptVersion, listPromptVersions } from '@/services/knowledgeService';
import { getAuthUser } from '@/services/securityService';
import { createPromptSchema } from '@/lib/validations/dialogSchemas';
import { toast } from 'sonner';
import { toastError } from '@/lib/feedback';

interface CreatePromptDialogProps {
  agents: Array<{ id: string; name: string }>;
  onCreated?: () => void;
  /** Quando informado, o dialogo nao renderiza o gatilho e passa a ser controlado de fora. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function CreatePromptDialog({
  agents,
  onCreated,
  open: controlledOpen,
  onOpenChange: onControlledOpenChange,
}: CreatePromptDialogProps) {
  const controlled = controlledOpen !== undefined;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlled ? controlledOpen : internalOpen;
  const setOpen = (next: boolean) => {
    if (!controlled) setInternalOpen(next);
    onControlledOpenChange?.(next);
  };
  const [loading, setLoading] = useState(false);
  const [agentId, setAgentId] = useState('');
  const [content, setContent] = useState('');
  const [summary, setSummary] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleCreate = async () => {
    const result = createPromptSchema.safeParse({
      agentId,
      content,
      summary: summary || undefined,
    });
    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      result.error.issues.forEach((i) => {
        fieldErrors[String(i.path[0])] = i.message;
      });
      setErrors(fieldErrors);
      toast.error(Object.values(fieldErrors)[0]);
      return;
    }
    setErrors({});
    setLoading(true);
    try {
      const user = await getAuthUser();
      if (!user) throw new Error('Não autenticado');

      const { data: versions } = await listPromptVersions(result.data.agentId);
      const nextVersion = (versions[0]?.version || 0) + 1;

      await createPromptVersion({
        agent_id: result.data.agentId,
        user_id: user.id,
        content: result.data.content,
        change_summary: result.data.summary ?? `Versão ${nextVersion}`,
      });

      toast.success('Prompt criado!');
      setOpen(false);
      setContent('');
      setSummary('');
      setAgentId('');
      onCreated?.();
    } catch (e) {
      toastError('criar prompt', e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!controlled && (
        <DialogTrigger asChild>
          <Button className="text-primary-foreground gap-2 hover:opacity-90">
            <Plus className="h-4 w-4" /> Novo prompt
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Novo Prompt</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 mt-2">
          <div className="space-y-1.5">
            <Label className="text-meta">Agente *</Label>
            <Select value={agentId} onValueChange={setAgentId}>
              <SelectTrigger
                className={`bg-secondary/50 ${errors.agentId ? 'border-destructive' : ''}`}
                aria-label="Selecione um agente"
              >
                <SelectValue placeholder="Selecione um agente" />
              </SelectTrigger>
              <SelectContent>
                {agents.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.agentId && <p className="text-meta text-destructive">{errors.agentId}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="createpromptdialog-descricao-da-versao">Descrição da versão</Label>
            <Input
              id="createpromptdialog-descricao-da-versao"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Ex: Ajuste de tom e persona"
              className="bg-secondary/50"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="createpromptdialog-conteudo-do-prompt">Conteúdo do prompt *</Label>
            <Textarea
              id="createpromptdialog-conteudo-do-prompt"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Você é um assistente..."
              className={`bg-secondary/50 font-mono text-meta ${errors.content ? 'border-destructive' : ''}`}
              rows={8}
            />
            {errors.content && <p className="text-meta text-destructive">{errors.content}</p>}
          </div>
          <Button
            onClick={handleCreate}
            disabled={loading}
            className="w-full text-primary-foreground"
            loading={loading}
          >
            Criar Prompt
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
