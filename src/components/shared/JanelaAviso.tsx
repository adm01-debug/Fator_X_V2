import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
interface JanelaAvisoProps {
  carregados: number;
  total: number;
  passo: number;
  onMais: () => void;
  loading?: boolean;
  children: ReactNode;
}
/**
 * Deixa explícito quando a lista visível é uma janela do total e permite ampliá-la.
 * Obrigatório quando a tela mostra insumo de cálculo (totais, ranking) ou uma
 * janela fixa de histórico: sem isso os números parecem completos.
 */
export function JanelaAviso({
  carregados,
  total,
  passo,
  onMais,
  loading = false,
  children,
}: JanelaAvisoProps) {
  if (total <= carregados) return null;
  return (
    <div className="mb-3 flex items-center justify-between gap-3 flex-wrap rounded border border-nexus-amber/40 bg-nexus-amber/10 px-3 py-2">
      <span className="text-meta text-muted-foreground">{children}</span>
      <Button variant="outline" size="sm" onClick={onMais} disabled={loading}>
        Carregar mais {passo}
      </Button>
    </div>
  );
}
