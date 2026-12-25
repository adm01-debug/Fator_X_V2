import { z } from './mod.ts';

/**
 * Webhook Receiver Contracts
 */
export const WebhookReceiverContracts = {
  v1: z.object({
    event_type: z.string().min(1),
    payload: z.record(z.string(), z.unknown()).optional(),
    timestamp: z.string().datetime().optional(),
  }),
  v2: z.object({
    event_type: z.string().min(1),
    payload: z.record(z.string(), z.unknown()),
    timestamp: z.string().datetime(),
    source: z.string().min(1), // Required in v2
    metadata: z
      .object({
        trace_id: z.string().uuid().optional(),
        attempt: z.number().int().min(1).optional(),
      })
      .optional(),
  }),
};

/**
 * WhatsApp Webhook Contracts
 */
export const WhatsAppWebhookContracts = {
  /**
   * v1 era `z.any()` — e `whatsapp-webhook` usa `defaultVersion: 'v1'`
   * (`whatsapp-webhook/index.ts:456`), então sem o header `x-api-version: v2`
   * QUALQUER JSON passava sem validação nenhuma na edge pública da Meta.
   * O handler então faz `'instanceId' in obj` em `detectProvider` (:159) com o
   * corpo já aceito: um corpo JSON válido mas não-objeto (`42`, `true`, `"x"`,
   * `[]`) escapava do guard `!parsed` de :465 e estourava TypeError → 500.
   *
   * v1 continua aceitando toda a variedade de provedor (twilio, meta, zapi,
   * evolution, form-urlencoded) porque exige só que o corpo seja um objeto:
   * medido em 25/12/2026 que `z.object({}).passthrough()` aceita `{...}` com
   * qualquer chave e recusa array e escalar. Nenhum payload hoje aceito passa
   * a ser recusado; só o que já quebrava o handler.
   */
  v1: z.object({}).passthrough(),
  v2: z.object({
    object: z.literal('whatsapp_business_account').optional(),
    entry: z.array(
      z.object({
        id: z.string(),
        changes: z.array(
          z.object({
            value: z.object({
              messaging_product: z.literal('whatsapp'),
              metadata: z.object({
                display_phone_number: z.string(),
                phone_number_id: z.string(),
              }),
              contacts: z.array(z.any()).optional(),
              messages: z.array(z.any()).optional(),
              statuses: z.array(z.any()).optional(),
            }),
            field: z.literal('messages'),
          }),
        ),
      }),
    ),
  }),
};

/**
 * LLM Gateway Contracts
 */
export const LLMGatewayContracts = {
  v1: z.object({
    model: z.string().min(2).max(200),
    messages: z
      .array(
        z.object({
          role: z.enum(['system', 'user', 'assistant', 'tool']),
          content: z.string().min(1),
          name: z.string().optional(),
        }),
      )
      .min(1)
      .max(100),
    temperature: z.number().min(0).max(2).default(0.7),
    max_tokens: z.number().int().min(1).max(128000).default(4000),
    stream: z.boolean().default(false),
    workspace_id: z.string().uuid().optional(),
    agent_id: z.string().uuid().optional(),
    session_id: z.string().uuid().optional(),
  }),
  /** v2: workspace_id and agent_id are required; adds tools and tool_choice */
  v2: z.object({
    model: z.string().min(2).max(200),
    messages: z
      .array(
        z.object({
          role: z.enum(['system', 'user', 'assistant', 'tool']),
          content: z.string().min(1),
          name: z.string().optional(),
        }),
      )
      .min(1)
      .max(100),
    temperature: z.number().min(0).max(2).default(0.7),
    max_tokens: z.number().int().min(1).max(128000).default(4000),
    stream: z.boolean().default(false),
    workspace_id: z.string().uuid(), // Required in v2
    agent_id: z.string().uuid(), // Required in v2
    session_id: z.string().uuid().optional(),
    tools: z
      .array(
        z.object({
          name: z.string(),
          description: z.string().optional(),
          parameters: z.record(z.string(), z.unknown()).optional(),
        }),
      )
      .max(20)
      .optional(),
    tool_choice: z.enum(['auto', 'none', 'required']).optional(),
  }),
};

