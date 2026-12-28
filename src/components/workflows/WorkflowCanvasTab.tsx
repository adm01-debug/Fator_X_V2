import { useCallback, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { InfoHint } from '@/components/shared/InfoHint';
import { WorkflowCanvas } from '@/components/workflows/WorkflowCanvas';
import { WorkflowTemplatesGallery } from '@/components/workflows/WorkflowTemplatesGallery';
import { useWorkflowPersistence } from '@/hooks/use-workflow-persistence';
import { useWorkflowKeyboard } from '@/hooks/useWorkflowKeyboard';
import { useWorkflowAutosave } from '@/hooks/useWorkflowAutosave';
import { useWorkflowStore } from '@/stores/workflowStore';
import { Save, FolderOpen, Loader2, CheckCircle, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

export function WorkflowCanvasTab() {
  // O desenho mora no store do canvas. Esta aba guardava uma cópia própria, com um pipeline de
  // exemplo, e era ela que o "Salvar" gravava.
  const { nodes, edges, workflowId, workflowName } = useWorkflowStore();
  const persistence = useWorkflowPersistence();
  const { saveCanvas, setSelectedId } = persistence;

  const handleSave = useCallback(
    async (opcoes?: { silencioso?: boolean }) => {
      if (!workflowName.trim()) {
        toast.error('Nome é obrigatório');
        return;
      }
      const id = await saveCanvas(workflowName, nodes, edges, workflowId, opcoes);
      if (!id) return;
      setSelectedId(id);
      // Quem editou ou limpou enquanto gravava continua com alteração pendente.
      useWorkflowStore.setState((s) =>
        s.nodes === nodes && s.edges === edges && s.workflowName === workflowName
          ? { workflowId: id, isDirty: false }
          : s.nodes.length > 0
            ? { workflowId: id }
            : {},
      );
    },
    [workflowName, nodes, edges, workflowId, saveCanvas, setSelectedId],
  );

  useWorkflowKeyboard({ onSave: handleSave });

  // Etapa 242 do docs/qa/04-PLANO.md (HK-LOOP-01): `watchValue` era um literal de
  // objeto — identidade nova a cada render — e o efeito do hook tem deps nele. Como
  // `fetchWorkflows` do proprio save derruba um render novo, o timer de 3s rearmava
  // sem parar: gravacao continua em `workflows` e `workflow_steps` a cada 3s, com
  // toast a cada ciclo. `nodes`/`edges` sao recriados pelo ReactFlow a cada arraste,
  // entao `useMemo` com eles nas deps nao estabilizaria nada — a string compara por
  // valor e corta o laco na raiz.
  const watchValue = useMemo(
    () => JSON.stringify({ nodes, edges, name: workflowName }),
    [nodes, edges, workflowName],
  );

  const { lastSavedAt: autosavedAt, isSaving: autoSaving } = useWorkflowAutosave({
    watchValue,
    enabled: !!workflowId,
    delay: 3000,
    onSave: useCallback(() => handleSave({ silencioso: true }), [handleSave]),
  });

  const handleLoad = async (id: string) => {
    const data = await persistence.loadCanvas(id);
    if (!data) return;
    const nome = persistence.workflows.find((w) => w.id === id)?.name ?? workflowName;
    useWorkflowStore.getState().setWorkflow(id, nome, data.nodes, data.edges);
    setSelectedId(id);
    toast.success('Canvas carregado!');
  };

  const handleDeleteWorkflow = async () => {
    if (!workflowId) return;
    if (await persistence.deleteCanvas(workflowId)) useWorkflowStore.getState().reset();
  };

  return (
    <div className="space-y-4">
      <InfoHint title="Canvas de Orquestração">
        Para ligar dois blocos, clique no ponto de baixo do bloco de origem e depois no ponto de
        cima do bloco de destino (Esc cancela). Clique numa linha para removê-la. Salve seu pipeline
        no banco de dados para reutilizá-lo.
      </InfoHint>

      <div className="flex items-center gap-3 flex-wrap">
        <Input
          value={workflowName}
          onChange={(e) =>
            useWorkflowStore.setState({ workflowName: e.target.value, isDirty: true })
          }
          placeholder="Nome do pipeline"
          className="max-w-[220px] bg-secondary/50 text-body-sm"
        />
        <WorkflowTemplatesGallery />
        <Button
          size="sm"
          className="gap-1.5"
          onClick={() => handleSave()}
          disabled={persistence.saving}
        >
          {persistence.saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          {workflowId ? 'Atualizar' : 'Salvar'}
        </Button>
        {workflowId && (
          <span className="text-meta text-muted-foreground flex items-center gap-1">
            {autoSaving ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin" /> Salvando...
              </>
            ) : autosavedAt ? (
              <>
                <CheckCircle className="h-3 w-3 text-nexus-emerald" /> Auto-salvo{' '}
                {new Date(autosavedAt).toLocaleTimeString('pt-BR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </>
            ) : (
              <span className="opacity-50">⌘S salva · auto-save 3s</span>
            )}
          </span>
        )}

        {persistence.loadError && persistence.workflows.length === 0 && (
          <span role="alert" className="text-meta text-destructive flex items-center gap-1">
            Não foi possível carregar seus workflows.
            <Button size="sm" variant="outline" onClick={persistence.fetchWorkflows}>
              Tentar de novo
            </Button>
          </span>
        )}

        {persistence.workflows.length > 0 && (
          <Select onValueChange={handleLoad} value={workflowId ?? ''}>
            <SelectTrigger className="max-w-[220px] text-body-sm">
              <FolderOpen className="h-3.5 w-3.5 mr-1.5 shrink-0" />
              <SelectValue placeholder="Carregar workflow..." />
            </SelectTrigger>
            <SelectContent>
              {persistence.workflows.map((wf) => (
                <SelectItem key={wf.id} value={wf.id}>
                  {wf.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {workflowId && (
          <>
            <Badge variant="outline" className="text-meta border-primary/30 text-primary">
              Salvo no banco
            </Badge>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  size="sm"
                  variant="ghost"
                  className="gap-1.5 text-destructive hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Deletar
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Deletar workflow?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Esta ação é irreversível. O workflow será removido permanentemente do banco de
                    dados.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={handleDeleteWorkflow}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    Deletar
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        )}
      </div>

      <WorkflowCanvas onSave={() => void handleSave()} />
    </div>
  );
}
