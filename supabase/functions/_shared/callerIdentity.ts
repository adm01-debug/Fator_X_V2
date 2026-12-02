/**
 * Portao de identidade das edge functions com DOIS chamadores legitimos:
 * um job agendado (pg_cron) e um usuario na tela.
 *
 * Por que existe: as etapas 008, 009, 015 e 019 do `docs/qa/04-PLANO.md` sao o
 * mesmo defeito na mesma forma -- handler que le `SUPABASE_SERVICE_ROLE_KEY` e
 * executa trabalho sem estabelecer quem chamou. O proprio plano manda implementar
 * o gate UMA vez e reusar ("se voce implementar o gate de tres maneiras
 * diferentes, a proxima pessoa nao vai saber qual e o padrao do repositorio").
 * Este arquivo e esse gate.
 *
 * `verify_jwt` do gateway NAO e tratado como defesa: medido por request real em
 * 01/12/2026 que ele nao barra requisicao sem cabecalho de autorizacao
 * (`docs/qa/06-REVALIDACAO.md` §1.2). Quem autentica e o codigo da function.
 *
 * Caminho do job: cabecalho `x-cron-secret`. A edge NUNCA recebe o valor do token
 * -- ela pergunta ao banco se o que chegou confere, via `public.verify_cron_token`
 * (`internal.cron_tokens`, token >= 32 chars). Nao e mecanismo novo: e o mesmo que
 * `crm-cadence-runner/index.ts:118-129` ja usa, com o mesmo cabecalho. O token e
 * gerado pelo banco e nao passa por variavel de ambiente, log, codigo ou pessoa.
 *
 * Caminho do usuario: `authenticateRequest` de `./auth.ts`, o mesmo de todas as
 * outras functions.
 */

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { authenticateRequest } from './auth.ts';
import { errorResponse } from './cors.ts';

export const CRON_SECRET_HEADER = 'x-cron-secret';

export type CallerIdentity =
  | { kind: 'cron'; userId: null; workspaceId: null; error: null }
  | { kind: 'user'; userId: string; workspaceId: string | null; error: null }
  | { kind: 'denied'; userId: null; workspaceId: null; error: Response };

/**
 * Confere o token do job agendado contra `internal.cron_tokens`, pelo nome do job.
 * O nome importa: um token vazado de um job nao serve para disparar outro.
 * Falso para header ausente, vazio ou que nao confere, e tambem quando a RPC
 * falha -- negar por padrao.
 */
export async function isCronCall(
  req: Request,
  admin: SupabaseClient,
  jobName: string,
): Promise<boolean> {
  const sent = req.headers.get(CRON_SECRET_HEADER);
  if (!sent) return false;
  const { data, error } = await admin.rpc('verify_cron_token', {
    _name: jobName,
    _token: sent,
  });
  if (error) {
    console.error('verify_cron_token falhou', error.message);
    return false;
  }
  return data === true;
}

/**
 * Estabelece quem chamou: job agendado com segredo valido, ou usuario
 * autenticado. Sem nenhum dos dois, devolve `kind: 'denied'` com a resposta
 * 401/403 pronta para o handler retornar.
 *
 * `options.jobName` e a chave em `internal.cron_tokens` do job que pode chamar esta
 * function. `options.requireWorkspace` vale apenas para o caminho do usuario (o job
 * nao tem workspace: ele varre todos por desenho).
 */
export async function identifyCaller(
  req: Request,
  admin: SupabaseClient,
  options: { jobName: string; requireWorkspace?: boolean },
): Promise<CallerIdentity> {
  if (await isCronCall(req, admin, options.jobName)) {
    return { kind: 'cron', userId: null, workspaceId: null, error: null };
  }

  if (!req.headers.get('Authorization')) {
    return {
      kind: 'denied',
      userId: null,
      workspaceId: null,
      error: errorResponse(req, 'Unauthorized', 401),
    };
  }

  const auth = await authenticateRequest(req, { requireWorkspace: options.requireWorkspace });
  if (auth.error || !auth.user) {
    return {
      kind: 'denied',
      userId: null,
      workspaceId: null,
      error: auth.error ?? errorResponse(req, 'Unauthorized', 401),
    };
  }

  return { kind: 'user', userId: auth.user.id, workspaceId: auth.workspaceId, error: null };
}