/**
 * Common Error Response Contract
 */
export const ErrorResponseContract = z.object({
  error: z.string(),
  code: z.string().optional(),
  message: z.string().optional(),
  fields: z
    .array(
      z.object({
        field: z.string(),
        message: z.string(),
        code: z.string().optional(),
      }),
    )
    .optional(),
});

/**
 * Bitrix24 Webhook Contracts
 *
 * v1: loose / passthrough schema for legacy integrations that send
 *     arbitrary payloads from older Bitrix24 versions.
 * v2: strict typed schema aligned with the current Bitrix24 event format.
 */
export const Bitrix24WebhookContracts = {
  /** Legacy – accepts any extra keys via passthrough */
  v1: z
    .object({
      event: z.string().max(120).optional(),
      auth: z.record(z.string(), z.unknown()).optional(),
      data: z.record(z.string(), z.unknown()).optional(),
      ts: z.union([z.string(), z.number()]).optional(),
    })
    .passthrough(),
  /** Strict – enforces required fields and known shape */
  v2: z.object({
    event: z.string().min(1).max(120),
    auth: z.object({
      domain: z.string(),
      application_token: z.string(),
    }),
    data: z.object({
      FIELDS: z.record(z.string(), z.unknown()).optional(),
    }),
    ts: z.union([z.string(), z.number()]).optional(),
  }),
};

/**
 * Openclaw Webhook Contracts
 *
 * v1: permissive schema, all optional except `type`.
 * v2: strict schema with enum-validated type, UUID workspace_id, and
 *     bounded instance_name.
 */
export const OpenclawWebhookContracts = {
  /** Permissive – only `type` is required */
  v1: z.object({
    event_id: z.string().optional(),
    type: z.string(),
    workspace_id: z.string().optional(),
    instance_name: z.string().optional(),
    data: z.record(z.string(), z.unknown()).optional(),
  }),
  /** Strict – all identifiers required and type is an enum */
  v2: z.object({
    event_id: z.string().min(1),
    type: z.enum(['message.inbound', 'instance.status', 'instance.disconnected']),
    workspace_id: z.string().uuid(),
    instance_name: z.string().min(1).max(100),
    data: z.record(z.string(), z.unknown()),
  }),
};

/**
 * Slack Events API Webhook Contracts
 *
 * v1: matches the minimal shape Slack sends for both url_verification
 *     challenges and event_callback payloads; retains the legacy `token`
 *     field for workspaces that have not migrated to signing secrets.
 * v2: strict schema that drops the legacy token, narrows the `event`
 *     object, and adds `api_app_id` verification.
 */
export const SlackEventsWebhookContracts = {
  /** Permissive – supports legacy token and unknown event shapes */
  v1: z.object({
    type: z.enum(['url_verification', 'event_callback']),
    challenge: z.string().optional(),
    team_id: z.string().optional(),
    event_id: z.string().optional(),
    event: z.record(z.string(), z.unknown()).optional(),
    token: z.string().optional(), // Legacy verification token
  }),
  /** Strict – uses signing secret verification; event has typed fields */
  v2: z.object({
    type: z.enum(['url_verification', 'event_callback']),
    challenge: z.string().optional(),
    team_id: z.string().optional(),
    event_id: z.string().optional(),
    event: z
      .object({
        type: z.string(),
        subtype: z.string().optional(),
        channel: z.string().optional(),
        user: z.string().optional(),
        text: z.string().max(10000).optional(),
        ts: z.string().optional(),
        thread_ts: z.string().optional(),
        bot_id: z.string().optional(),
      })
      .optional(),
    api_app_id: z.string().optional(),
  }),
};

/**
 * Bitrix Webhook Error Response Contract
 *
 * Represents a structured error body returned by Bitrix24 REST API
 * endpoints when a request fails.
 */
export const BitrixWebhookErrorResponseContract = z.object({
  error: z.string(),
  code: z.string().optional(),
  message: z.string().optional(),
  fields: z
    .array(
      z.object({
        field: z.string(),
        message: z.string(),
        code: z.string().optional(),
      }),
    )
    .optional(),
});

