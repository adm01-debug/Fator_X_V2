import { useState, useEffect } from 'react';
import { Keyboard } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface ShortcutEntry {
  keys: string[];
  description: string;
  category: string;
}

const SHORTCUTS: ShortcutEntry[] = [
  { keys: ['⌘', 'K'], description: 'Busca rápida / Command Palette', category: 'Geral' },
  { keys: ['⇧', 'G'], description: 'Ir para Dashboard', category: 'Navegação' },
  { keys: ['⇧', 'A'], description: 'Ir para Agentes', category: 'Navegação' },
  { keys: ['⇧', 'N'], description: 'Criar novo agente', category: 'Navegação' },
  { keys: ['Alt', '←'], description: 'Voltar página anterior', category: 'Navegação' },
  { keys: ['?'], description: 'Abrir/fechar atalhos de teclado', category: 'Geral' },
  { keys: ['⇧', '/'], description: 'Abrir/fechar atalhos (alternativo)', category: 'Geral' },
  { keys: ['Esc'], description: 'Fechar este popover / modal', category: 'Geral' },
];

export function KeyboardShortcutsDialog() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
        return;

      // Toggle with "?" (Shift+/ on most layouts) — works for both open and close
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const categories = [...new Set(SHORTCUTS.map((s) => s.category))];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md p-0 gap-0">
        <DialogHeader className="flex-row items-center px-5 py-4 border-b border-border/50 space-y-0">
          <DialogTitle className="flex items-center gap-2 text-body-sm font-heading font-semibold">
            <Keyboard className="h-4 w-4 text-primary" />
            Atalhos de teclado
          </DialogTitle>
        </DialogHeader>

        <div className="p-5 space-y-5 max-h-[60vh] overflow-y-auto">
          {categories.map((cat) => (
            <div key={cat}>
              <p className="text-meta uppercase tracking-wider text-muted-foreground/70 mb-2">
                {cat}
              </p>
              <div className="space-y-1.5">
                {SHORTCUTS.filter((s) => s.category === cat).map((s) => (
                  <div key={s.description} className="flex items-center justify-between py-1.5">
                    <span className="text-meta text-foreground">{s.description}</span>
                    <div className="flex items-center gap-1">
                      {s.keys.map((k) => (
                        <kbd
                          key={k}
                          className="inline-flex h-6 min-w-[24px] items-center justify-center rounded border border-border bg-secondary/50 px-1.5 text-meta font-mono text-muted-foreground"
                        >
                          {k}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 border-t border-border/50">
          <p className="text-meta text-muted-foreground text-center">
            Pressione{' '}
            <kbd className="inline-flex h-5 items-center rounded border border-border bg-secondary/50 px-1 text-meta font-mono">
              ?
            </kbd>{' '}
            para abrir/fechar
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
