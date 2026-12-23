/**
 * ════════════════════════════════════════════════════════════════════
 * CRM Event Dispatch — fonte interna de eventos de negócio do CRM nativo.
 * ════════════════════════════════════════════════════════════════════
 *
<<<<<<< HEAD
 * Alimenta o roteamento de agentes (fonte unica, CRM nativo):
=======
 * Substitui o `bitrix24-webhook` como alimentador do roteamento de agentes:
>>>>>>> origin/main
 * o CRM nativo (crm_deals / crm_contacts / crm_companies) emite o evento de
 * negócio e esta edge resolve a rota em `agent_routing_config` (source='crm'),
 * grava a decisão em `crm_events` e registra um trace.
 *
 * Contrato (POST JSON):
 *   {
 *     "workspace_id": "<uuid>",
 *     "event_type": "deal.created" | "deal.updated" | "deal.stage_changed" |
 *                   "deal.won" | "deal.lost" | "contact.created" |
 *                   "contact.updated" | "company.created",
 *     "entity_type": "deal" | "contact" | "company",
 *     "entity_id": "<uuid>",
 *     "dedupe_key": "<opcional — idempotência>",
 *     "payload": { ...campos do registro... }
 *   }
 *
 * Autenticação: Bearer JWT do usuário (precisa ser membro do workspace) ou a
 * service role key (chamada interna). Não confia em workspace_id sem conferir
 * o vínculo em `workspace_members`.
 *
 * A decisão de roteamento é persistida; o despacho final para o runtime do
 * agente é responsabilidade da camada seguinte — mesmo contrato do webhook
 * que esta edge substitui.
 */
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { getCorsHeaders } from '../_shared/cors.ts';
<<<<<<< HEAD
=======
import { requireEnv } from '../_shared/mod.ts';
>>>>>>> origin/main
import {
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
<<<<<<< HEAD
  requireEnv,
  z,
} from '../_shared/mod.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
=======
} from '../_shared/mod.ts';
import { z } from '../_shared/mod.ts';
>>>>>>> origin/main

const CrmEventSchema = z.object({
  workspace_id: z.string().uuid(),
  event_type: z.enum([
    'deal.created',
    'deal.updated',
    'deal.stage_changed',
    'deal.won',
    'deal.lost',
    'contact.created',
    'contact.updated',
    'company.created',
  ]),
  entity_type: z.enum(['deal', 'contact', 'company']),
  entity_id: z.string().uuid().optional(),
  dedupe_key: z.string().max(200).optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
});

type CrmEvent = z.infer<typeof CrmEventSchema>;

function generateTraceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function json(body: unknown, status: number, req: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
  });
}

<<<<<<< HEAD
serve(handlerComTelemetria('crm-event-dispatch', async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405, req);

=======
serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405, req);

  const rateCheck = checkRateLimit(getRateLimitIdentifier(req), RATE_LIMITS.standard);
  if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

>>>>>>> origin/main
  const startTime = Date.now();
  const traceId = generateTraceId();

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return json({ error: 'Corpo JSON inválido' }, 400, req);
  }

  const parsed = CrmEventSchema.safeParse(raw);
  if (!parsed.success) {
    return json(
      { error: 'Payload inválido', details: parsed.error.flatten().fieldErrors },
      400,
      req,
    );
  }
  const event: CrmEvent = parsed.data;

  const authorization = req.headers.get('Authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) return json({ error: 'Autenticação obrigatória' }, 401, req);

  let serviceKey: string;
  let supabaseUrl: string;
  try {
    supabaseUrl = requireEnv('SUPABASE_URL');
    serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  } catch (err) {
    console.error('Service config error', err);
    return json({ error: 'Server configuration error' }, 500, req);
  }

  let actorId: string | null = null;
  if (token !== serviceKey) {
    // JWT do usuário: precisa ser membro do workspace que o payload alega.
    const anonKey =
      Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_PUBLISHABLE_KEY') || '';
    if (!anonKey) {
      console.error('SUPABASE_ANON_KEY ausente');
      return json({ error: 'Server configuration error' }, 500, req);
    }
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return json({ error: 'Autenticação inválida' }, 401, req);
    }
    actorId = userData.user.id;
  }

<<<<<<< HEAD
  const rate = checkRateLimit(getRateLimitIdentifier(req, actorId), RATE_LIMITS.standard);
  if (!rate.allowed) return createRateLimitResponse(rate, getCorsHeaders(req));

