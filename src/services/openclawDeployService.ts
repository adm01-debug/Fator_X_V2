/**
 * Nexus Agents Studio — OpenClaw Deploy Service
 * Wires the `openclaw-proxy` Edge Function to the UI.
 *
 * OpenClaw is the SKILL.md runtime that lives on the Hostinger VPS
 * (187.77.151.129). The proxy EF is the only entry point — never call
 * OpenClaw directly from the browser, always go through openclaw-proxy
 * so the API token stays server-side.
 */
import { logger } from '@/lib/logger';
import { supabaseExternal } from '@/integrations/supabase/externalClient';

export type OpenclawAction =
  | 'health'
  | 'chat'
  | 'agents'
  | 'agent.create'
  | 'agent.update'
  | 'agent.delete'
  | 'agent.publish'
  | 'skills'
  | 'skill.deploy'
  | 'whatsapp.pair'
  | 'whatsapp.status'
  | 'whatsapp.send';

export interface OpenclawInvokeInput {
  action: OpenclawAction;
  payload?: Record<string, unknown>;
}

export interface OpenclawAgent {
  id: string;
  name: string;
  description?: string;
  status?: string;
  created_at?: string;
  [key: string]: unknown;
}

export interface OpenclawSkill {
  id: string;
  name: string;
  version?: string;
  description?: string;
  [key: string]: unknown;
}

export interface OpenclawHealthResult {
  status: string;
  uptime?: number;
  version?: string;
  configError?: {
    code: 'invalid_openclaw_url' | 'missing_openclaw_token' | string;
    message: string;
    hint?: string;
  };
  [key: string]: unknown;
}

export interface OpenclawInvokeResult<T = unknown> {
  ok?: boolean;
  data?: T;
  error?: string;
  status?: number;
}

/**
 * Extrai payload de erro estruturado devolvido pela EF (status != 2xx).
 * supabase-js embrulha em FunctionsHttpError com `context.response`.
 */
async function extractEdgeErrorBody(err: unknown): Promise<Record<string, unknown> | null> {
  const maybeResponse = (err as { context?: { response?: Response } })?.context?.response;
  if (!maybeResponse || typeof maybeResponse.clone !== 'function') return null;
  try {
    return (await maybeResponse.clone().json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Generic OpenClaw proxy invocation. Prefer the typed helpers below.
 */
export async function invokeOpenclaw<T = unknown>(
  input: OpenclawInvokeInput,
): Promise<OpenclawInvokeResult<T>> {
  if (!input.action) throw new Error('OpenClaw action is required');

  const { data, error } = await supabaseExternal.functions.invoke('openclaw-proxy', {
    body: {
      action: input.action,
      payload: input.payload ?? {},
    },
  });

  if (error) {
    const body = await extractEdgeErrorBody(error);
    const code = typeof body?.error === 'string' ? (body.error as string) : undefined;
    const message = typeof body?.message === 'string' ? (body.message as string) : error.message;
    logger.error('openclaw-proxy invoke failed', {
      action: input.action,
      error: message,
      code,
    });
    const wrapped = new Error(message) as Error & {
      code?: string;
      hint?: string;
      body?: Record<string, unknown>;
    };
    wrapped.code = code;
    wrapped.hint = typeof body?.hint === 'string' ? (body.hint as string) : undefined;
    wrapped.body = body ?? undefined;
    throw wrapped;
  }

  return (data as OpenclawInvokeResult<T>) ?? { ok: true };
}

/** Pings OpenClaw and returns its health status. */
export async function getOpenclawHealth(): Promise<OpenclawHealthResult> {
  try {
    const result = await invokeOpenclaw<OpenclawHealthResult>({ action: 'health' });
    return (result.data as OpenclawHealthResult) ?? { status: 'unknown' };
  } catch (err) {
    const e = err as Error & { code?: string; hint?: string };
    if (e.code === 'invalid_openclaw_url' || e.code === 'missing_openclaw_token') {
      return {
        status: 'misconfigured',
        configError: { code: e.code, message: e.message, hint: e.hint },
      };
    }
    throw err;
  }
}

/** Lists agents currently deployed on OpenClaw. */
export async function listOpenclawAgents(): Promise<OpenclawAgent[]> {
  const result = await invokeOpenclaw<{ agents?: OpenclawAgent[] } | OpenclawAgent[]>({
    action: 'agents',
  });
  const data = result.data;
  if (Array.isArray(data)) return data;
  if (
    data &&
    typeof data === 'object' &&
    Array.isArray((data as { agents?: OpenclawAgent[] }).agents)
  ) {
    return (data as { agents: OpenclawAgent[] }).agents;
  }
  return [];
}

/** Lists SKILL.md packages installed on OpenClaw. */
export async function listOpenclawSkills(): Promise<OpenclawSkill[]> {
  const result = await invokeOpenclaw<{ skills?: OpenclawSkill[] } | OpenclawSkill[]>({
    action: 'skills',
  });
  const data = result.data;
  if (Array.isArray(data)) return data;
  if (
    data &&
    typeof data === 'object' &&
    Array.isArray((data as { skills?: OpenclawSkill[] }).skills)
  ) {
    return (data as { skills: OpenclawSkill[] }).skills;
  }
  return [];
}

/** Deploys a SKILL.md package to OpenClaw. */
export async function deploySkillToOpenclaw(skill: {
  name: string;
  content: string;
  version?: string;
  description?: string;
}): Promise<OpenclawInvokeResult> {
  return invokeOpenclaw({
    action: 'skill.deploy',
    payload: skill,
  });
}

/** Sends a chat message through the OpenClaw runtime. */
export async function chatWithOpenclawAgent(
  agentId: string,
  message: string,
  context: Record<string, unknown> = {},
): Promise<OpenclawInvokeResult<{ reply: string }>> {
  return invokeOpenclaw<{ reply: string }>({
    action: 'chat',
    payload: { agent_id: agentId, message, context },
  });
}

/**
 * Publica um agente compilado (SOUL/AGENTS/SKILLS + openclaw.json) no runtime.
 * Retorna o `openclaw_agent_id` remoto quando bem-sucedido.
 */
export async function publishAgentToOpenclaw(input: {
  agent_id: string;
  manifest: Record<string, unknown>;
}): Promise<OpenclawInvokeResult<{ openclaw_agent_id?: string }>> {
  return invokeOpenclaw<{ openclaw_agent_id?: string }>({
    action: 'agent.publish',
    payload: input,
  });
}

export interface WhatsappPairResult {
  instance_name: string;
  qr_code?: string;
  status?: 'pending' | 'connected' | 'expired' | 'disconnected' | 'error';
  phone_number?: string;
}

/** Inicia (ou reinicia) o pareamento WhatsApp para a instância informada. */
export async function pairWhatsapp(instanceName: string) {
  return invokeOpenclaw<WhatsappPairResult>({
    action: 'whatsapp.pair',
    payload: { instance_name: instanceName },
  });
}

/** Consulta o status atual da instância WhatsApp. */
export async function getWhatsappStatus(instanceName: string) {
  return invokeOpenclaw<WhatsappPairResult>({
    action: 'whatsapp.status',
    payload: { instance_name: instanceName },
  });
}

/** Envia uma mensagem outbound pelo WhatsApp gerenciado. */
export async function sendWhatsappMessage(input: {
  instance_name: string;
  to: string;
  body: string;
}) {
  return invokeOpenclaw<{ message_id?: string }>({
    action: 'whatsapp.send',
    payload: input,
  });
}