/**
 * ───────────────────────────────────────────────────────────────────────────
 * Contratos versionados dos webhooks públicos restantes
 *
 * As 12 edges com `verify_jwt = false` em `supabase/config.toml` são a
 * superfície alcançável sem JWT. Medido em 25/12/2026 sobre as 89 functions:
 * 52 devolviam 400 (e não 422) em payload inválido e só 3 liam `x-api-version`.
 * Os contratos abaixo fecham as que faltavam, sempre no mesmo desenho:
 *   v1 = o que a produção já aceita hoje (compatibilidade retroativa);
 *   v2 = versão estrita, com identificador tipado e campo obrigatório.
 * Enquanto a v1 estiver em depreciação as duas respondem; o teste de contrato
 * em `contract-schemas_test.ts` prova que um payload v1 continua aceito na v1
 * mesmo depois de a v2 apertar o mesmo campo.
 * ───────────────────────────────────────────────────────────────────────────
 */

/** `cron-executor` — invocado por pg_cron/operação; corpo opcional de escopo. */
export const CronExecutorContracts = {
  /** Permissivo: o corpo era `z.object({}).passthrough().optional()`. */
  v1: z.object({ job_id: z.string().uuid().optional() }).passthrough(),
  /** Estrito: sem campo desconhecido e com limite de lote explícito. */
  v2: z
    .object({
      job_id: z.string().uuid().optional(),
      limit: z.number().int().min(1).max(200).optional(),
    })
    .strict(),
};

/** `widget-proxy` POST /chat — chamado pelo widget no domínio do cliente. */
export const WidgetProxyChatContracts = {
  v1: z.object({
    message: z.string().min(1).max(8000),
    agent_id: z.string().uuid(),
    session_id: z.string().min(1).max(100).optional(),
  }),
  /** Estrito: recusa campo desconhecido vindo de página de terceiro. */
  v2: z
    .object({
      message: z.string().min(1).max(8000),
      agent_id: z.string().uuid(),
      session_id: z.string().min(1).max(100).optional(),
    })
    .strict(),
};

/** `whatsapp-router` — roteia uma mensagem já gravada. */
export const WhatsAppRouterContracts = {
  v1: z.object({ message_id: z.string().uuid() }).passthrough(),
  v2: z
    .object({
      message_id: z.string().uuid(),
      workspace_id: z.string().uuid().optional(),
    })
    .strict(),
};

/**
 * `slack-agent-notify` — chamado pelo gatilho notify_slack_on_agent_run() via
 * pg_net. A v1 reproduz campo a campo o `PayloadSchema` que já rodava dentro da
 * edge (`slack-agent-notify/index.ts:37-46`), inclusive o enum de `status`, para
 * que nenhuma chamada do gatilho passe a ser recusada. A v2 aperta `trace_id`
 * para uuid e fecha a porta a campo desconhecido.
 */
export const SlackAgentNotifyContracts = {
  v1: z.object({
    agent_id: z.string().uuid(),
    workspace_id: z.string().uuid(),
    status: z.enum(['success', 'failure']),
    duration_ms: z.number().int().nonnegative().optional(),
    cost_usd: z.number().nonnegative().optional(),
    trace_id: z.string().optional(),
    agent_name: z.string().max(300).optional(),
    error: z.string().max(2000).optional(),
  }),
  v2: z
    .object({
      agent_id: z.string().uuid(),
      workspace_id: z.string().uuid(),
      status: z.enum(['success', 'failure']),
      duration_ms: z.number().int().nonnegative().optional(),
      cost_usd: z.number().nonnegative().optional(),
      trace_id: z.string().uuid().optional(),
      agent_name: z.string().min(1).max(300).optional(),
      error: z.string().max(2000).optional(),
    })
    .strict(),
};

/**
 * `rag-embed-backfill` — único handler das 89 sem schema nenhum: `document_id`
 * e `workspace_id` saíam do corpo por type-cast e entravam direto em `.eq()`
 * (`rag-embed-backfill/index.ts:299-307`). Sem validação de formato uuid.
 */
export const RagEmbedBackfillContracts = {
  v1: z
    .object({
      document_id: z.string().uuid().optional(),
      workspace_id: z.string().uuid().optional(),
    })
    .passthrough(),
  v2: z
    .object({
      document_id: z.string().uuid().optional(),
      workspace_id: z.string().uuid().optional(),
      batch_size: z.number().int().min(1).max(500).optional(),
    })
    .strict(),
};

