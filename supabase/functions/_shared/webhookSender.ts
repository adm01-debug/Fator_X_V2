/**
 * Nexus Agents Studio — Webhook Sender with HMAC Signature
 *
 * PROBLEMA: workflow-engine-v2 chama webhooks sem assinatura HMAC.
 * Qualquer endpoint pode ser spoofado.
 *
 * SOLUÇÃO: webhookSender() com:
 *   1. HMAC-SHA256 signature (x-hub-signature-256)
 *   2. Retry com backoff exponencial
 *   3. Timeout configurável
 *   4. Idempotency key (x-idempotency-key)
 *   5. Retry-After header respeitado
 */

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { getBreaker } from './circuitBreaker.ts';
import { webhookTargetError } from './scheduleTarget.ts';
import { assertPublicUrl } from './urlGuard.ts';
import { hmacSha256Hex } from "./webhookSignature.ts";
import { workspaceSecret } from './workspaceSecrets.ts';

/** `{ event, timestamp, data }`, mais os campos que o chamador já mandava na raiz antes deste formato. */
export interface WebhookPayload {
  event: string;
  timestamp: string;
  data: unknown;
  metadata?: Record<string, unknown>;
  [campoDoChamador: string]: unknown;
}

export interface WebhookDeliveryResult {
  success: boolean;
  statusCode?: number;
  durationMs: number;
  error?: string;
  retryable: boolean;
  attempts: number;
  /** A entrega levou `X-Hub-Signature-256`. */
  signed: boolean;
  /** O que mostrar a quem vê o resultado quando a entrega saiu sem assinatura. */
  aviso?: string;
}

/** Chave de `workspace_secrets` que assina os webhooks do workspace. */
export const CHAVE_DE_ASSINATURA = 'webhook_signing_secret';

const AVISO_SEM_ASSINATURA = `Entregue sem assinatura: quem recebe não tem como conferir a origem. Cadastre a chave ${CHAVE_DE_ASSINATURA} em Configurações, Chaves de API, e informe o mesmo valor a quem recebe`;

/**
 * Segredo que assina a entrega: o do próprio destino, quando existe, ou o do workspace
 * (Configurações, Chaves de API, `webhook_signing_secret`). `undefined` = não há com que assinar,
 * e a entrega sai com `signed: false` e o aviso de como cadastrar.
 */
export async function segredoDoWebhook(
  supabase: SupabaseClient,
  workspaceId: string | null | undefined,
  doDestino?: string | null,
): Promise<string | undefined> {
  if (doDestino) return doDestino;
  return (await workspaceSecret(supabase, workspaceId, CHAVE_DE_ASSINATURA)) ?? undefined;
}

export interface WebhookSenderOptions {
  url: string;
  /** Segredo do HMAC (`segredoDoWebhook`). Sem ele a entrega sai sem assinatura, e o resultado diz. */
  secret?: string;
  event: string;
  payload: WebhookPayload;
  /** Número de retries (default: 3) */
  retries?: number;
  /** Timeout em ms (default: 10000) */
  timeoutMs?: number;
  /** Headers extras */
  extraHeaders?: Record<string, string>;
  /** Idempotency key para deduplicação */
  idempotencyKey?: string;
}

/**
 * Envia webhook com HMAC-SHA256 signature + retry.
 * Usado por: workflow-engine-v2, cron-executor, notification-sender
 */
export async function deliverWebhook(
  options: WebhookSenderOptions
): Promise<WebhookDeliveryResult> {
  const signed = !!options.secret;
  const entrega = await entregar(options);
  return { ...entrega, signed, ...(entrega.success && !signed ? { aviso: AVISO_SEM_ASSINATURA } : {}) }; // prettier-ignore
}

type Entrega = Omit<WebhookDeliveryResult, 'signed' | 'aviso'>;

