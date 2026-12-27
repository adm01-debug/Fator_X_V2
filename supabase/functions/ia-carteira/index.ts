/**
 * Edge `ia-carteira`: a carteira de tokens de IA vista pelos outros sistemas.
 *
 * Contrato (POST, JSON; `IaCarteiraContracts` em _shared/contracts.ts):
 *   antes   { acao: 'autorizar', sistema, funcao, referencia, dp_colaborador_id | email_corporativo | rotina }
 *           → { autorizado, motivo, saldo_tokens, renovacao_em, provedor, modelo, validade_segundos }
 *   depois  { acao: 'consumir', ...o mesmo, tokens_entrada, tokens_saida, modelo }
 *           → { registrado, motivo, saldo_tokens, acabou }
 * Repetir a mesma `referencia` não cobra de novo: o sistema pode guardar o consumo e reenviar.
 *
 * Fator X fora do ar (rede ou 5xx): vale a última resposta por `validade_segundos`; depois a IA para e
 * o sistema segue sem ela. `autorizado: false` nunca é motivo para tentar por outro caminho.
 *
 * Autenticação: assinatura do kit (`x-webhook-signature` + `x-timestamp`) com o segredo do sistema, em
 * IA_CARTEIRA_SEGREDOS. Sem segredo configurado a porta não responde nada (500).
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  checkRateLimit,
  createRateLimitResponse,
  getRawBody,
  getRateLimitIdentifier,
  handleCorsPreflight,
  jsonResponse,
  parseBody,
  requireEnv,
} from '../_shared/mod.ts';
import { IaCarteiraContracts } from '../_shared/contracts.ts';
import { serveComTelemetria } from '../_shared/edgeTelemetry.ts';
import { conferirAssinatura } from '../_shared/promo-tarefas/assinatura.ts';
import { atender, segredosDoSistema, sistemaDeclarado, type PedidoDaCarteira } from './porta.ts';

/** Alto de propósito: são duas chamadas por uso de IA, e os sistemas saem do mesmo endereço. */
const FREIO = { windowMs: 60_000, maxRequests: 600, name: 'ia-carteira' };

serveComTelemetria('ia-carteira', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  if (req.method !== 'POST') return jsonResponse(req, { error: 'metodo_nao_permitido' }, 405);

  // Freio antes da assinatura: HMAC inválido não pode virar custo de CPU livre.
  const freio = await checkRateLimit(getRateLimitIdentifier(req), FREIO);
  if (!freio.allowed) return createRateLimitResponse(freio);

  const { body: cru, error: erroDeCorpo } = await getRawBody(req);
  if (erroDeCorpo) return erroDeCorpo;

  const configurados = Deno.env.get('IA_CARTEIRA_SEGREDOS');
  if (!configurados) {
    console.error('ia-carteira: IA_CARTEIRA_SEGREDOS ausente');
    return jsonResponse(req, { error: 'sem_segredo' }, 500);
  }
  const assinatura = await conferirAssinatura({
    segredos: segredosDoSistema(configurados, sistemaDeclarado(cru)),
    assinatura: req.headers.get('x-webhook-signature'),
    timestamp: req.headers.get('x-timestamp'),
    corpo: cru,
  });
  if (!assinatura.ok) return jsonResponse(req, { error: 'nao_autorizado' }, 401);

  const { data, error } = await parseBody(
    new Request(req.url, { method: 'POST', headers: req.headers, body: cru }),
    IaCarteiraContracts,
    { defaultVersion: 'v1' },
  );
  if (error) return error;

  const banco = createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  });
  const { status, corpo } = await atender(banco, data as PedidoDaCarteira);
  return jsonResponse(req, corpo, status);
});
