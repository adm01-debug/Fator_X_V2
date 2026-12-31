/**
 * Nexus Agents Studio — Shared Edge Function Utilities (UPDATED)
 * Barrel export for all shared modules including new security.ts
 *
 * Usage:
 *   import {
 *     // CORS
 *     getCorsHeaders, handleCorsPreflight, jsonResponse, errorResponse,
 *     // Auth
 *     authenticateRequest, validateApiKey, validateWorkspaceMembership, createAdminClient,
 *     // Rate Limiting (em memoria do isolate — NAO e global; ver rate-limiter.ts e etapa 116)
 *     checkRateLimit, createRateLimitResponse, getRateLimitIdentifier, RATE_LIMITS,
 *     // Validation
 *     parseBody, getRawBody, CommonSchemas, z,
 *     // Security
 *     constantTimeEqual, verifyHmacSignature, isIpInCidrRange, redactPII, getClientIp,
 *   } from "../_shared/mod.ts";
 */

// CORS
export { getCorsHeaders, handleCorsPreflight, jsonResponse, errorResponse } from './cors.ts';
// Contrato único de erro de validação (422) — ver cabeçalho em cors.ts.
export {
  validationErrorResponse,
  buildValidationErrorBody,
  sanitizeValidationFields,
  VALIDATION_ERROR_CODE,
  UNSUPPORTED_VERSION_CODE,
  type ValidationFieldIssue,
  type ValidationErrorBody,
} from './cors.ts';

// Auth
export {
  authenticateRequest,
  createSupabaseClients,
  createAdminClient,
  getAuthUserId,
  validateApiKey,
  validateWorkspaceMembership,
  type AuthResult,
  type AuthError,
  type AuthResponse,
} from './auth.ts';

// Rate Limiting
export {
  checkRateLimit,
  checkRateLimitFromRequest,
  createRateLimitResponse,
  getRateLimitIdentifier,
  withRateLimit,
  RATE_LIMITS,
  type RateLimitConfig,
  type RateLimitResult,
} from './rate-limiter.ts';

// Rate limit compartilhado entre isolates (etapa 116): só para endpoints cujo
// limite é controle de custo, não defesa contra abuso acidental.
export {
  checkRateLimitShared,
  SHARED_ORACLE_LIMIT,
  type SharedRateLimitResult,
} from './rate-limiter-db.ts';

// Validation
export {
  parseBody,
  getRawBody,
  formatZodErrors,
  CommonSchemas,
  z,
  MAX_BODY_SIZE,
  type ParseResult,
} from './validation.ts';

// Safe JSON (LLM output parsing)
export { safeJsonParse, parseJsonStrict } from './json.ts';

// Security (NEW)
export {
  constantTimeEqual,
  verifyHmacSignature,
  isIpInCidrRange,
  redactPII,
  redactPIIFromObject,
  getClientIp,
  KNOWN_WEBHOOK_CIDRS,
} from './security.ts';

// Retry / backoff / jitter (P0 audit fix)
export {
  withRetry,
  withRetryJson,
  fetchWithTimeout,
  computeDelay,
  RetryError,
  type RetryOptions,
} from './retry.ts';

// Environment validation (P0 audit — Etapa 13)
export {
  requireEnv,
  requireEnvDefault,
  requireEnvNumber,
  requireEnvBool,
  requireEnvJson,
  requireEnvUrl,
  requireEnvGroup,
  optionalEnv,
  validateRequiredEnv,
  requireEnvCached,
  clearEnvCache,
  MISSING_ENV_PREFIX,
} from './requireEnv.ts';

// Webhook Sender with HMAC + retry (P0 audit — Etapa 16)
export { deliverWebhook, deliverWebhookWithLogging } from './webhookSender.ts';
// hmacSha256Hex vive em webhookSignature.ts; o barril apontava para o módulo
// errado e derrubava o boot de qualquer função que importasse "mod.ts".
export { hmacSha256Hex } from './webhookSignature.ts';
export type {
  WebhookPayload,
  WebhookDeliveryResult,
  WebhookSenderOptions,
} from './webhookSender.ts';

// Observability (ETAPAS 46-48)
export { runWithObservability, tracedFetch, estimateLlmCost, logLlmMetrics } from './otel-edge.ts';
export type { TraceContext, ObservabilityOptions } from './otel-edge.ts';

// Runtime alerts — captura ReferenceError/TypeError e dispara alerta.
export { withRuntimeAlert, reportRuntimeError, isFatalCodeError } from './runtimeAlerts.ts';
export { installRuntimeAlerts } from './runtimeAlerts.ts';
export type { RuntimeErrorContext } from './runtimeAlerts.ts';
export { cabecalhosDescontinuacao, CHAVE_DESCONTINUADAS } from './deprecation.ts';
export type { AvisoDescontinuacao, MapaDescontinuadas } from './deprecation.ts';
