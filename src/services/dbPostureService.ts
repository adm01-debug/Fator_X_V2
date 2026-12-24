/**
 * Postura do banco — leitura das duas views de auditoria que o schema já
 * versiona e que nenhuma tela lia.
 *
 * - `_audit_security_definer` (`supabase/migrations/20260724000001_search_path_security_definer.sql:79`)
 *   lista as funções de `public` com EXECUTE para `anon`/`authenticated` e marca
 *   `needs_review = true` naquelas sem `SET search_path` — o vetor de search_path
 *   hijacking que a própria migration abriu para auditar.
 * - `_audit_rls_automation` (`supabase/migrations/20260724000003_rls_automation_workspace_scoped.sql:391`)
 *   lista as políticas RLS das 15 tabelas de automação. Tabela da lista que não
 *   aparece no retorno está **sem política** — com RLS ligado isso nega tudo, com
 *   RLS desligado libera tudo; nos dois casos é achado.
 *
 * A leitura **não** toca as views direto: elas nascem legíveis por `anon` pelo
 * default privilege de `public` da plataforma Supabase (medido em Postgres 16.15
 * descartável em 17/12/2026 — ver o cabeçalho de
 * `supabase/migrations/20261217020000_auditoria_banco_por_rpc_admin.sql`), o que
 * entrega a quem tem a anon key o inventário de funções e de políticas. Aquela
 * migration revoga o acesso direto e expõe o mesmo conteúdo por RPC
 * SECURITY DEFINER com guard `is_workspace_admin`.
 *
 * Os objetos podem não existir no banco em que o app está apontado: este repo tem
 * histórico de migration registrada sem ter sido executada (`ESTADO-ATUAL.md` §3).
 * Por isso a leitura devolve `disponibilidade` em vez de estourar — a tela precisa
 * saber a diferença entre "auditoria limpa" e "a auditoria não rodou".
 */
import { supabaseExternal } from '@/integrations/supabase/externalClient';
import {
  classificarErro,
  type DisponibilidadeObjeto,
  type ErroPostgrest,
} from '@/lib/postgrestAvailability';

export { classificarErro };
export type { DisponibilidadeObjeto };

export interface LeituraAuditoria<T> {
  /** Nome do objeto lido, para a tela citar o que falta. */
  objeto: string;
  disponibilidade: DisponibilidadeObjeto;
  linhas: T[];
}

export interface FuncaoExposta {
  /** `pg_proc.proname`. */
  function_name: string;
  schema: string;
  /** `true` quando a definição tem `SET search_path`. */
  has_search_path: boolean;
  /** `true` = função executável por anon/authenticated **sem** search_path fixo. */
  needs_review: boolean;
  comment: string | null;
}

export interface PoliticaRlsAutomacao {
  schemaname: string;
  tablename: string;
  policyname: string;
  /** `SELECT`, `INSERT`, `UPDATE`, `DELETE` ou `ALL`. */
  cmd: string;
}

/**
 * As 15 tabelas cobertas pela view, na ordem do `WHERE ... IN` da migration
 * `20260724000003_rls_automation_workspace_scoped.sql:399-404`. A tela compara
 * esta lista com o retorno para apontar tabela sem nenhuma política.
 */
export const TABELAS_AUTOMACAO_COM_RLS = [
  'cron_schedules',
  'cron_schedule_executions',
  'webhook_endpoints',
  'webhook_events',
  'dead_letter_queue',
  'notifications',
  'notification_templates',
  'automation_templates',
  'installed_templates',
  'execution_history',
  'connector_registry',
  'connector_instances',
  'task_queues',
  'queue_items',
  'batch_jobs',
] as const;

/** `name`/`regclass` chegam como `unknown` no types.ts gerado. */
function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor : String(valor ?? '');
}

/** `comment` do catálogo: texto, ou `null` quando a função não tem comentário. */
function textoOuNulo(valor: unknown): string | null {
  return typeof valor === 'string' && valor.length > 0 ? valor : null;
}

function booleano(valor: unknown): boolean {
  return valor === true;
}

/**
 * As RPC vêm da migration `20261217020000_auditoria_banco_por_rpc_admin.sql`,
 * que ainda não está aplicada no projeto oficial — por isso não aparecem no
 * `types.ts` gerado e o nome entra como `as never`, o mesmo recurso já usado em
 * `src/pages/SystemJobsPage.tsx:107`. Enquanto a migration não for aplicada, a
 * chamada volta com `PGRST202` e a tela diz exatamente isso.
 */
type LinhaDesconhecida = Record<string, unknown>;

async function chamarRpcAuditoria(
  nome: string,
  workspaceId: string,
): Promise<{ data: LinhaDesconhecida[] | null; error: ErroPostgrest | null }> {
  const { data, error } = await supabaseExternal.rpc(
    nome as never,
    {
      p_workspace: workspaceId,
    } as never,
  );
  return { data: (data ?? null) as LinhaDesconhecida[] | null, error };
}

export async function lerFuncoesExpostas(
  workspaceId: string,
): Promise<LeituraAuditoria<FuncaoExposta>> {
  const objeto = 'admin_audit_security_definer';
  const { data, error } = await chamarRpcAuditoria(objeto, workspaceId);

  const disponibilidade = classificarErro(error);
  if (disponibilidade === null) throw error;
  if (disponibilidade !== 'ok') return { objeto, disponibilidade, linhas: [] };

  const linhas = (data ?? []).map((row): FuncaoExposta => ({
    function_name: texto(row.function_name),
    schema: texto(row.schema),
    has_search_path: booleano(row.has_search_path),
    needs_review: booleano(row.needs_review),
    comment: textoOuNulo(row.comment),
  }));
  return { objeto, disponibilidade: 'ok', linhas };
}

export async function lerPoliticasAutomacao(
  workspaceId: string,
): Promise<LeituraAuditoria<PoliticaRlsAutomacao>> {
  const objeto = 'admin_audit_rls_automation';
  const { data, error } = await chamarRpcAuditoria(objeto, workspaceId);

  const disponibilidade = classificarErro(error);
  if (disponibilidade === null) throw error;
  if (disponibilidade !== 'ok') return { objeto, disponibilidade, linhas: [] };

  const linhas = (data ?? []).map((row): PoliticaRlsAutomacao => ({
    schemaname: texto(row.schemaname),
    tablename: texto(row.tablename),
    policyname: texto(row.policyname),
    cmd: texto(row.cmd),
  }));
  return { objeto, disponibilidade: 'ok', linhas };
}

export interface CoberturaTabela {
  tabela: string;
  politicas: PoliticaRlsAutomacao[];
  /** Comandos cobertos (`SELECT`/`INSERT`/... ou `ALL`). */
  comandos: string[];
  /** `true` quando a tabela da lista não tem nenhuma política. */
  semPolitica: boolean;
}

/** Cruza a lista fixa de tabelas com as políticas lidas. */
export function cobrirTabelasAutomacao(politicas: PoliticaRlsAutomacao[]): CoberturaTabela[] {
  return TABELAS_AUTOMACAO_COM_RLS.map((tabela) => {
    const daTabela = politicas.filter((p) => p.tablename === tabela);
    const comandos = [...new Set(daTabela.map((p) => p.cmd.toUpperCase()))].sort();
    return { tabela, politicas: daTabela, comandos, semPolitica: daTabela.length === 0 };
  });
}
