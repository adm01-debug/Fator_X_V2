import { useMutation } from '@tanstack/react-query';
import { Loader2, ShieldAlert, ShieldCheck } from 'lucide-react';

import { supabaseExternal } from '@/integrations/supabase/externalClient';
import { Button } from '@/components/ui/button';
import {
  verificarCadeia,
  type RetratoGravado,
} from '../../../supabase/functions/_shared/forensicSnapshot';

/** Uma execução grava no máximo 500 passos por rodada; a página é o teto de linhas da API. */
const PAGINA = 1000;

async function lerExecucao(executionId: string): Promise<RetratoGravado[]> {
  const linhas: RetratoGravado[] = [];
  for (;;) {
    const { data, error } = await supabaseExternal
      .from('forensic_snapshots')
      .select(
        'step_index, state_before, state_after, decision_rationale, input_hash, output_hash, chain_hash, previous_hash',
      )
      .eq('execution_id', executionId)
      .order('step_index', { ascending: true })
      .range(linhas.length, linhas.length + PAGINA - 1);
    if (error) throw error;
    linhas.push(...data);
    if (data.length < PAGINA) return linhas;
  }
}

/** Refaz os hashes da execução inteira pelo conteúdo; os cartões da tela só comparam os elos. */
export function ConferirCadeiaForense({ executionId }: { executionId: string }) {
  const conferir = useMutation({
    mutationFn: async () => {
      const linhas = await lerExecucao(executionId);
      return { total: linhas.length, ...(await verificarCadeia(linhas)) };
    },
  });
  const r = conferir.data;

  return (
    <div className="flex flex-wrap items-center gap-3" aria-live="polite">
      <Button
        variant="outline"
        size="sm"
        onClick={() => conferir.mutate()}
        disabled={conferir.isPending}
      >
        {conferir.isPending ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <ShieldCheck className="mr-2 h-4 w-4" />
        )}
        Conferir conteúdo da execução
      </Button>
      {conferir.isError && (
        <p className="text-body-sm text-destructive">
          Não foi possível ler a execução. Tente de novo.
        </p>
      )}
      {r?.integra && r.total > 0 && (
        <p className="text-body-sm text-nexus-green">
          {`Íntegra: ${r.total} decisão(ões) conferida(s), nada foi alterado.`}
        </p>
      )}
      {r && r.total === 0 && (
        <p className="text-body-sm text-muted-foreground">
          Nenhuma decisão visível nesta execução.
        </p>
      )}
      {r && !r.integra && (
        <p className="flex items-center gap-1 text-body-sm text-destructive">
          <ShieldAlert className="h-4 w-4" />
          Conteúdo não confere a partir do passo {r.quebradaEm}: linha alterada, removida ou fora de
          ordem.
        </p>
      )}
    </div>
  );
}
