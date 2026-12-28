/**
 * CanvasesPanel — coluna esquerda com lista de canvases do notebook +
 * ações de criar/renomear/deletar. Seleção controlada por prop.
 */
import { Loader2, Plus, Trash2, LayoutDashboard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCanvases, useCreateCanvas, useDeleteCanvas } from '@/services/canvasesService';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { toastError } from '@/lib/feedback';

interface Props {
  notebookId: string;
  workspaceId: string;
  activeCanvasId: string | null;
  onSelect: (id: string) => void;
}

export function CanvasesPanel({ notebookId, workspaceId, activeCanvasId, onSelect }: Props) {
  const { data: canvases = [], isLoading } = useCanvases(notebookId);
  const createCanvas = useCreateCanvas();
  const deleteCanvas = useDeleteCanvas();

  const handleCreate = async () => {
    try {
      const c = await createCanvas.mutateAsync({ notebookId, workspaceId });
      onSelect(c.id);
    } catch (e) {
      toastError('criar canvas', e);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteCanvas.mutateAsync({ id, notebookId });
      if (activeCanvasId === id) onSelect('');
      toast.success('Canvas excluído');
    } catch (e) {
      toastError('excluir', e);
    }
  };

  return (
    <div className="border-r border-border/50 h-full flex flex-col bg-secondary/10">
      <div className="p-2 border-b border-border/50 flex items-center gap-2">
        <LayoutDashboard className="h-3.5 w-3.5 text-primary" />
        <span className="text-meta font-semibold">Canvases</span>
        <Button
          size="icon"
          variant="ghost"
          className="h-8 w-6 ml-auto"
          onClick={handleCreate}
          disabled={createCanvas.isPending}
          aria-label="Novo canvas"
        >
          {createCanvas.isPending ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : (
            <Plus className="h-3 w-3" />
          )}
        </Button>
      </div>
      <div className="flex-1 overflow-auto p-1">
        {isLoading ? (
          <div className="flex items-center gap-2 p-3 text-meta text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Carregando…
          </div>
        ) : canvases.length === 0 ? (
          <p className="p-3 text-meta text-muted-foreground">
            Nenhum canvas ainda. Crie o primeiro com o botão <Plus className="inline h-3 w-3" />.
          </p>
        ) : (
          <ul className="space-y-0.5">
            {canvases.map((c) => (
              <li key={c.id}>
                <div
                  role="button"
                  tabIndex={0}
                  className={`group flex items-center gap-2 rounded px-2 py-1.5 text-meta cursor-pointer ${
                    activeCanvasId === c.id ? 'bg-secondary' : 'hover:bg-secondary/60'
                  }`}
                  onClick={() => onSelect(c.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelect(c.id);
                    }
                  }}
                >
                  <LayoutDashboard className="h-3 w-3 text-muted-foreground" />
                  <span className="truncate flex-1">{c.name}</span>
                  <ConfirmDialog
                    trigger={
                      <button
                        type="button"
                        onClick={(e) => e.stopPropagation()}
                        className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition text-muted-foreground hover:text-destructive"
                        aria-label={`Excluir o canvas ${c.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    }
                    title={`Excluir o canvas “${c.name}”?`}
                    description="O quadro e o que estiver nele saem do caderno. Não dá para desfazer."
                    confirmLabel="Excluir"
                    variant="destructive"
                    onConfirm={() => void handleDelete(c.id)}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