async function entregar(options: WebhookSenderOptions): Promise<Entrega> {
  const {
    url, secret, event, payload,
    retries = 3,
    timeoutMs = 10_000,
    extraHeaders = {},
    idempotencyKey,
  } = options;

  const start = Date.now();
  const body = JSON.stringify(payload);
  let attempts = 0;
  let lastError: string | undefined;

  // Gera headers base
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Webhook-Event': event,
    'X-Webhook-Timestamp': payload.timestamp,
    'User-Agent': 'NexusAgentsStudio/2.0',
    ...extraHeaders,
  };

  // Idempotency key para deduplicação
  if (idempotencyKey) {
    headers['X-Idempotency-Key'] = idempotencyKey;
  }

  const recusar = (error: string): Entrega => ({
    success: false,
    durationMs: Date.now() - start,
    attempts,
    retryable: false,
    error,
  });
  const destinoRecusado = webhookTargetError(url, Deno.env.get('SUPABASE_URL'));
  if (destinoRecusado) return recusar(destinoRecusado.replace('target_id invalido: ', ''));
  try {
    await assertPublicUrl(url);
  } catch (err) {
    return recusar(err instanceof Error ? err.message : 'destino nao permitido');
  }
  if (secret) {
    headers['X-Hub-Signature-256'] = `sha256=${await hmacSha256Hex(secret, body)}`;
  } else {
    // Não recusa: quem já recebe sem assinatura deixaria de receber. Mas não fica calado.
    console.warn(`[webhook-sender] ${event}: ${AVISO_SEM_ASSINATURA}`);
  }

  // Por destino: um receptor fora do ar não segura a edge nas tentativas de cada entrega.
  const breaker = getBreaker(`webhook:${new URL(url).hostname}`);

  while (attempts <= retries) {
    if (!breaker.canRequest()) return { ...recusar('circuit_open'), retryable: true };
    attempts++;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);

      const response = await fetch(url, {
        method: 'POST',
        headers,
        body,
        // Seguir redirecionamento pularia a conferência do destino.
        redirect: 'manual',
        signal: controller.signal,
      });

      clearTimeout(timeout);
      const durationMs = Date.now() - start;
      if (response.status >= 500) breaker.recordFailure(`HTTP ${response.status}`);
      else breaker.recordSuccess();

      // 2xx = sucesso
      if (response.status >= 200 && response.status < 300) {
        return { success: true, statusCode: response.status, durationMs, attempts, retryable: false };
      }

      // 429 = retry after header
      if (response.status === 429) {
        const waitMs = esperaDoRetryAfter(response.headers.get('Retry-After'), attempts);
        if (attempts < retries + 1) {
          await sleep(comJitter(waitMs));
          continue;
        }
        lastError = `Rate limited (429) after ${attempts} attempts`;
        return { success: false, statusCode: 429, durationMs, attempts, retryable: false, error: lastError };
      }

      // 4xx não-retryable (exceto 408 Request Timeout)
      if (response.status >= 300 && response.status < 500 && response.status !== 408) {
        lastError = `Client error: ${response.status} ${response.statusText}`;
        return { success: false, statusCode: response.status, durationMs, attempts, retryable: false, error: lastError };
      }

      // 5xx = retryable
      lastError = `Server error: ${response.status} ${response.statusText}`;
      if (attempts <= retries) {
        const backoff = Math.min(60_000, 2 ** attempts * 1000 + Math.random() * 1000);
        await sleep(backoff);
        continue;
      }

      return { success: false, statusCode: response.status, durationMs, attempts, retryable: true, error: lastError };

    } catch (err) {
      breaker.recordFailure(err);
      lastError = err instanceof Error ? err.message : String(err);
      const durationMs = Date.now() - start;

      // AbortError = timeout
      if (lastError.includes('aborted') || lastError.includes('Timeout')) {
        if (attempts <= retries) {
          await sleep(comJitter(2 ** attempts * 1000));
          continue;
        }
        return { success: false, durationMs, attempts, retryable: true, error: `Timeout after ${attempts} attempts` };
      }

      // Erro de rede = retryable
      if (attempts <= retries) {
        const backoff = Math.min(60_000, 2 ** attempts * 1000 + Math.random() * 1000);
        await sleep(backoff);
        continue;
      }

      return { success: false, durationMs, attempts, retryable: true, error: lastError };
    }
  }

  return {
    success: false,
    durationMs: Date.now() - start,
    attempts,
    retryable: false,
    error: lastError ?? 'Max retries exceeded',
  };
}

/**
 * Helper para delivery assíncrono com logging no DB.
 * Registra resultado na tabela webhook_delivery_logs.
 */
export async function deliverWebhookWithLogging(
  options: WebhookSenderOptions,
  supabaseAdmin: import('@supabase/supabase-js').SupabaseClient,
  webhookEndpointId?: string
): Promise<WebhookDeliveryResult> {
  const result = await deliverWebhook(options);

  // Log no DB se endpoint fornecido
  if (webhookEndpointId) {
    try {
      await supabaseAdmin.from('webhook_delivery_logs').insert({
        webhook_endpoint_id: webhookEndpointId,
        event: options.event,
        payload: options.payload,
        status: result.success ? 'delivered' : 'failed',
        status_code: result.statusCode,
        duration_ms: result.durationMs,
        attempts: result.attempts,
        error_message: result.error ?? null,
        response_body: null, // Não armazenamos body por segurança
        delivered_at: result.success ? new Date().toISOString() : null,
      });
    } catch (logErr) {
      // Log failures não devem bloquear o fluxo principal
      console.error('[webhook-sender] Falha ao registrar delivery:', logErr);
    }
  }

  return result;
}

/** Teto de espera entre tentativas: o destino não decide quanto tempo a edge fica parada. */
const MAX_ESPERA_MS = 60_000;

/** `Retry-After` vem em segundos ou em data HTTP; ilegível cai no backoff exponencial. */
export function esperaDoRetryAfter(
  valor: string | null,
  tentativa: number,
  agora = Date.now(),
): number {
  const texto = valor?.trim() ?? '';
  const pedido = /^\d+$/.test(texto) ? Number(texto) * 1000 : Date.parse(texto) - agora;
  const espera = Number.isFinite(pedido) ? Math.max(0, pedido) : 2 ** tentativa * 1000;
  return Math.min(MAX_ESPERA_MS, espera);
}

/** Até 1 s a mais, sorteado: entregas que falharam juntas não voltam todas no mesmo instante. */
function comJitter(ms: number): number {
  return ms + Math.random() * 1000;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
