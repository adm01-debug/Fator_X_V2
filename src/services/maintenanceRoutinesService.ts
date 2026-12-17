/**
 * Rotinas de manutenção do banco — as funções que o schema declara, que o cron
 * deveria chamar e que nenhuma tela chamava (medido em 17/12/2026).
 *
 * Contexto que justifica a tela: a auditoria de estado mediu **0 jobs agendados
 * ativos** com 11 declarados em migrations (`ESTADO-ATUAL.md` §2.2). Enquanto o
 * agendamento não existe, a única forma de rodar retenção, limpeza e refresh de
 * métrica era SQL no painel — passo manual, que este projeto não aceita. Aqui
 * cada rotina vira um botão com confirmação e resultado visível.
 *
 * As assinaturas vêm de `src/integrations/supabase/types.ts` (bloco `Functions`);
 * todas são sem argumento ou com `_days` opcional.
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import {
  classificarErro,
  type DisponibilidadeObjeto,
} from '@/lib/postgrestAvailability';

/** Em que parte do sistema a rotina mexe — agrupa a listagem na tela. */
export type GrupoRotina = 'retencao' | 'seguranca' | 'metricas' | 'diagnostico';

export interface RotinaManutencao {
  /** Nome exato da função no banco. */
  rpc: string;
  titulo: string;
  /** O que acontece ao rodar, em uma linha, para não-dev. */
  efeito: string;
  grupo: GrupoRotina;
  /** `true` quando a rotina apaga linha — exige confirmação explícita. */
  apagaDado: boolean;
  /** Janela em dias, quando a função aceita `_days`. */
  diasPadrao?: number;
}

/**
 * Registro das rotinas expostas. Só entram funções já declaradas no `types.ts`
 * e cujo efeito é idempotente: nada de DDL, nada de rotação de segredo.
 *
 * Ficam **de fora** de propósito: `create_partition_if_not_exists` (DDL),
 * `prune_traces_retention` e `purge_removed_template_skill_links` (as variantes
 * `run_*_monitored` fazem o mesmo e registram a execução).
 */
export const ROTINAS_MANUTENCAO: readonly RotinaManutencao[] = [
  {
    rpc: 'run_prune_traces_retention_monitored',
    titulo: 'Expurgar traces fora da retenção',
    efeito: 'Apaga traces mais antigos que a janela e registra a execução.',
    grupo: 'retencao',
    apagaDado: true,
    diasPadrao: 90,
  },
  {
    rpc: 'run_purge_template_skill_links_monitored',
    titulo: 'Limpar vínculos de skill removidos',
    efeito: 'Apaga vínculos template→skill órfãos e registra a execução.',
    grupo: 'retencao',
    apagaDado: true,
    diasPadrao: 30,
  },
  {
    rpc: 'lgpd_apply_retention_policies',
    titulo: 'Aplicar políticas de retenção LGPD',
    efeito: 'Apaga ou anonimiza o que passou do prazo definido na política.',
    grupo: 'retencao',
    apagaDado: true,
  },
  {
    rpc: 'lgpd_check_sar_deadlines',
    titulo: 'Checar prazos das solicitações do titular',
    efeito:
      'Verifica solicitações em andamento a 2 dias ou menos do prazo legal e dispara o alerta de cada uma.',
    grupo: 'retencao',
    apagaDado: false,
  },
  {
    rpc: 'lgpd_send_review_reminders',
    titulo: 'Enviar lembretes de revisão LGPD',
    efeito: 'Notifica os responsáveis por revisões de dado pessoal vencidas.',
    grupo: 'retencao',
    apagaDado: false,
  },
  {
    rpc: 'cleanup_auth_attempts',
    titulo: 'Limpar tentativas de login antigas',
    efeito: 'Apaga o histórico de tentativas fora da janela de rate limit.',
    grupo: 'seguranca',
    apagaDado: true,
  },
  {
    rpc: 'cleanup_rate_limit_entries',
    titulo: 'Limpar contadores de rate limit expirados',
    efeito: 'Apaga contadores vencidos e devolve quantos saíram.',
    grupo: 'seguranca',
    apagaDado: true,
  },
  {
    rpc: 'refresh_agent_daily_metrics',
    titulo: 'Recalcular métricas diárias de agente',
    efeito: 'Atualiza a materialização que alimenta os painéis de agente.',
    grupo: 'metricas',
    apagaDado: false,
  },
  {
    rpc: 'refresh_knowledge_graph_health',
    titulo: 'Recalcular saúde do grafo de conhecimento',
    efeito: 'Recalcula cobertura, frescor, órfãos e links quebrados.',
    grupo: 'metricas',
    apagaDado: false,
  },
  {
    rpc: 'check_retention_job_health',
    titulo: 'Conferir saúde dos jobs de retenção',
    efeito: 'Verifica se as rotinas de retenção rodaram dentro do prazo.',
    grupo: 'diagnostico',
    apagaDado: false,
  },
  {
    rpc: 'detect_slow_queries_and_alert',
    titulo: 'Detectar consultas lentas e alertar',
    efeito: 'Varre as consultas acima do limite e abre alerta; devolve quantas.',
    grupo: 'diagnostico',
    apagaDado: false,
  },
  {
    rpc: 'run_pg_net_smoke_test',
    titulo: 'Testar saída HTTP do banco (pg_net)',
    efeito: 'Dispara uma requisição de teste e grava o resultado.',
    grupo: 'diagnostico',
    apagaDado: false,
  },
] as const;

export interface ResultadoRotina {
  rpc: string;
  disponibilidade: DisponibilidadeObjeto;
  /** Resumo legível do retorno da função, quando houve retorno. */
  retorno: string | null;
}

/** Mensagem do resultado, incluindo o caso "a função não está no banco". */
export function descreverResultado(r: ResultadoRotina): string {
  if (r.disponibilidade === 'ausente') {
    return `${r.rpc} não existe no banco — a migration que a cria não foi aplicada.`;
  }
  if (r.disponibilidade === 'sem_permissao') {
    return `${r.rpc}: acesso negado — a execução exige papel com permissão.`;
  }
  return r.retorno ? `${r.rpc}: ${r.retorno}` : `${r.rpc} executou.`;
}

/** Transforma o retorno da RPC (escalar, texto ou jsonb) em uma linha legível. */
export function resumirRetorno(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'number') return String(valor);
  if (typeof valor === 'string') return valor.length > 0 ? valor : null;
  if (typeof valor === 'boolean') return valor ? 'ok' : 'falhou';
  if (Array.isArray(valor)) return valor.length === 0 ? null : `${valor.length} registro(s)`;
  if (typeof valor === 'object') {
    const pares = Object.entries(valor as Record<string, unknown>)
      .filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object')
      .map(([k, v]) => `${k}: ${String(v)}`);
    return pares.length > 0 ? pares.join(' · ') : null;
  }
  return null;
}

/**
 * Executa uma rotina. Erro de objeto ausente ou de permissão volta em
 * `disponibilidade`; qualquer outro erro sobe para a tela mostrar a mensagem.
 */
export async function executarRotina(
  rotina: RotinaManutencao,
  dias?: number,
): Promise<ResultadoRotina> {
  const args =
    rotina.diasPadrao !== undefined ? { _days: dias ?? rotina.diasPadrao } : undefined;

  const { data, error } = await supabaseExternal.rpc(
    rotina.rpc as never,
    (args ?? {}) as never,
  );

  const disponibilidade = classificarErro(error);
  if (disponibilidade === null) throw error;

  return { rpc: rotina.rpc, disponibilidade, retorno: resumirRetorno(data) };
}