=======
>>>>>>> origin/main
  const client = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (actorId) {
    const { data: member, error: memberErr } = await client
      .from('workspace_members')
      .select('workspace_id')
      .eq('workspace_id', event.workspace_id)
      .eq('user_id', actorId)
      .maybeSingle();
    if (memberErr) {
      console.error('Membership lookup failed', memberErr);
      return json({ error: 'Falha ao validar vínculo com o workspace' }, 500, req);
    }
    if (!member) return json({ error: 'Acesso negado ao workspace' }, 403, req);
  }

  // ─── Dedupe: mesma entrega já processada não re-executa ───
  if (event.dedupe_key) {
    const { data: existing } = await client
      .from('crm_events')
      .select('id')
      .eq('workspace_id', event.workspace_id)
      .eq('event_type', event.event_type)
      .eq('dedupe_key', event.dedupe_key)
      .maybeSingle();
    if (existing) {
      return json({ ok: true, deduped: true, trace_id: traceId }, 200, req);
    }
  }

  // ─── Rota do agente para o evento ───
  let agentId: string | null = null;
  const { data: route, error: routeErr } = await client
    .from('agent_routing_config')
    .select('agent_id')
    .eq('workspace_id', event.workspace_id)
    .eq('source', 'crm')
    .eq('event_type', event.event_type)
    .eq('is_enabled', true)
    .maybeSingle();

  if (routeErr) {
    await client.from('crm_events').insert({
      workspace_id: event.workspace_id,
      event_type: event.event_type,
      entity_type: event.entity_type,
      entity_id: event.entity_id ?? null,
      dedupe_key: event.dedupe_key ?? null,
      payload: event.payload ?? {},
      actor_id: actorId,
      routing_status: 'failed',
      routing_error: routeErr.message,
      trace_id: traceId,
      processed_at: new Date().toISOString(),
    });
    return json({ error: 'Falha ao consultar rota do evento' }, 500, req);
  }
  agentId = (route as { agent_id?: string | null } | null)?.agent_id ?? null;

  const auditRow = {
    workspace_id: event.workspace_id,
    event_type: event.event_type,
    entity_type: event.entity_type,
    entity_id: event.entity_id ?? null,
    dedupe_key: event.dedupe_key ?? null,
    payload: event.payload ?? {},
    actor_id: actorId,
    routed_agent_id: agentId,
    routing_status: agentId ? 'routed' : 'no_route',
    routing_error: agentId ? null : `No agent_routing_config for event ${event.event_type}`,
    trace_id: traceId,
    processed_at: new Date().toISOString(),
  };

  const { error: auditErr } = await client.from('crm_events').insert(auditRow);
  if (auditErr) {
    // Corrida no índice único: outra entrega gravou o mesmo dedupe_key.
    if ((auditErr as { code?: string }).code === '23505') {
      return json({ ok: true, deduped: true, trace_id: traceId }, 200, req);
    }
    console.error('crm_events insert failed', auditErr);
    return json({ error: 'Falha ao registrar evento' }, 500, req);
  }

  if (!agentId) {
    return json(
      { ok: true, routed_to: null, message: `Nenhum agente configurado para ${event.event_type}`, trace_id: traceId },
      200,
      req,
    );
  }

  // ─── Trace para o TracingPanel (mesmo formato do webhook substituído) ───
  try {
    await (client.from('trace_events').insert as unknown as (row: unknown) => Promise<unknown>)({
      event_type: 'crm_event',
      data: {
        trace_id: traceId,
        agent_id: agentId,
        workspace_id: event.workspace_id,
        crm_event_type: event.event_type,
        entity_type: event.entity_type,
        entity_id: event.entity_id ?? null,
        duration_ms: Date.now() - startTime,
        status: 'ok',
        spans: [
          {
            span_id: generateTraceId(),
            parent_span_id: null,
            trace_id: traceId,
            name: `crm.${event.event_type}`,
            kind: 'internal',
            start_time: startTime,
            end_time: Date.now(),
            duration_ms: Date.now() - startTime,
            status: 'ok',
            attributes: {
              'crm.event': event.event_type,
              'crm.entity': event.entity_type,
              'crm.entity_id': event.entity_id ?? '',
            },
            events: [],
          },
        ],
      },
    });
  } catch (err) {
    console.error('trace_events insert failed', err);
  }

  return json({ ok: true, routed_to: agentId, trace_id: traceId }, 200, req);
<<<<<<< HEAD
}));
=======
});
>>>>>>> origin/main
