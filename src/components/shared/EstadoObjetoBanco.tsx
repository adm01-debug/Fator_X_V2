/**
 * EstadoObjetoBanco — os quatro estados que toda tela ligada direto a um objeto
 * de banco precisa distinguir, em um lugar só.
 *
 * Existe porque a confusão entre eles já custou caro aqui: tela que mostra
 * "nenhum registro" quando a tabela não existe faz o drift passar por sistema
 * saudável (`ESTADO-ATUAL.md` §3 mediu migration registrada sem ter sido
 * executada). Os estados são: carregando, objeto ausente, sem permissão (RLS ou
 * grant) e vazio de verdade.
 */
import { Loader2 } from 'lucide-react';
import type { DisponibilidadeObjeto } from '@/lib/postgrestAvailability';
import { mensagemErro } from '@/lib/postgrestAvailability';

export interface EstadoObjetoBancoProps {
  /** Nome do objeto no banco, citado ao usuário quando falta. */
  objeto: string;
  carregando?: boolean;
  erro?: unknown;
  disponibilidade?: DisponibilidadeObjeto;
  /** `true` quando a leitura deu certo e não veio linha. */
  vazio?: boolean;
  /** Texto do estado vazio — específico de cada tela. */
  textoVazio: string;
  /** Verbo usado na mensagem de erro, ex.: "ler a fila". */
  acao?: string;
}

/**
 * @returns o parágrafo do estado, ou `null` quando há dado para mostrar — o
 *   chamador renderiza a lista nesse caso.
 */
export function EstadoObjetoBanco({
  objeto,
  carregando,
  erro,
  disponibilidade,
  vazio,
  textoVazio,
  acao = 'ler',
}: EstadoObjetoBancoProps) {
  if (carregando) {
    return (
      <div className="flex items-center gap-2 text-body-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando…
      </div>
    );
  }

  if (erro) {
    return (
      <p className="text-body-sm text-muted-foreground">
        Falha ao {acao}: {mensagemErro(erro)}
      </p>
    );
  }

  if (disponibilidade === 'ausente') {
    return (
      <p className="text-body-sm text-muted-foreground">
        O objeto <code className="text-meta">{objeto}</code> não existe no banco em que o app está
        apontado — a migration que o cria não foi aplicada. Nada foi lido.
      </p>
    );
  }

  if (disponibilidade === 'sem_permissao') {
    return (
      <p className="text-body-sm text-muted-foreground">
        Sem permissão para ler <code className="text-meta">{objeto}</code>: a RLS ou o grant do
        papel atual não libera. Nada foi lido.
      </p>
    );
  }

  if (vazio) {
    return <p className="text-body-sm text-muted-foreground">{textoVazio}</p>;
  }

  return null;
}
