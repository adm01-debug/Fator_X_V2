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
    /**
     * Etapa 056 do plano de IA: a mesma chave devolve o mesmo resultado, sem cobrar de novo.
     * A chave é do chamador; o gateway a escopa por usuário para uma chave de um
     * inquilino não devolver resposta de outro.
     */
    idempotency_key: z.string().min(8).max(200).optional(),
    /**
     * Etapa 032: guardar a resposta de pergunta repetida. `false` quando a resposta não
     * pode ser reaproveitada (dado sensível, temperatura alta, conversa com histórico).
     * `true` força o reaproveitamento; ausente decide pela heurística conservadora.
     */
    cache: z.boolean().optional(),
    /** Opção por agente (D115): mascara CPF/telefone/e-mail. Segredo e cartão são sempre barrados. */
    mascarar_pii: z.boolean().optional(),
    /** Etapa 037: só encolhe o teto do tipo da chamada; nunca estica. */
    timeout_ms: z.number().int().positive().max(90_000).optional(),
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
 * `ia-carteira` — porta da carteira de tokens para os outros sistemas. `autorizar` antes de chamar a
 * IA; `consumir` depois, com a mesma `referencia` (repetir não cobra de novo). Ou se diz quem pediu
 * (`dp_colaborador_id` ou `email_corporativo`), ou se marca `rotina: true`.
 */
const TOKENS = z.number().int().min(0).max(100_000_000);
export const IaCarteiraContracts = {
  v1: z
    .object({
      acao: z.enum(['autorizar', 'consumir']),
      sistema: z.string().regex(/^[a-z0-9_]{2,40}$/),
      funcao: z.string().trim().min(1).max(80),
      dp_colaborador_id: z.string().min(1).max(80).optional(),
      email_corporativo: z.string().email().max(200).optional(),
      rotina: z.boolean().optional(),
      referencia: z.string().trim().min(8).max(120),
      tokens_entrada: TOKENS.optional(),
      tokens_saida: TOKENS.optional(),
      modelo: z.string().min(1).max(120).optional(),
    })
    .strict()
    .superRefine((p, ctx) => {
      const pessoa = Boolean(p.dp_colaborador_id || p.email_corporativo);
      if (pessoa === Boolean(p.rotina)) {
        ctx.addIssue({
          code: 'custom',
          path: ['dp_colaborador_id'],
          message: 'Informe quem pediu ou marque rotina, nunca os dois',
        });
      }
      if (p.acao === 'consumir') {
        for (const campo of ['tokens_entrada', 'tokens_saida', 'modelo'] as const) {
          if (p[campo] === undefined) {
            ctx.addIssue({ code: 'custom', path: [campo], message: 'Obrigatório em consumir' });
          }
        }
      }
    }),
};

/**
 * `eventos-inbox` — envelope da malha de eventos do kit promo-tarefas
 * (`_shared/promo-tarefas/eventos.ts`, `lerEnvelope`).
 *
 * O v1 reproduz campo a campo a checagem manual de `origin/main`, INCLUSIVE onde
 * ela era frouxa, porque é contrato de compatibilidade: quem é aceito hoje não
 * pode passar a ser recusado. Uma primeira versão deste contrato apertava seis
 * pontos de uma vez — `evento_id` por `z.string().uuid()` (que recusa UUID fora
 * das variantes RFC, aceito pela regex antiga), `tipo` com teto de 120,
 * `versao`/`origem` tipados (a checagem antiga COERGIA: número ou 1, string ou
 * null) e `ids`/`dados` sem `nullable` (`corpo.ids ?? {}` aceitava null). Quem
 * lê o envelope (`lerEnvelope`) já faz essa coerção, então apertar aqui só
 * recusaria evento que entra. O aperto é o v2.
 */
const TIPO_DE_EVENTO = /^[a-z0-9_]+(\.[a-z0-9_]+)+$/;
const NOME_DE_ID = /^[a-z][a-z0-9]*(_[a-z0-9]+)*_id$/;
/** A mesma de `promo-tarefas/http.ts:11`: hex puro, sem travar variante RFC. */
const UUID_DO_ENVELOPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const envelopeDeEvento = z.object({
  evento_id: z.string().regex(UUID_DO_ENVELOPE),
  tipo: z.string().min(1).regex(TIPO_DE_EVENTO),
  // `unknown`: a checagem antiga aceitava qualquer coisa e coagia para 1 / null.
  versao: z.unknown().optional(),
  origem: z.unknown().optional(),
  ocorrido_em: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: 'Invalid date' })
    .nullable()
    .optional(),
  ids: z.record(z.string().regex(NOME_DE_ID), z.string()).nullish(),
  dados: z.record(z.string(), z.unknown()).nullish(),
});