/**
 * `eventos-inbox` — envelope da malha de eventos do kit promo-tarefas
 * (`_shared/promo-tarefas/eventos.ts`, `lerEnvelope`). O v1 reproduz exatamente
 * as regras da checagem manual que já roda em produção, inclusive os formatos
 * de `tipo` e das chaves de `ids`; nenhum payload hoje aceito passa a ser recusado.
 */
const TIPO_DE_EVENTO = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/;
const NOME_DE_ID = /^[a-z][a-z0-9]*(_[a-z0-9]+)*_id$/;

const envelopeDeEvento = z.object({
  evento_id: z.string().uuid(),
  tipo: z.string().min(1).max(120).regex(TIPO_DE_EVENTO),
  versao: z.number().int().min(1).optional(),
  origem: z.string().max(120).nullable().optional(),
  ocorrido_em: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: 'Invalid date' })
    .nullable()
    .optional(),
  ids: z.record(z.string().regex(NOME_DE_ID), z.string()).optional(),
  dados: z.record(z.string(), z.unknown()).optional(),
});

export const EventosInboxContracts = {
  v1: envelopeDeEvento.passthrough(),
  /** Estrito: `origem` e `dados` deixam de ser opcionais e nada extra passa. */
  v2: envelopeDeEvento
    .extend({
      origem: z.string().min(1).max(120),
      dados: z.record(z.string(), z.unknown()),
    })
    .strict(),
};

/**
 * `openclaw-proxy` — era a única das 89 edges sem schema nenhum: `action` e
 * `payload` saíam de `req.json()` por cast manual
 * (`openclaw-proxy/index.ts:100-101`) e `payload.agent_id` / `payload.instance_name`
 * eram interpolados direto no caminho da chamada ao upstream (:168, :169, :176).
 *
 * `action` passa a ser enum fechado — a mesma lista do mapa `endpoints` — e os
 * dois campos interpolados ganham formato: uuid e slug. A v1 mantém `payload`
 * aberto (o upstream recebe o resto como está hoje); a v2 fecha a porta a campo
 * desconhecido no nível de cima.
 */
export const OPENCLAW_PROXY_ACTIONS = [
  'health',
  'chat',
  'agents',
  'agent.create',
  'agent.update',
  'agent.delete',
  'agent.publish',
  'skills',
  'skill.deploy',
  'whatsapp.pair',
  'whatsapp.status',
  'whatsapp.send',
] as const;

/** Nome de instância vai para o caminho da URL: só slug. */
const NOME_DE_INSTANCIA = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

const payloadDoProxy = z
  .object({
    agent_id: z.string().uuid().optional(),
    instance_name: z.string().regex(NOME_DE_INSTANCIA).optional(),
  })
  .passthrough();

/** Ações cujo caminho interpola um campo do payload: ele passa a ser exigido. */
const exigeCampoDoCaminho = (dados: {
  action: string;
  payload?: { agent_id?: string; instance_name?: string };
}): boolean => {
  if (dados.action === 'agent.update' || dados.action === 'agent.delete') {
    return typeof dados.payload?.agent_id === 'string';
  }
  if (dados.action === 'whatsapp.status') {
    return typeof dados.payload?.instance_name === 'string';
  }
  return true;
};

const MENSAGEM_DO_CAMINHO =
  'payload.agent_id (agent.update/agent.delete) ou payload.instance_name (whatsapp.status) é obrigatório para esta action';

export const OpenclawProxyContracts = {
  v1: z
    .object({
      action: z.enum(OPENCLAW_PROXY_ACTIONS),
      payload: payloadDoProxy.optional(),
    })
    .passthrough()
    .refine(exigeCampoDoCaminho, { message: MENSAGEM_DO_CAMINHO, path: ['payload'] }),
  v2: z
    .object({
      action: z.enum(OPENCLAW_PROXY_ACTIONS),
      payload: payloadDoProxy.optional(),
    })
    .strict()
    .refine(exigeCampoDoCaminho, { message: MENSAGEM_DO_CAMINHO, path: ['payload'] }),
};