export const EventosInboxContracts = {
  v1: envelopeDeEvento.passthrough(),
  /**
   * Estrito: tipos de verdade em `versao` e `origem`, teto em `tipo`, `origem` e
   * `dados` obrigatórios, `ids`/`dados` não aceitam null e nada extra passa.
   */
  v2: envelopeDeEvento
    .extend({
      tipo: z.string().min(1).max(120).regex(TIPO_DE_EVENTO),
      versao: z.number().int().min(1).optional(),
      origem: z.string().min(1).max(120),
      ids: z.record(z.string().regex(NOME_DE_ID), z.string()).optional(),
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

// ---------------------------------------------------------------------------
// Onda 2: contratos das 49 edges que ainda respondiam formato proprio em payload
// invalido. v1 reproduz, campo a campo, o schema inline que cada uma usava; v2 e a
// versao estrita. Nenhuma edge ficou sem schema.
// ---------------------------------------------------------------------------

// ----- G1 -----
/**
 * a2a-server — tarefa A2A (`POST /tasks/send`): uma mensagem com partes de texto/dado.
 * v1 reproduz exatamente o schema inline que a edge usa hoje
 * (`supabase/functions/a2a-server/index.ts:22`), inclusive o `.passthrough()` — o handler
 * lê `skill_id`, `agent_id` e `session_id`, que o schema nunca declarou;
 * v2 é a versão estrita (declara esses três como uuid, fecha com `.strict()` e exige no
 * schema a parte de texto que o handler hoje cobra à mão com 400 `Mensagem com parte
 * texto obrigatória`).
 */
export const A2AServerContracts = {
  v1: z
    .object({
      message: z.object({
        role: z.enum(['user', 'agent']).optional(),
        parts: z
          .array(
            z.object({
              type: z.enum(['text', 'data']),
              text: z.string().max(50_000).optional(),
              data: z.record(z.string(), z.unknown()).optional(),
            }),
          )
          .min(1)
          .max(50),
      }),
      id: z.string().max(200).optional(),
      agentId: z.string().uuid().optional(),
    })
    .passthrough(),
  v2: z
    .object({
      message: z.object({
        role: z.enum(['user', 'agent']).optional(),
        parts: z
          .array(
            z.object({
              type: z.enum(['text', 'data']),
              text: z.string().min(1).max(50_000).optional(),
              data: z.record(z.string(), z.unknown()).optional(),
            }),
          )
          .min(1)
          .max(50),
      }),
      id: z.string().max(200).optional(),
      agentId: z.string().uuid().optional(),
      agent_id: z.string().uuid().optional(),
      skill_id: z.string().uuid().optional(),
      session_id: z.string().uuid().optional(),
    })
    .strict()
    .refine((dados) => dados.message.parts.some((p) => p.type === 'text' && !!p.text), {
      message: 'message.parts precisa de ao menos uma parte type=text com texto',
      path: ['message', 'parts'],
    }),
};

/**
 * agent-conversational-builder — histórico de chat do construtor de agentes + estado atual.
 * v1 reproduz exatamente o schema inline que a edge usa hoje
 * (`supabase/functions/agent-conversational-builder/index.ts:23`), com os dois
 * `.passthrough()` e o `content` opcional que aceita string, array de objetos ou null;
 * v2 é a versão estrita (`content` vira string obrigatória com teto, mensagem e corpo
 * fecham com `.strict()`).
 */
export const AgentConversationalBuilderContracts = {
  v1: z
    .object({
      messages: z
        .array(
          z
            .object({
              role: z.enum(['system', 'user', 'assistant', 'tool']),
              content: z
                .union([z.string(), z.array(z.record(z.string(), z.unknown())), z.null()])
                .optional(),
            })
            .passthrough(),
        )
        .min(1)
        .max(100),
      currentAgent: z.record(z.string(), z.unknown()).nullable().optional(),
    })
    .passthrough(),
  v2: z
    .object({
      messages: z
        .array(
          z
            .object({
              role: z.enum(['system', 'user', 'assistant', 'tool']),
              content: z.string().min(1).max(100_000),
            })
            .strict(),
        )
        .min(1)
        .max(100),
      currentAgent: z.record(z.string(), z.unknown()).nullable().optional(),
    })
    .strict(),
};

/**
 * agent-eval-runner — dispara uma suíte de avaliação de um dataset contra um agente.
 * v1 reproduz exatamente o schema inline que a edge usa hoje
 * (`supabase/functions/agent-eval-runner/index.ts:26`), inclusive o `.passthrough()`:
 * o handler exige `dataset_id` e `agent_id` (`index.ts:177`), mas o schema só declarava
 * `agent_id` como opcional e nunca declarou `dataset_id` — ele entrava pelo passthrough
 * e caía num `throw` genérico;
 * v2 é a versão estrita (`dataset_id` e `agent_id` obrigatórios em uuid, `.strict()`).
 */
export const AgentEvalRunnerContracts = {
  v1: z
    .object({
      agent_id: z.string().uuid().optional(),
      workspace_id: z.string().uuid().optional(),
      eval_set_id: z.string().uuid().optional(),
      test_cases: z.array(z.record(z.string(), z.unknown())).max(200).optional(),
    })
    .passthrough(),
  v2: z
    .object({
      dataset_id: z.string().uuid(),
      agent_id: z.string().uuid(),
      workspace_id: z.string().uuid().optional(),
      eval_set_id: z.string().uuid().optional(),
      test_cases: z.array(z.record(z.string(), z.unknown())).max(200).optional(),
    })
    .strict(),
};

/**
 * agent-invoke — porta única de invocação de agente por sistema de origem (ESPEC §6).
 * v1 reproduz exatamente o schema que a edge usa hoje, movido de
 * `supabase/functions/agent-invoke/contrato.ts:25` (que segue exportando `SCHEMA` para os
 * testes puros) — já era `.strict()`;
 * v2 é a versão estrita (acrescenta teto de 50 chaves no bloco `contexto`, que hoje só é
 * limitado depois, pelo tamanho do JSON serializado).
 */
export const AgentInvokeContracts = {
  v1: z
    .object({
      agente: z.string().min(1).max(120),
      colaborador: z.string().email().max(200),
      sistema_origem: z
        .string()
        .min(2)
        .max(64)
        .regex(/^[a-z0-9][a-z0-9._-]*$/, 'sistema_origem deve ser um slug (ex.: zapp-web)'),
      contexto: z
        .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
        .optional(),
      mensagem: z.string().min(1).max(4000),
    })
    .strict(),
  v2: z
    .object({
      agente: z.string().min(1).max(120),
      colaborador: z.string().email().max(200),
      sistema_origem: z
        .string()
        .min(2)
        .max(64)
        .regex(/^[a-z0-9][a-z0-9._-]*$/, 'sistema_origem deve ser um slug (ex.: zapp-web)'),
      contexto: z
        .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
        .refine((ctx) => Object.keys(ctx).length <= 50, {
          message: 'contexto aceita no máximo 50 chaves',
        })
        .optional(),
      mensagem: z.string().min(1).max(4000),
    })
    .strict(),
};

/**
 * automation-pipeline — executa uma regra de automação (módulo #16) com payload de gatilho.
 * v1 reproduz exatamente o schema inline que a edge usa hoje
 * (`supabase/functions/automation-pipeline/index.ts:18`), um `z.object` sem `.strict()`
 * (chave desconhecida é descartada, não recusada);
 * v2 é a versão estrita (`.strict()`: chave desconhecida vira 422).
 */
export const AutomationPipelineContracts = {
  v1: z.object({
    rule_id: z.string().uuid(),
    payload: z.record(z.string(), z.unknown()).optional(),
  }),
  v2: z
    .object({
      rule_id: z.string().uuid(),
      payload: z.record(z.string(), z.unknown()).optional(),
    })
    .strict(),
};

/**
 * browser-agent-run — abre uma sessão de agente de navegador com objetivo e URL inicial.
 * v1 reproduz exatamente o schema inline que a edge usa hoje
 * (`supabase/functions/browser-agent-run/index.ts:18`), inclusive `max_steps` com
 * `.default(10)` e `start_url` aceitando qualquer esquema de URL;
 * v2 é a versão estrita (`start_url` limitada a http/https — um agente de navegador não
 * deve receber `file:`, `data:` ou `javascript:` — e `.strict()` no corpo).
 */
export const BrowserAgentRunContracts = {
  v1: z.object({
    goal: z.string().min(3).max(2000),
    start_url: z.string().url(),
    agent_id: z.string().uuid().optional(),
    workspace_id: z.string().uuid().optional(),
    max_steps: z.number().int().min(1).max(25).default(10),
  }),
  v2: z
    .object({
      goal: z.string().min(3).max(2000),
      start_url: z
        .string()
        .url()
        .refine((valor) => /^https?:\/\//i.test(valor), {
          message: 'start_url precisa usar http ou https',
        }),
      agent_id: z.string().uuid().optional(),
      workspace_id: z.string().uuid().optional(),
      max_steps: z.number().int().min(1).max(25).default(10),
    })
    .strict(),
};

/**
 * browser-session-cancel — cancela uma sessão de agente de navegador em execução.
 * v1 reproduz exatamente o schema inline que a edge usa hoje
 * (`supabase/functions/browser-session-cancel/index.ts:13`), um `z.object` sem `.strict()`;
 * v2 é a versão estrita (`.strict()`: chave desconhecida vira 422).
 */
export const BrowserSessionCancelContracts = {
  v1: z.object({ session_id: z.string().uuid() }),
  v2: z.object({ session_id: z.string().uuid() }).strict(),
};

// ----- G2 -----
/**
 * `cerebro-query` — pergunta em linguagem natural ao Cérebro, com filtro
 * opcional de notebook e de fontes.
 * v1 reproduz exatamente o schema inline que a edge usava
 * (`cerebro-query/index.ts:19-26`), inclusive o `.passthrough()`, o `trim()` e o
 * `nullable()` de `notebook_id` — o front manda `notebook_id: null` quando não há
 * notebook selecionado;
 * v2 é a versão estrita (`.strict()`: nada de campo desconhecido vindo do front).
 */
export const CerebroQueryContracts = {
  v1: z
    .object({
      query: z.string().trim().min(2).max(10000),
      stream: z.boolean().optional(),
      notebook_id: z.string().uuid().nullable().optional(),
      source_ids: z.array(z.string().uuid()).max(50).optional(),
    })
    .passthrough(),
  v2: z
    .object({
      query: z.string().trim().min(2).max(10000),
      stream: z.boolean().optional(),
      notebook_id: z.string().uuid().nullable().optional(),
      source_ids: z.array(z.string().uuid()).max(50).optional(),
    })
    .strict(),
};

/**
 * `code-interpreter-execute` — executa código em sandbox (deno real;
 * python/node simulados por LLM).
 * v1 reproduz exatamente o schema inline que a edge usava
 * (`code-interpreter-execute/index.ts:18-25`), com `.passthrough()` porque o
 * handler lê `stream` e `workspace_id` pelo cast `ExecuteBody`, que não estavam
 * no schema;
 * v2 é a versão estrita: declara `stream` e `workspace_id` (os únicos extras que
 * o handler usa), exige `workspace_id` em formato uuid e fecha a porta a campo
 * desconhecido com `.strict()`.
 */
export const CodeInterpreterExecuteContracts = {
  v1: z
    .object({
      runtime: z.enum(['python', 'node', 'deno']),
      code: z.string().min(1).max(200_000),
      timeout_ms: z.number().int().min(100).max(300_000).optional(),
      session_id: z.string().max(200).optional(),
    })
    .passthrough(),
  v2: z
    .object({
      runtime: z.enum(['python', 'node', 'deno']),
      code: z.string().min(1).max(200_000),
      timeout_ms: z.number().int().min(100).max(300_000).optional(),
      session_id: z.string().min(1).max(200).optional(),
      stream: z.boolean().optional(),
      workspace_id: z.string().uuid().optional(),
    })
    .strict(),
};

/**
 * `computer-use-execute` — abre a sessão SSE de uso de computador; o corpo só
 * descreve o objetivo e o modelo (o handler hoje valida e não consome nenhum
 * dos dois).
 * v1 reproduz exatamente o schema inline que a edge usava
 * (`computer-use-execute/index.ts:15-20`): os dois campos opcionais e
 * `.passthrough()`, ou seja, qualquer objeto passa;
 * v2 é a versão estrita (`.strict()` e `min(1)` nos dois campos: string vazia
 * deixa de passar).
 */
export const ComputerUseExecuteContracts = {
  v1: z
    .object({
      goal: z.string().max(4000).optional(),
      model: z.string().max(120).optional(),
    })
    .passthrough(),
  v2: z
    .object({
      goal: z.string().min(1).max(4000).optional(),
      model: z.string().min(1).max(120).optional(),
    })
    .strict(),
};

/**
 * `crm-event-dispatch` — evento de negócio do CRM nativo que resolve a rota em
 * `agent_routing_config`.
 * v1 reproduz exatamente o schema inline que a edge usava
 * (`crm-event-dispatch/index.ts:43-59`), com os mesmos dois enums e
 * `entity_id`/`dedupe_key`/`payload` opcionais;
 * v2 é a versão estrita (`.strict()` e `dedupe_key` com `min(1)`, porque
 * string vazia virava chave de idempotência inútil).
 */
export const CrmEventDispatchContracts = {
  v1: z.object({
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
  }),
  v2: z
    .object({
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
      dedupe_key: z.string().min(1).max(200).optional(),
      payload: z.record(z.string(), z.unknown()).optional(),
    })
    .strict(),
};

/**
 * `datahub-mcp-server` — envelope JSON-RPC 2.0 do servidor MCP do DataHub.
 * v1 reproduz exatamente o schema inline que a edge usava
 * (`datahub-mcp-server/index.ts:21-26`), inclusive `id` aceitando `null`
 * (notificação JSON-RPC) e `params` opcional;
 * v2 é a versão estrita (`.strict()`, `id` sem `null` e limitado, `params` como
 * objeto conhecido do protocolo).
 */
export const DatahubMcpServerContracts = {
  v1: z.object({
    jsonrpc: z.literal('2.0'),
    id: z.union([z.string(), z.number(), z.null()]).optional(),
    method: z.string().min(1).max(200),
    params: z.record(z.string(), z.unknown()).optional(),
  }),
  v2: z
    .object({
      jsonrpc: z.literal('2.0'),
      id: z.union([z.string().min(1).max(200), z.number().int()]).optional(),
      method: z.string().min(1).max(200),
      params: z.record(z.string(), z.unknown()).optional(),
    })
    .strict(),
};

/**
 * `datahub-query` — porta única de leitura/escrita do DataHub: `action` escolhe
 * a operação e os demais campos são os argumentos dela.
 * v1 reproduz exatamente o schema inline que a edge usava
 * (`datahub-query/index.ts:16-51`): `action` como enum OU string livre de até 80
 * caracteres (há ações fora do enum — `read_config`, `health_check`, `update`,
 * `insert`, `delete`), os mesmos `z.coerce.number()` de paginação e
 * `.passthrough()`, de que o handler depende para ler `connection`
 * (`datahub-query/index.ts:1340`) e `project_ref` (`:1414`);
 * v2 é a versão estrita: declara esses dois extras, fecha com `.strict()` e põe
 * teto em paginação, filtros e strings que a v1 deixava sem limite.
 */
export const DatahubQueryContracts = {
  v1: z
    .object({
      action: z
        .enum([
          'test_connections',
          'list_entities',
          'query',
          'list_columns',
          'count',
          'search',
          'fetch',
          'fetch_related',
          'get_stats',
          'custom_query',
          'schema',
        ])
        .or(z.string().min(1).max(80)),
      streaming: z.boolean().optional(),
      entity: z.string().optional(),
      search: z.string().optional(),
      page: z.coerce.number().int().nonnegative().optional(),
      page_size: z.coerce.number().int().positive().optional(),
      record_id: z.union([z.string(), z.number()]).optional(),
      record_ids: z.array(z.union([z.string(), z.number()])).optional(),
      sort_column: z.string().optional(),
      sort_direction: z.enum(['asc', 'desc']).optional(),
      filters: z.array(z.record(z.string(), z.unknown())).optional(),
      exclude_id: z.union([z.string(), z.number()]).optional(),
      field: z.string().optional(),
      value: z.unknown().optional(),
      data: z.unknown().optional(),
      question: z.string().optional(),
      connection_id: z.string().optional(),
      max_rows: z.coerce.number().int().positive().optional(),
      chaves: z.array(z.string().min(1).max(120)).max(60).optional(),
      // Aba Query (execute_sql), aba Identity e aba Sync: campos que o front já envia.
      sql: z.string().min(1).max(20000).optional(),
      project_ref: z.string().min(1).max(64).optional(),
      query: z.string().min(1).max(200).optional(),
      query_type: z.enum(['auto', 'cnpj', 'cpf', 'email', 'phone', 'name']).optional(),
      source_db: z.string().min(1).max(80).optional(),
      source_table: z.string().min(1).max(80).optional(),
      enabled: z.boolean().optional(),
    })
    .passthrough(),
  v2: z
    .object({
      action: z.string().min(1).max(80),
      streaming: z.boolean().optional(),
      entity: z.string().min(1).max(120).optional(),
      search: z.string().max(500).optional(),
      page: z.coerce.number().int().nonnegative().max(100_000).optional(),
      page_size: z.coerce.number().int().positive().max(1000).optional(),
      record_id: z.union([z.string().min(1).max(200), z.number()]).optional(),
      record_ids: z
        .array(z.union([z.string().min(1).max(200), z.number()]))
        .max(500)
        .optional(),
      sort_column: z.string().min(1).max(120).optional(),
      sort_direction: z.enum(['asc', 'desc']).optional(),
      filters: z.array(z.record(z.string(), z.unknown())).max(50).optional(),
      exclude_id: z.union([z.string().min(1).max(200), z.number()]).optional(),
      field: z.string().min(1).max(120).optional(),
      value: z.unknown().optional(),
      data: z.unknown().optional(),
      question: z.string().min(1).max(4000).optional(),
      connection_id: z.string().min(1).max(120).optional(),
      connection: z.string().min(1).max(120).optional(),
      project_ref: z.string().min(1).max(120).optional(),
      max_rows: z.coerce.number().int().positive().max(10_000).optional(),
      chaves: z.array(z.string().min(1).max(120)).max(60).optional(),
      sql: z.string().min(1).max(20000).optional(),
      query: z.string().min(1).max(200).optional(),
      query_type: z.enum(['auto', 'cnpj', 'cpf', 'email', 'phone', 'name']).optional(),
      source_db: z.string().min(1).max(80).optional(),
      source_table: z.string().min(1).max(80).optional(),
      enabled: z.boolean().optional(),
    })
    .strict(),
};

/**
 * `dr-orchestrator` — dispara o drill de disaster recovery de um `dr_drills`.
 * v1 reproduz exatamente o schema inline que a edge usava
 * (`dr-orchestrator/index.ts:13-15`): só `drill_id` em uuid, obrigatório;
 * v2 é a versão estrita — a v1 já era estreita, então muda só o `.strict()`,
 * que recusa campo desconhecido.
 */
export const DrOrchestratorContracts = {
  v1: z.object({
    drill_id: z.string().uuid(),
  }),
  v2: z
    .object({
      drill_id: z.string().uuid(),
    })
    .strict(),
};

// ----- G3 -----
/**
 * `eval-judge` — dispara o juiz LLM sobre os casos de teste de um agente.
 * v1 reproduz exatamente o `bodySchema` inline que a edge usava
 * (`eval-judge/index.ts:32-45`), inclusive `test_cases[].expected_output`
 * `.optional().nullable()` e o `.default('pointwise')` de `mode`;
 * v2 é a versão estrita (nada de campo desconhecido, `id` do caso em uuid,
 * teto de tamanho em `input`/`expected_output` e teto de 100 casos por chamada).
 */
export const EvalJudgeContracts = {
  v1: z.object({
    evaluation_run_id: z.string().uuid().optional(),
    agent_id: z.string().uuid(),
    test_cases: z
      .array(
        z.object({
          id: z.string().optional(),
          input: z.string().min(1),
          expected_output: z.string().optional().nullable(),
        }),
      )
      .optional(),
    dataset_id: z.string().uuid().optional(),
    judge_model: z.string().max(100).optional(),
    mode: z
      .enum(['pointwise', 'pairwise', 'faithfulness', 'reward'])
      .optional()
      .default('pointwise'),
  }),
  v2: z
    .object({
      evaluation_run_id: z.string().uuid().optional(),
      agent_id: z.string().uuid(),
      test_cases: z
        .array(
          z
            .object({
              id: z.string().uuid().optional(),
              input: z.string().min(1).max(20000),
              expected_output: z.string().max(20000).nullable().optional(),
            })
            .strict(),
        )
        .min(1)
        .max(100)
        .optional(),
      dataset_id: z.string().uuid().optional(),
      judge_model: z.string().min(1).max(100).optional(),
      mode: z
        .enum(['pointwise', 'pairwise', 'faithfulness', 'reward'])
        .optional()
        .default('pointwise'),
    })
    .strict(),
};

/**
 * `geo-code` — geocodificação direta/reversa de endereço e coordenada.
 * v1 reproduz exatamente o `SCHEMA` inline da edge (`geo-code/index.ts:40-48`),
 * que já era `.strict()`; v2 acrescenta a coerência por `action` que hoje é
 * checada à mão depois da validação (`geo-code/index.ts:137-148`): `geocode`
 * exige `address`, `reverse` exige `latitude` e `longitude`.
 */
export const GeoCodeContracts = {
  v1: z
    .object({
      action: z.enum(['geocode', 'reverse', 'health']),
      address: z.string().min(3).max(300).optional(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
      workspace_id: z.string().uuid().optional(),
    })
    .strict(),
  v2: z
    .object({
      action: z.enum(['geocode', 'reverse', 'health']),
      address: z.string().min(3).max(300).optional(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
      workspace_id: z.string().uuid().optional(),
    })
    .strict()
    .refine((dados) => (dados.action !== 'geocode' ? true : typeof dados.address === 'string'), {
      message: 'address é obrigatório para action=geocode',
      path: ['address'],
    })
    .refine(
      (dados) =>
        dados.action !== 'reverse'
          ? true
          : typeof dados.latitude === 'number' && typeof dados.longitude === 'number',
      {
        message: 'latitude e longitude são obrigatórios para action=reverse',
        path: ['latitude'],
      },
    ),
};

/**
 * `global-search` — busca híbrida (ILIKE + re-rank semântico) da barra de busca.
 * v1 reproduz exatamente o `InputSchema` inline (`global-search/index.ts:32-36`),
 * inclusive os `.default()` de `query` e `limit` — por isso `{}` continua válido e
 * cai no modo `empty` do handler; v2 é a versão estrita (`query` obrigatória com
 * os 2 caracteres que o handler já exige e nada de campo desconhecido).
 */
export const GlobalSearchContracts = {
  v1: z.object({
    query: z.string().max(500).default(''),
    limit: z.number().int().min(1).max(20).default(8),
    semantic: z.boolean().optional(),
  }),
  v2: z
    .object({
      query: z.string().min(2).max(500),
      limit: z.number().int().min(1).max(20).default(8),
      semantic: z.boolean().optional(),
    })
    .strict(),
};

/**
 * `graph-execute` — executa um grafo multi-agente a partir de uma entrada de texto.
 * v1 reproduz exatamente o `InputSchema` inline (`graph-execute/index.ts:29-32`);
 * v2 é a versão estrita (recusa campo desconhecido).
 */
export const GraphExecuteContracts = {
  v1: z.object({
    graph_id: z.string().uuid(),
    input: z.string().min(1).max(20000),
  }),
  v2: z
    .object({
      graph_id: z.string().uuid(),
      input: z.string().min(1).max(20000),
    })
    .strict(),
};

/**
 * `hf-autotrain` — ações de fine-tuning no Hugging Face (dataset, treino, status).
 * v1 reproduz exatamente o `ActionSchema` inline (`hf-autotrain/index.ts:13-32`),
 * campo a campo, inclusive os dois objetos aninhados opcionais;
 * v2 é a versão estrita: `.strict()` no nível de cima e nos aninhados, e formato
 * nos dois campos que entram em caminho de URL do upstream — `job_id` como
 * `owner/repo` (`hf-autotrain/index.ts:187`) e `repo_name` como slug (:144).
 */
export const HfAutotrainContracts = {
  v1: z.object({
    action: z.enum([
      'prepare_dataset',
      'start_training',
      'check_status',
      'list_models',
      'export_traces',
      'prepare_dpo_dataset',
      'generate_trl_config',
      'list_jobs',
    ]),
    agent_id: z.string().uuid().optional(),
    dataset_config: z
      .object({
        source: z.enum(['traces', 'test_cases', 'custom']).optional(),
        max_samples: z.number().int().min(10).max(10000).optional(),
        task_type: z
          .enum(['text-classification', 'text-generation', 'embedding', 'reranking'])
          .optional(),
      })
      .optional(),
    training_config: z
      .object({
        base_model: z.string().max(200).optional(),
        task: z.enum(['text-classification', 'text-generation', 'embedding']).optional(),
        epochs: z.number().int().min(1).max(20).optional(),
        learning_rate: z.number().min(0.000001).max(0.01).optional(),
        repo_name: z.string().max(100).optional(),
        method: z.enum(['lora', 'qlora', 'full']).optional(),
        lora_rank: z.number().int().min(4).max(128).optional(),
      })
      .optional(),
    job_id: z.string().max(100).optional(),
    limit: z.number().int().min(1).max(50).optional(),
  }),
  v2: z
    .object({
      action: z.enum([
        'prepare_dataset',
        'start_training',
        'check_status',
        'list_models',
        'export_traces',
        'prepare_dpo_dataset',
        'generate_trl_config',
        'list_jobs',
      ]),
      agent_id: z.string().uuid().optional(),
      dataset_config: z
        .object({
          source: z.enum(['traces', 'test_cases', 'custom']).optional(),
          max_samples: z.number().int().min(10).max(10000).optional(),
          task_type: z
            .enum(['text-classification', 'text-generation', 'embedding', 'reranking'])
            .optional(),
        })
        .strict()
        .optional(),
      training_config: z
        .object({
          base_model: z.string().min(1).max(200).optional(),
          task: z.enum(['text-classification', 'text-generation', 'embedding']).optional(),
          epochs: z.number().int().min(1).max(20).optional(),
          learning_rate: z.number().min(0.000001).max(0.01).optional(),
          repo_name: z
            .string()
            .min(1)
            .max(100)
            .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/)
            .optional(),
          method: z.enum(['lora', 'qlora', 'full']).optional(),
          lora_rank: z.number().int().min(4).max(128).optional(),
        })
        .strict()
        .optional(),
      job_id: z
        .string()
        .max(100)
        .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/)
        .optional(),
      limit: z.number().int().min(1).max(50).optional(),
    })
    .strict(),
};

/**
 * `incident-orchestrator` — executa as ações de um playbook de incidente.
 * v1 reproduz exatamente o `InputSchema` inline (`incident-orchestrator/index.ts:21-25`);
 * v2 é a versão estrita (`triggered_by` não-vazio e nada de campo desconhecido).
 */
export const IncidentOrchestratorContracts = {
  v1: z.object({
    playbook_id: z.string().uuid(),
    trigger_event: z.record(z.string(), z.unknown()).optional(),
    triggered_by: z.string().max(120).optional(),
  }),
  v2: z
    .object({
      playbook_id: z.string().uuid(),
      trigger_event: z.record(z.string(), z.unknown()).optional(),
      triggered_by: z.string().min(1).max(120).optional(),
    })
    .strict(),
};

/**
 * `kb-analyze-gaps` — analisa lacunas de uma base de conhecimento.
 * v1 reproduz exatamente o `InputSchema` inline (`kb-analyze-gaps/index.ts:13-15`);
 * v2 é a versão estrita (recusa campo desconhecido).
 */
export const KbAnalyzeGapsContracts = {
  v1: z.object({
    knowledge_base_id: z.string().uuid(),
  }),
  v2: z
    .object({
      knowledge_base_id: z.string().uuid(),
    })
    .strict(),
};

// ----- G4 -----
/**
 * `kb-translate-article` — recebe o artigo e o idioma-alvo da tradução com cache.
 * v1 reproduz exatamente o schema inline que a edge usa hoje
 * (`kb-translate-article/index.ts:16-19`); v2 é a versão estrita (fecha a porta a
 * campo desconhecido e exige `target_language` em BCP-47 curto, `pt`/`pt-BR`,
 * em vez de qualquer string de 2 a 10 caracteres).
 */
export const KbTranslateArticleContracts = {
  v1: z.object({
    article_id: z.string().uuid(),
    target_language: z.string().min(2).max(10),
  }),
  v2: z
    .object({
      article_id: z.string().uuid(),
      target_language: z
        .string()
        .min(2)
        .max(10)
        .regex(/^[a-z]{2}(-[A-Z]{2})?$/, 'use o formato `pt` ou `pt-BR`'),
    })
    .strict(),
};

/**
 * `memory-tools` — despacha uma das 5 ferramentas de memória do agente.
 * v1 reproduz exatamente o `bodySchema` inline que a edge usa hoje
 * (`memory-tools/index.ts:51-55`), inclusive `params` como registro livre: os
 * schemas por ferramenta (`saveParams`, `searchParams`, ...) continuam rodando
 * dentro do handler, depois deste contrato. v2 é a versão estrita (sem campo
 * desconhecido no topo).
 */
export const MemoryToolsContracts = {
  v1: z.object({
    tool: z.enum([
      'memory_save',
      'memory_search',
      'memory_update',
      'memory_forget',
      'memory_compact',
    ]),
    params: z.record(z.string(), z.unknown()),
    agent_id: z.string().uuid().optional(),
  }),
  v2: z
    .object({
      tool: z.enum([
        'memory_save',
        'memory_search',
        'memory_update',
        'memory_forget',
        'memory_compact',
      ]),
      params: z.record(z.string(), z.unknown()),
      agent_id: z.string().uuid().optional(),
    })
    .strict(),
};

/**
 * `notebook-podcast-generate` — gera o podcast de um notebook do Super Cérebro.
 * v1 reproduz exatamente o `BodySchema` inline que a edge usa hoje
 * (`notebook-podcast-generate/index.ts:50-54`), com os mesmos `.default()`;
 * v2 é a versão estrita (`voice` passa a ser o enum das vozes que o TTS da
 * OpenAI aceita de fato, em vez de qualquer string de até 40 caracteres, e
 * nenhum campo desconhecido entra).
 */
export const NotebookPodcastGenerateContracts = {
  v1: z.object({
    notebook_id: z.string().uuid(),
    voice: z.string().min(1).max(40).default('alloy'),
    force: z.boolean().default(false),
  }),
  v2: z
    .object({
      notebook_id: z.string().uuid(),
      voice: z.enum(['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer']).default('alloy'),
      force: z.boolean().default(false),
    })
    .strict(),
};

/**
 * `notification-sender` — envia uma notificação por canal (e-mail, WhatsApp,
 * Slack, in-app, webhook), direto ou por template.
 * v1 reproduz exatamente o `InputSchema` inline que a edge usa hoje
 * (`notification-sender/index.ts:14-29`), incluindo o `.refine()` de
 * "message ou template_id é obrigatório"; v2 é a versão estrita (sem campo
 * desconhecido, mesmo `.refine()` mantido).
 */
export const NotificationSenderContracts = {
  v1: z
    .object({
      channel: z.enum(['email', 'whatsapp', 'slack', 'in_app', 'webhook']),
      recipient: z.string().min(1).max(500),
      subject: z.string().max(500).optional(),
      message: z.string().max(20000).optional(),
      template_id: z.string().uuid().optional(),
      template_vars: z.record(z.string(), z.unknown()).optional(),
      priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
      metadata: z.record(z.string(), z.unknown()).optional(),
      max_retries: z.number().int().min(0).max(10).optional(),
      retry_count: z.number().int().min(0).max(10).optional(),
    })
    .superRefine((d, ctx) => {
      if (d.message || d.template_id) return;
      // Regra entre campos: a issue vai em CADA alternativa, para `fields[]` nomear
      // onde corrigir. Um `.refine` no objeto sai com caminho vazio e o envelope 422
      // entrega `(root)`, que não diz nada a quem chamou.
      for (const campo of ['message', 'template_id'] as const) {
        ctx.addIssue({
          code: 'custom',
          path: [campo],
          message: 'message ou template_id é obrigatório',
        });
      }
    }),
  v2: z
    .object({
      channel: z.enum(['email', 'whatsapp', 'slack', 'in_app', 'webhook']),
      recipient: z.string().min(1).max(500),
      subject: z.string().max(500).optional(),
      message: z.string().max(20000).optional(),
      template_id: z.string().uuid().optional(),
      template_vars: z.record(z.string(), z.unknown()).optional(),
      priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
      metadata: z.record(z.string(), z.unknown()).optional(),
      max_retries: z.number().int().min(0).max(10).optional(),
      retry_count: z.number().int().min(0).max(10).optional(),
    })
    .strict()
    .superRefine((d, ctx) => {
      if (d.message || d.template_id) return;
      // Regra entre campos: a issue vai em CADA alternativa, para `fields[]` nomear
      // onde corrigir. Um `.refine` no objeto sai com caminho vazio e o envelope 422
      // entrega `(root)`, que não diz nada a quem chamou.
      for (const campo of ['message', 'template_id'] as const) {
        ctx.addIssue({
          code: 'custom',
          path: [campo],
          message: 'message ou template_id é obrigatório',
        });
      }
    }),
};

/**
 * `oracle-council` — roda o conselho de IAs (2 a 10 membros) sobre uma pergunta.
 * v1 reproduz exatamente o `CouncilBodySchema` inline que a edge usa hoje
 * (`oracle-council/index.ts:15-27`), com os mesmos `.default()` e limites;
 * v2 é a versão estrita (teto de tamanho em `model`, `persona`,
 * `chairman_model` e `preset_id` — que é slug, não uuid: o front manda
 * `executive`, `deep-research` — e nenhum campo desconhecido).
 */
export const OracleCouncilContracts = {
  v1: z.object({
    query: z.string().trim().min(3).max(10_000),
    mode: z.enum(['council', 'researcher', 'validator', 'executor', 'advisor']).default('council'),
    members: z
      .array(z.object({ model: z.string().min(2), persona: z.string().optional() }))
      .min(2)
      .max(10),
    chairman_model: z.string().optional(),
    enable_peer_review: z.boolean().default(true),
    enable_thinking: z.boolean().default(false),
    preset_id: z.string().optional(),
    custom_guardrails: z.string().max(20_000).optional(),
  }),
  v2: z
    .object({
      query: z.string().trim().min(3).max(10_000),
      mode: z
        .enum(['council', 'researcher', 'validator', 'executor', 'advisor'])
        .default('council'),
      members: z
        .array(
          z
            .object({
              model: z.string().min(2).max(200),
              persona: z.string().max(2_000).optional(),
            })
            .strict(),
        )
        .min(2)
        .max(10),
      chairman_model: z.string().min(2).max(200).optional(),
      enable_peer_review: z.boolean().default(true),
      enable_thinking: z.boolean().default(false),
      preset_id: z.string().min(1).max(100).optional(),
      custom_guardrails: z.string().max(20_000).optional(),
    })
    .strict(),
};

/**
 * `pg-net-smoke-test` — diagnóstico de `pg_net`; o corpo é inteiro opcional
 * (a edge é chamada sem corpo e cai nos defaults `https://httpbin.org/post` e
 * 8000 ms).
 * v1 reproduz exatamente o `BodySchema` inline que a edge usa hoje
 * (`pg-net-smoke-test/index.ts:17-20`); v2 é a versão estrita (só URL https e
 * nenhum campo desconhecido).
 */
export const PgNetSmokeTestContracts = {
  v1: z.object({
    url: z.string().url().optional(),
    timeout_ms: z.number().int().min(500).max(30_000).optional(),
  }),
  v2: z
    .object({
      url: z.string().url().startsWith('https://', 'apenas https').optional(),
      timeout_ms: z.number().int().min(500).max(30_000).optional(),
    })
    .strict(),
};

/**
 * `product-mockup` — pipeline de foto de produto (mockup, upscale, inpaint,
 * segment) sobre Spaces da HuggingFace.
 * v1 reproduz exatamente o `MockupBodySchema` inline que a edge usa hoje
 * (`product-mockup/index.ts:15-19`): só `action` validado, o resto passa direto
 * (`.passthrough()`), porque cada action lê seus campos do corpo cru.
 * v2 é a versão estrita (`action` vira enum das 4 ações que o handler trata,
 * cada campo de imagem ganha teto de tamanho e campo desconhecido é recusado).
 */
export const ProductMockupContracts = {
  v1: z
    .object({
      action: z.string().min(1).max(80),
    })
    .passthrough(),
  v2: z
    .object({
      action: z.enum(['generate_mockup', 'upscale', 'inpaint', 'segment']),
      product_image_base64: z.string().min(1).max(14_000_000).optional(),
      logo_base64: z.string().min(1).max(14_000_000).optional(),
      image_base64: z.string().min(1).max(14_000_000).optional(),
      mask_base64: z.string().min(1).max(14_000_000).optional(),
      background_prompt: z.string().max(2_000).optional(),
      product_name: z.string().max(300).optional(),
      prompt: z.string().max(2_000).optional(),
      scale: z.number().int().min(2).max(4).optional(),
    })
    .strict(),
};

// ----- G5 -----
/**
 * `queue-worker` — drena uma fila; chamado pelo cron (`x-cron-secret`) e pelo botão
 * "processar agora" da tela de filas (`src/services/queueManagerService.ts:308`).
 * v1 reproduz exatamente o `BodySchema` inline que a edge usava
 * (`queue-worker/index.ts:16-20`): os três campos opcionais, logo `{}` passa — é o
 * que o cron manda (o handler fazia `req.json().catch(() => ({}))`).
 * v2 é a versão estrita (recusa campo desconhecido).
 */
export const QueueWorkerContracts = {
  v1: z.object({
    queue_id: z.string().uuid().optional(),
    worker_id: z.string().min(1).max(120).optional(),
    batch_size: z.number().int().min(1).max(20).optional(),
  }),
  v2: z
    .object({
      queue_id: z.string().uuid().optional(),
      worker_id: z.string().min(1).max(120).optional(),
      batch_size: z.number().int().min(1).max(20).optional(),
    })
    .strict(),
};

/**
 * `quick-agent-test` — uma chamada de LLM contra o gateway para o "testar antes de
 * salvar" do wizard.
 * v1 reproduz exatamente o `BodySchema` inline da edge
 * (`quick-agent-test/index.ts:15-33`), inclusive `model` com `.default('gpt-4o')`
 * (id amigável que `mapModel` ainda remapeia) e `skills` com no máximo 100 itens.
 * v2 é a versão estrita (sem campo desconhecido no corpo nem dentro de cada skill).
 */
export const QuickAgentTestContracts = {
  v1: z.object({
    system_prompt: z.string().min(10).max(20_000),
    user_message: z.string().min(1).max(4000),
    model: z.string().min(2).max(120).default('gpt-4o'),
    skills: z
      .array(
        z.object({
          id: z.string().max(64).optional(),
          name: z.string().min(1).max(200),
          description: z.string().max(1000).optional(),
          category: z.string().max(64).optional(),
        }),
      )
      .max(100)
      .optional(),
  }),
  v2: z
    .object({
      system_prompt: z.string().min(10).max(20_000),
      user_message: z.string().min(1).max(4000),
      model: z.string().min(2).max(120).default('gpt-4o'),
      skills: z
        .array(
          z
            .object({
              id: z.string().max(64).optional(),
              name: z.string().min(1).max(200),
              description: z.string().max(1000).optional(),
              category: z.string().max(64).optional(),
            })
            .strict(),
        )
        .max(100)
        .optional(),
    })
    .strict(),
};

/**
 * `rag-ingest` — recebe o texto de um documento e o fatia em chunks para embedding.
 * v1 reproduz exatamente o `IngestBodySchema` inline (`rag-ingest/index.ts:19-25`),
 * com o teto de 2.000.000 de caracteres em `content` e os limites de chunk.
 * v2 é a versão estrita: sem campo desconhecido e com `chunk_overlap` obrigado a ser
 * menor que `chunk_size` (hoje o handler apenas corrige o valor em silêncio).
 */
export const RagIngestContracts = {
  v1: z.object({
    document_id: z.string().uuid(),
    content: z.string().min(1).max(2_000_000),
    chunk_size: z.number().int().min(100).max(8000).optional(),
    chunk_overlap: z.number().int().min(0).max(2000).optional(),
    contextual_chunking: z.boolean().optional(),
  }),
  v2: z
    .object({
      document_id: z.string().uuid(),
      content: z.string().min(1).max(2_000_000),
      chunk_size: z.number().int().min(100).max(8000).optional(),
      chunk_overlap: z.number().int().min(0).max(2000).optional(),
      contextual_chunking: z.boolean().optional(),
    })
    .strict()
    .refine((d) => (d.chunk_overlap ?? 200) < (d.chunk_size ?? 1000), {
      message: 'chunk_overlap deve ser menor que chunk_size',
      path: ['chunk_overlap'],
    }),
};

/**
 * `replay-fork-execute` — reexecuta um fork de replay já gravado.
 * v1 reproduz exatamente o `ForkRequestSchema` inline
 * (`replay-fork-execute/index.ts:15-17`): só `fork_id` uuid, obrigatório.
 * v1 já é estrita no conteúdo, então v2 só fecha a porta a campo desconhecido.
 */
export const ReplayForkExecuteContracts = {
  v1: z.object({
    fork_id: z.string().uuid(),
  }),
  v2: z
    .object({
      fork_id: z.string().uuid(),
    })
    .strict(),
};

/**
 * `sbom-scanner` — varre um snapshot de SBOM contra a OSV.
 * v1 reproduz exatamente o `ScanRequestSchema` inline (`sbom-scanner/index.ts:13-16`):
 * `workspace_id` e `snapshot_id`, ambos uuid obrigatórios.
 * v1 já é estrita no conteúdo, então v2 só fecha a porta a campo desconhecido.
 */
export const SbomScannerContracts = {
  v1: z.object({
    workspace_id: z.string().uuid(),
    snapshot_id: z.string().uuid(),
  }),
  v2: z
    .object({
      workspace_id: z.string().uuid(),
      snapshot_id: z.string().uuid(),
    })
    .strict(),
};

/**
 * `semantic-search` — busca híbrida (vetor + trigram) na base de conhecimento.
 * v1 reproduz exatamente o `InputSchema` inline (`semantic-search/index.ts:30-34`),
 * inclusive `knowledge_base_id` como `.nullish()` (o cliente manda `null` quando
 * busca em todas as bases) e `top_k` com `.default(10)`.
 * v2 é a versão estrita (sem campo desconhecido).
 */
export const SemanticSearchContracts = {
  v1: z.object({
    query: z.string().min(2).max(2000),
    knowledge_base_id: z.string().uuid().nullish(),
    top_k: z.number().int().min(1).max(50).default(10),
  }),
  v2: z
    .object({
      query: z.string().min(2).max(2000),
      knowledge_base_id: z.string().uuid().nullish(),
      top_k: z.number().int().min(1).max(50).default(10),
    })
    .strict(),
};

/**
 * `skill-classify-llm` — duas rotas no mesmo endpoint, escolhidas por `mode`:
 * sugestão de ferramenta (`mode: 'tool_suggestion'`) e classificação de uma skill.
 * v1 reproduz exatamente os dois schemas inline que a edge tinha
 * (`ToolSuggestionInputSchema` em `skill-classify-llm/index.ts:70-74` e `InputSchema`
 * em :76-82, com os `.default()` de `description`, `tags` e `existing_tools`); a
 * união troca o `if (corpo.mode === 'tool_suggestion')` que rodava antes do parse —
 * a ordem importa, a rota de sugestão é tentada primeiro.
 * v2 é a versão estrita (sem campo desconhecido nas duas rotas).
 */
export const SkillClassifyLlmContracts = {
  v1: z.union([
    z.object({
      mode: z.literal('tool_suggestion'),
      mission: z.string().min(1).max(2000),
      existing_tools: z.array(z.string().max(200)).max(50).optional().default([]),
    }),
    z.object({
      skill_id: z.string().min(1).max(100),
      name: z.string().min(1).max(200),
      description: z.string().max(1200).optional().default(''),
      tags: z.array(z.string().max(40)).max(20).optional().default([]),
      current_department: z.string().max(40).nullable().optional(),
    }),
  ]),
  v2: z.union([
    z
      .object({
        mode: z.literal('tool_suggestion'),
        mission: z.string().min(1).max(2000),
        existing_tools: z.array(z.string().max(200)).max(50).optional().default([]),
      })
      .strict(),
    z
      .object({
        skill_id: z.string().min(1).max(100),
        name: z.string().min(1).max(200),
        description: z.string().max(1200).optional().default(''),
        tags: z.array(z.string().max(40)).max(20).optional().default([]),
        current_department: z.string().max(40).nullable().optional(),
      })
      .strict(),
  ]),
};

// ----- G6 -----
/**
 * `skill-describe-llm` — gera a descrição de UMA skill importada do GitHub a
 * partir de nome, slug, categoria, tags, repositório e trecho de README.
 * v1 reproduz exatamente o `InputSchema` inline da edge (skill-describe-llm/index.ts:68),
 * com os mesmos `.default('')` que o handler depende (ele ainda usa `?? ''`);
 * v2 é a versão estrita (`.strict()` — campo desconhecido vira 422 em vez de ser
 * ignorado — e tag vazia recusada, porque o handler já filtra `t.length > 0`).
 */
export const SkillDescribeLlmContracts = {
  v1: z.object({
    skill_id: z.string().min(1).max(100),
    name: z.string().min(1).max(200),
    slug: z.string().max(200).optional().default(''),
    category: z.string().max(60).optional().default(''),
    department: z.string().max(40).nullable().optional(),
    tags: z.array(z.string().max(40)).max(20).optional().default([]),
    source_repo: z.string().max(200).optional().default(''),
    /** Trecho do README/manifesto capturado no harvest, se houver. */
    readme_excerpt: z.string().max(4000).optional().default(''),
  }),
  v2: z
    .object({
      skill_id: z.string().min(1).max(100),
      name: z.string().min(1).max(200),
      slug: z.string().max(200).optional().default(''),
      category: z.string().max(60).optional().default(''),
      department: z.string().max(40).nullable().optional(),
      tags: z.array(z.string().min(1).max(40)).max(20).optional().default([]),
      source_repo: z.string().max(200).optional().default(''),
      readme_excerpt: z.string().max(4000).optional().default(''),
    })
    .strict(),
};

/**
 * `slack-alert-dispatcher` — recebe um alerta de `security_alerts` (porta de
 * máquina: `{ record }` do gatilho via pg_net; porta de usuário: `{ alert }` da
 * tela de teste) e o despacha para as rotas de canal do Slack.
 * v1 reproduz exatamente os schemas inline da edge (slack-alert-dispatcher/index.ts:47
 * e :62), inclusive o `severity: 'error'` legado que o CHECK da tabela não aceita,
 * o `workspace_id` nulo (alerta de infraestrutura) e o `.refine` de `record || alert`;
 * v2 é a versão estrita (sem `'error'` no enum — só os seis valores do CHECK real —,
 * `.strict()` dentro e fora, `action_url` com teto de 2000 e `id` exigido como uuid
 * quando vier).
 */
export const SlackAlertDispatcherContracts = {
  v1: z
    .object({
      record: z
        .object({
          id: z.string().uuid().optional(),
          // Nulo = alerta de infraestrutura, emitido por job do banco (5.574 dos
          // 5.574 alertas de produção têm workspace_id NULL).
          workspace_id: z.string().uuid().nullable().optional(),
          category: z.string().min(1).max(128),
          severity: z.enum(['info', 'low', 'warning', 'medium', 'high', 'critical', 'error']),
          title: z.string().min(1).max(300),
          description: z.string().max(3000).optional(),
          action_url: z.string().url().optional(),
          metadata: z.record(z.string(), z.unknown()).optional(),
        })
        .optional(),
      alert: z
        .object({
          id: z.string().uuid().optional(),
          workspace_id: z.string().uuid().nullable().optional(),
          category: z.string().min(1).max(128),
          severity: z.enum(['info', 'low', 'warning', 'medium', 'high', 'critical', 'error']),
          title: z.string().min(1).max(300),
          description: z.string().max(3000).optional(),
          action_url: z.string().url().optional(),
          metadata: z.record(z.string(), z.unknown()).optional(),
        })
        .optional(),
      test: z.boolean().optional(),
    })
    .superRefine((d, ctx) => {
      if (d.record || d.alert) return;
      // Regra entre campos: a issue vai em CADA alternativa, para `fields[]` nomear
      // onde corrigir. Um `.refine` no objeto sai com caminho vazio e o envelope 422
      // entrega `(root)`, que não diz nada a quem chamou.
      for (const campo of ['record', 'alert'] as const) {
        ctx.addIssue({ code: 'custom', path: [campo], message: 'record or alert is required' });
      }
    }),
  v2: z
    .object({
      record: z
        .object({
          id: z.string().uuid().optional(),
          workspace_id: z.string().uuid().nullable().optional(),
          category: z.string().min(1).max(128),
          severity: z.enum(['info', 'low', 'warning', 'medium', 'high', 'critical']),
          title: z.string().min(1).max(300),
          description: z.string().max(3000).optional(),
          action_url: z.string().url().max(2000).optional(),
          metadata: z.record(z.string(), z.unknown()).optional(),
        })
        .strict()
        .optional(),
      alert: z
        .object({
          id: z.string().uuid().optional(),
          workspace_id: z.string().uuid().nullable().optional(),
          category: z.string().min(1).max(128),
          severity: z.enum(['info', 'low', 'warning', 'medium', 'high', 'critical']),
          title: z.string().min(1).max(300),
          description: z.string().max(3000).optional(),
          action_url: z.string().url().max(2000).optional(),
          metadata: z.record(z.string(), z.unknown()).optional(),
        })
        .strict()
        .optional(),
      test: z.boolean().optional(),
    })
    .strict()
    .superRefine((d, ctx) => {
      if (d.record || d.alert) return;
      // Regra entre campos: a issue vai em CADA alternativa, para `fields[]` nomear
      // onde corrigir. Um `.refine` no objeto sai com caminho vazio e o envelope 422
      // entrega `(root)`, que não diz nada a quem chamou.
      for (const campo of ['record', 'alert'] as const) {
        ctx.addIssue({ code: 'custom', path: [campo], message: 'record or alert is required' });
      }
    }),
};

/**
 * `slack-dlq-discard` — marca como resolvidos os itens mortos da DLQ do Slack de
 * um workspace (admin do workspace).
 * v1 reproduz exatamente o `BodySchema` inline da edge (slack-dlq-discard/index.ts:24);
 * v2 é a versão estrita (`.strict()`: o `workspace_id` vira a RPC `is_workspace_admin`
 * e depois o filtro do UPDATE, então chave extra calada aqui é ruído perigoso).
 */
export const SlackDlqDiscardContracts = {
  v1: z.object({
    workspace_id: z.string().uuid(),
  }),
  v2: z
    .object({
      workspace_id: z.string().uuid(),
    })
    .strict(),
};

/**
 * `slack-rag-sync` — sincroniza mensagens de canais Slack como fonte RAG, por
 * workspace inteiro (`workspace_id`) ou um canal só (`source_id`).
 * v1 reproduz exatamente o `BodySchema` inline da edge (slack-rag-sync/index.ts:39),
 * com os dois campos opcionais e o `.refine` que exige pelo menos um;
 * v2 é a versão estrita (`.strict()`, mesmo `.refine`).
 */
export const SlackRagSyncContracts = {
  v1: z
    .object({
      workspace_id: z.string().uuid().optional(),
      source_id: z.string().uuid().optional(),
    })
    .superRefine((d, ctx) => {
      if (d.workspace_id || d.source_id) return;
      // Regra entre campos: a issue vai em CADA alternativa, para `fields[]` nomear
      // onde corrigir. Um `.refine` no objeto sai com caminho vazio e o envelope 422
      // entrega `(root)`, que não diz nada a quem chamou.
      for (const campo of ['workspace_id', 'source_id'] as const) {
        ctx.addIssue({
          code: 'custom',
          path: [campo],
          message: 'workspace_id ou source_id é obrigatório',
        });
      }
    }),
  v2: z
    .object({
      workspace_id: z.string().uuid().optional(),
      source_id: z.string().uuid().optional(),
    })
    .strict()
    .superRefine((d, ctx) => {
      if (d.workspace_id || d.source_id) return;
      // Regra entre campos: a issue vai em CADA alternativa, para `fields[]` nomear
      // onde corrigir. Um `.refine` no objeto sai com caminho vazio e o envelope 422
      // entrega `(root)`, que não diz nada a quem chamou.
      for (const campo of ['workspace_id', 'source_id'] as const) {
        ctx.addIssue({
          code: 'custom',
          path: [campo],
          message: 'workspace_id ou source_id é obrigatório',
        });
      }
    }),
};

/**
 * `slack-verify-connection` — verifica o SLACK_BOT_TOKEN via `auth.test` e grava
 * `slack_workspace_config` do workspace informado.
 * v1 reproduz exatamente o `BodySchema` inline da edge (slack-verify-connection/index.ts:24);
 * v2 é a versão estrita (`.strict()`).
 */
export const SlackVerifyConnectionContracts = {
  v1: z.object({ workspace_id: z.string().uuid() }),
  v2: z.object({ workspace_id: z.string().uuid() }).strict(),
};

/**
 * `smolagent-runtime` — runtime ReAct: `action` escolhe entre listar ferramentas,
 * rodar uma tarefa ou rodar com um subconjunto de ferramentas; o resto do corpo
 * (`task`, `model`, `max_steps`, `tool_names`, `agent_id`) é lido direto do objeto.
 * v1 reproduz exatamente o `SmolagentBodySchema` inline da edge (smolagent-runtime/index.ts:13):
 * só `action` obrigatório, `stream` opcional e `passthrough` para o resto;
 * v2 é a versão estrita (`action` como enum das três ações que o handler trata,
 * campos usados declarados, `max_steps` com o teto 15 que o código já aplica,
 * `agent_id` como uuid — hoje um `agent_id` não-uuid passa e só estoura no INSERT
 * em `agent_traces` — e `.strict()`).
 */
export const SmolagentRuntimeContracts = {
  v1: z
    .object({
      action: z.string().min(1).max(120),
      stream: z.boolean().optional(),
      // Declarados para o handler não receber `unknown` do `.passthrough()`. `max_steps`
      // usa coerce para seguir aceitando "5"; `tool_names` a edge já valida no uso.
      task: z.string().optional(),
      model: z.string().optional(),
      max_steps: z.coerce.number().optional(),
      agent_id: z.string().optional(),
      tool_names: z.unknown().optional(),
    })
    .passthrough(),
  v2: z
    .object({
      action: z.enum(['list_tools', 'run', 'run_with_tools']),
      stream: z.boolean().optional(),
      task: z.string().min(1).max(20000).optional(),
      model: z.string().min(1).max(200).optional(),
      max_steps: z.number().int().min(1).max(15).optional(),
      tool_names: z.array(z.string().min(1).max(120)).max(50).optional(),
      agent_id: z.string().uuid().optional(),
    })
    .strict(),
};

/**
 * `synthetic-runner` — executa checks sintéticos: sem corpo (cron, todos os
 * vencidos) ou com `{ check_id }` (um check sob demanda).
 * v1 reproduz exatamente o `SyntheticBodySchema` inline da edge (synthetic-runner/index.ts:21),
 * inclusive o `passthrough` sem campo obrigatório que faz `{}` do cron passar;
 * v2 é a versão estrita (`.strict()`, ainda com `check_id` opcional por causa do cron).
 */
export const SyntheticRunnerContracts = {
  v1: z
    .object({
      check_id: z.string().uuid().optional(),
    })
    .passthrough(),
  v2: z
    .object({
      check_id: z.string().uuid().optional(),
    })
    .strict(),
};

// ----- G7 -----
/**
 * `validate-access` — checa IP e país do chamador para um workspace.
 * v1 reproduz exatamente o schema inline que a edge usa hoje
 * (`validate-access/index.ts:40-44`): só `workspace_id` (uuid, nullable, opcional) e
 * `.passthrough()`. `user_id` SAIU do schema de propósito na etapa 014 do
 * `docs/qa/04-PLANO.md` — a identidade vem do JWT, não do corpo, senão qualquer
 * chamador gravaria linha em `access_blocked_log` em nome de terceiro. O corpo também
 * é opcional por desenho (a edge aceita requisição sem corpo).
 * v2 é a versão estrita (`.strict()`: campo desconhecido, `user_id` inclusive, passa a
 * ser recusado em vez de ignorado pelo `.passthrough()`).
 */
export const ValidateAccessContracts = {
  v1: z
    .object({
      workspace_id: z.string().uuid().nullable().optional(),
    })
    .passthrough(),
  v2: z
    .object({
      workspace_id: z.string().uuid().nullable().optional(),
    })
    .strict(),
};

/**
 * `visual-search` — busca semântica a partir de uma imagem em base64.
 * v1 reproduz exatamente o schema inline que a edge usa hoje
 * (`visual-search/index.ts:43-50`), inclusive o teto de 20 MB da imagem, o
 * `knowledge_base_id` nullable (o front manda `null` quando não há base escolhida,
 * `src/services/searchService.ts:57-63`) e o `.passthrough()`.
 * v2 é a versão estrita (`.strict()`: fecha a porta a campo desconhecido num endpoint
 * que gasta chamada paga de visão por requisição).
 */
export const VisualSearchContracts = {
  v1: z
    .object({
      image: z.string().min(1).max(20_000_000),
      hint: z.string().max(2000).optional(),
      knowledge_base_id: z.string().uuid().nullable().optional(),
      top_k: z.number().int().min(1).max(50).optional(),
    })
    .passthrough(),
  v2: z
    .object({
      image: z.string().min(1).max(20_000_000),
      hint: z.string().max(2000).optional(),
      knowledge_base_id: z.string().uuid().nullable().optional(),
      top_k: z.number().int().min(1).max(50).optional(),
    })
    .strict(),
};

/**
 * `voice-session` — abre (`start`) ou encerra (`end`) uma sessão de voz.
 * v1 reproduz exatamente o schema inline que a edge usa hoje
 * (`voice-session/index.ts:13-22`): o enum tem só `start` e `end` porque o handler
 * implementa só esses dois (`append`/`get` existiam no schema antigo e nunca tiveram
 * ramo); `agent_id` continua nullable (o front manda `null` quando a sessão não tem
 * agente, `src/services/voiceAgentService.ts:33-34`) e o `.passthrough()` continua.
 * v2 é a versão estrita (`.strict()` + `session_id` obrigatório quando `action` é
 * `end`, regra que hoje a edge só descobre depois, devolvendo 400 `session_id required`).
 */
export const VoiceSessionContracts = {
  v1: z
    .object({
      action: z.enum(['start', 'end']),
      agent_id: z.string().uuid().nullable().optional(),
      session_id: z.string().uuid().optional(),
    })
    .passthrough(),
  v2: z
    .object({
      action: z.enum(['start', 'end']),
      agent_id: z.string().uuid().nullable().optional(),
      session_id: z.string().uuid().optional(),
    })
    .strict()
    .refine((v) => v.action !== 'end' || Boolean(v.session_id), {
      message: 'session_id é obrigatório quando action = end',
      path: ['session_id'],
    }),
};

/**
 * `voice-synthesize` — gera a resposta falada do agente para um texto do usuário.
 * v1 reproduz exatamente o schema inline que a edge usa hoje
 * (`voice-synthesize/index.ts:23-27`), inclusive o teto de 2048 caracteres de
 * `user_text` e o `agent_id` uuid OPCIONAL mas NÃO nullable — o front manda
 * `agent_id: null` quando não há agente (`src/services/voiceAgentService.ts:54-57`) e
 * isso já é recusado hoje; v1 não conserta nem piora nada.
 * v2 é a versão estrita (`.strict()`: campo desconhecido passa a ser recusado em vez
 * de silenciosamente descartado pelo zod).
 */
export const VoiceSynthesizeContracts = {
  v1: z.object({
    user_text: z.string().min(1).max(2048),
    session_id: z.string().uuid().optional(),
    agent_id: z.string().uuid().optional(),
  }),
  v2: z
    .object({
      user_text: z.string().min(1).max(2048),
      session_id: z.string().uuid().optional(),
      agent_id: z.string().uuid().optional(),
    })
    .strict(),
};

/**
 * `voice-transcribe` — transcreve um áudio em base64 enviado pelo gravador do front.
 * v1 reproduz exatamente o schema inline que a edge usa hoje
 * (`voice-transcribe/index.ts:23-27`), inclusive o teto de 14 MB de base64 com a
 * mensagem original e o `.default('audio/webm')` de `mime_type` — o default precisa
 * continuar no contrato, senão o corpo sem `mime_type` deixa de montar o data URL.
 * v2 é a versão estrita (`.strict()` + `mime_type` obrigatoriamente `audio/...`, que
 * é o único tipo que o data URL da transcrição aceita).
 */
export const VoiceTranscribeContracts = {
  v1: z.object({
    audio_base64: z.string().min(1).max(14_000_000, 'audio too large (max ~10MB)'),
    mime_type: z.string().min(3).max(64).default('audio/webm'),
    session_id: z.string().uuid().optional(),
  }),
  v2: z
    .object({
      audio_base64: z.string().min(1).max(14_000_000, 'audio too large (max ~10MB)'),
      mime_type: z
        .string()
        .min(3)
        .max(64)
        .regex(/^audio\/[\w.+-]+(;.*)?$/, 'mime_type deve ser audio/*')
        .default('audio/webm'),
      session_id: z.string().uuid().optional(),
    })
    .strict(),
};

/**
 * `whatsapp-outbound` — envia mensagem WhatsApp pelo provedor ativo do workspace.
 * v1 reproduz exatamente o schema inline que a edge usa hoje
 * (`whatsapp-outbound/index.ts:35-53`), com o mesmo `refine` de destino (grupo
 * `<id>@g.us`, JID direto ou telefone E.164) e a mesma mensagem de erro; as três
 * expressões estão repetidas aqui porque `GROUP_JID_RE` continua sendo usada pelo
 * handler para decidir provedor.
 * v2 é a versão estrita (`.strict()` + exige conteúdo: hoje um corpo só com `to` é
 * aceito e o contato recebe mensagem vazia).
 */
export const WhatsAppOutboundContracts = {
  v1: z.object({
    to: z
      .string()
      .min(1)
      .max(64)
      .refine(
        (v) =>
          /^\d[\d-]*@g\.us$/.test(v) ||
          /^\d+@(s\.whatsapp\.net|c\.us|lid)$/.test(v) ||
          /^\+?\d{10,15}$/.test(v),
        { message: 'Destino invalido: use +5511999999999 ou <id>@g.us' },
      ),
    text: z.string().max(8000).optional(),
    imageUrl: z.string().url().optional(),
    documentUrl: z.string().url().optional(),
    documentFilename: z.string().max(255).optional(),
    caption: z.string().max(2000).optional(),
    templateName: z.string().max(255).optional(),
    templateLanguage: z.string().max(20).optional(),
    templateParams: z.array(z.string().max(4000)).max(40).optional(),
  }),
  v2: z
    .object({
      to: z
        .string()
        .min(1)
        .max(64)
        .refine(
          (v) =>
            /^\d[\d-]*@g\.us$/.test(v) ||
            /^\d+@(s\.whatsapp\.net|c\.us|lid)$/.test(v) ||
            /^\+?\d{10,15}$/.test(v),
          { message: 'Destino invalido: use +5511999999999 ou <id>@g.us' },
        ),
      text: z.string().min(1).max(8000).optional(),
      imageUrl: z.string().url().optional(),
      documentUrl: z.string().url().optional(),
      documentFilename: z.string().max(255).optional(),
      caption: z.string().max(2000).optional(),
      templateName: z.string().max(255).optional(),
      templateLanguage: z.string().max(20).optional(),
      templateParams: z.array(z.string().max(4000)).max(40).optional(),
    })
    .strict()
    .superRefine((d, ctx) => {
      if (d.text || d.imageUrl || d.documentUrl || d.templateName) return;
      // Regra entre campos: a issue vai em CADA alternativa, para `fields[]` nomear
      // onde corrigir. Um `.refine` no objeto sai com caminho vazio e o envelope 422
      // entrega `(root)`, que não diz nada a quem chamou.
      for (const campo of ['text', 'imageUrl', 'documentUrl', 'templateName'] as const) {
        ctx.addIssue({
          code: 'custom',
          path: [campo],
          message: 'Informe text, imageUrl, documentUrl ou templateName',
        });
      }
    }),
};

/**
 * `workflow-engine-v2` — executa (ou retoma) um workflow pelo grafo gravado.
 * v1 reproduz exatamente o schema inline que a edge usa hoje
 * (`workflow-engine-v2/index.ts:71-75`), inclusive o `.default('')` de `input` — sem
 * ele o corpo `{ workflow_id }` deixaria `input` indefinido e o primeiro nó do grafo
 * receberia `undefined`.
 * v2 é a versão estrita (`.strict()` + teto de 20.000 caracteres em `input`, que hoje
 * não tem limite nenhum e entra direto no prompt de cada nó).
 */
export const WorkflowEngineV2Contracts = {
  v1: z.object({
    workflow_id: z.string().uuid(),
    input: z.string().default(''),
    resume_run_id: z.string().uuid().optional(),
  }),
  v2: z
    .object({
      workflow_id: z.string().uuid(),
      input: z.string().max(20_000).default(''),
      resume_run_id: z.string().uuid().optional(),
    })
    .strict(),
};
