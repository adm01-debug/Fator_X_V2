// Testes de contrato OFFLINE das edge functions.
//
// Por que existe, e por que não é o `edge-contract_test.ts`:
//   aquele arquivo bate em produção por HTTP. Medido em 25/12/2026 (run 51850771636
//   do ci.yml): 58 testes verdes, e NENHUM dos casos `[422 shape]` chegou a exercitar
//   validação — toda edge pública responde 401 (verify_jwt), 404 (rota) ou 405 antes
//   do Zod, e o ramo 422 nunca roda. Verde falso.
//
//   Aqui o contrato é exercitado direto: monta-se um `Request` de verdade, chama-se o
//   mesmo `parseBody` que as edges chamam, e confere-se a `Response`. Sem rede, sem
//   deploy, determinístico. É o único lugar onde "payload inválido devolve 422 com
//   { error, code, message, fields[] }" é de fato provado.
//
// O que é coberto, para TODO contrato do registry abaixo, nas duas versões:
//   1. payload válido passa;
//   2. cada campo do payload válido, omitido      → se o schema recusar, é 422 e o
//      campo aparece em `fields[]`;
//   3. cada campo, com tipo trocado              → idem;
//   4. cada campo, com valor vazio ('', [], {})  → idem;
//   5. envelope de erro exatamente igual em produção e fora dela;
//   6. `x-api-version` resolve v1/v2 e recusa versão inexistente com 400 +
//      UNSUPPORTED_API_VERSION;
//   7. compatibilidade retroativa: payload aceito na v1 continua aceito na v1 mesmo
//      quando a v2 aperta o mesmo campo.
//
// Local: deno test --allow-net --allow-env --no-check \
//          supabase/functions/_shared/contract-schemas_test.ts
// CI:    roda junto com `edge-contract_test.ts` no job "Edge Function Contract Tests"
//        (ci.yml), que importa este arquivo.

import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
// A CI só roda o caminho deste arquivo: teste de edge que não entra nesta lista não roda nunca.
// Só entra o que é offline; `lote2-e4-contratos.test.ts` reprova arquivo esquecido.
import '../agent-invoke/contrato.test.ts';
import '../datahub-query/guardas.test.ts';
import '../geo-code/geo.test.ts';
import '../llm-gateway/telemetria_test.ts';
import '../rag-embed-v2/index.test.ts';
import '../test-runner/contract_test.ts';
import '../test-runner/security_contract_test.ts';
import '../test-runner/versioning_contract_test.ts';
import '../whatsapp-webhook/index.test.ts';
import './alternation.test.ts';
import './retry.test.ts';
import { parseBody, type ZodSchema } from './validation.ts';
import {
  buildValidationErrorBody,
  jsonResponse,
  sanitizeValidationFields,
  UNSUPPORTED_VERSION_CODE,
  VALIDATION_ERROR_CODE,
} from './cors.ts';
import {
  A2AServerContracts,
  AgentConversationalBuilderContracts,
  AgentEvalRunnerContracts,
  AgentInvokeContracts,
  AutomationPipelineContracts,
  Bitrix24WebhookContracts,
  BrowserAgentRunContracts,
  BrowserSessionCancelContracts,
  CerebroQueryContracts,
  CodeInterpreterExecuteContracts,
  ComputerUseExecuteContracts,
  CrmEventDispatchContracts,
  CronExecutorContracts,
  DatahubMcpServerContracts,
  DatahubQueryContracts,
  DrOrchestratorContracts,
  EvalJudgeContracts,
  EventosInboxContracts,
  GeoCodeContracts,
  GlobalSearchContracts,
  GraphExecuteContracts,
  HfAutotrainContracts,
  IncidentOrchestratorContracts,
  KbAnalyzeGapsContracts,
  KbTranslateArticleContracts,
  LLMGatewayContracts,
  MemoryToolsContracts,
  NotebookPodcastGenerateContracts,
  NotificationSenderContracts,
  OpenclawProxyContracts,
  OpenclawWebhookContracts,
  OracleCouncilContracts,
  PgNetSmokeTestContracts,
  ProductMockupContracts,
  QueueWorkerContracts,
  QuickAgentTestContracts,
  RagEmbedBackfillContracts,
  RagIngestContracts,
  ReplayForkExecuteContracts,
  SbomScannerContracts,
  SemanticSearchContracts,
  SkillClassifyLlmContracts,
  SkillDescribeLlmContracts,
  SlackAgentNotifyContracts,
  SlackAlertDispatcherContracts,
  SlackDlqDiscardContracts,
  SlackEventsWebhookContracts,
  SlackRagSyncContracts,
  SlackVerifyConnectionContracts,
  SmolagentRuntimeContracts,
  SyntheticRunnerContracts,
  ValidateAccessContracts,
  VisualSearchContracts,
  VoiceSessionContracts,
  VoiceSynthesizeContracts,
  VoiceTranscribeContracts,
  WebhookReceiverContracts,
  WhatsAppOutboundContracts,
  WhatsAppRouterContracts,
  WhatsAppWebhookContracts,
  WidgetProxyChatContracts,
  WorkflowEngineV2Contracts,
} from './contracts.ts';

// O projeto de produção é o gatilho do antigo apagamento de corpo em 4xx
// (`cors.ts`, `ehProjetoDeProducao`). Os testes rodam com ele ligado de propósito:
// é exatamente o ambiente em que o envelope 422 sumia.
Deno.env.set('SUPABASE_URL', 'https://qdlnzopxrlsoljcrcmzv.supabase.co');

const UUID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const ISO = '2026-12-25T12:00:00.000Z';

type Contrato = Record<string, ZodSchema<unknown>>;

interface AlvoDeContrato {
  nome: string;
  contrato: Contrato;
  /** Payload mínimo válido por versão. É a semente de todas as mutações. */
  validos: Record<string, Record<string, unknown>>;
  /** Versão usada quando a edge não manda `x-api-version`. */
  padrao: string;
  /**
   * Versões que, por desenho, aceitam qualquer objeto (janela de depreciação de
   * provedor externo). Declarar aqui é obrigatório: sem a declaração o caso
   * `[rigor]` falha, que é como `WhatsAppWebhookContracts.v1 = z.any()` passava
   * despercebido. O piso continua valendo — array e escalar são recusados.
   */
  permissivo?: string[];
}

const ALVOS: AlvoDeContrato[] = [
  {
    nome: 'webhook-receiver',
    contrato: WebhookReceiverContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { event_type: 'pedido.criado' },
      v2: { event_type: 'pedido.criado', payload: { id: 1 }, timestamp: ISO, source: 'singu' },
    },
  },
  {
    nome: 'whatsapp-webhook',
    contrato: WhatsAppWebhookContracts as unknown as Contrato,
    padrao: 'v1',
    permissivo: ['v1'],
    // v1 atende twilio/meta/zapi/evolution com shapes diferentes: só exige objeto.
    validos: {
      v1: { object: 'whatsapp_business_account', entry: [] },
      v2: {
        object: 'whatsapp_business_account',
        entry: [
          {
            id: '123',
            changes: [
              {
                value: {
                  messaging_product: 'whatsapp',
                  metadata: { display_phone_number: '5511999999999', phone_number_id: '42' },
                },
                field: 'messages',
              },
            ],
          },
        ],
      },
    },
  },
  {
    nome: 'llm-gateway',
    contrato: LLMGatewayContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { model: 'gpt-4o-mini', messages: [{ role: 'user', content: 'oi' }] },
      v2: {
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: 'oi' }],
        workspace_id: UUID,
        agent_id: UUID,
      },
    },
  },
  {
    nome: 'bitrix24-webhook',
    contrato: Bitrix24WebhookContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { event: 'ONCRMDEALUPDATE' },
      v2: {
        event: 'ONCRMDEALUPDATE',
        auth: { domain: 'promo.bitrix24.com.br', application_token: 'tok' },
        data: { FIELDS: { ID: '1' } },
      },
    },
  },
  {
    nome: 'openclaw-webhook',
    contrato: OpenclawWebhookContracts as unknown as Contrato,
    padrao: 'v2',
    validos: {
      v1: { type: 'message.inbound' },
      v2: {
        event_id: 'evt_1',
        type: 'message.inbound',
        workspace_id: UUID,
        instance_name: 'promo-brindes',
        data: { from: '5511999999999' },
      },
    },
  },
  {
    nome: 'slack-events-webhook',
    contrato: SlackEventsWebhookContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { type: 'url_verification', challenge: 'abc' },
      v2: { type: 'url_verification', challenge: 'abc' },
    },
  },
  {
    nome: 'cron-executor',
    contrato: CronExecutorContracts as unknown as Contrato,
    padrao: 'v1',
    // Invocado por pg_cron sem corpo de escopo; v1 aceita qualquer objeto.
    validos: { v1: { job_id: UUID }, v2: { job_id: UUID, limit: 10 } },
  },
  {
    nome: 'widget-proxy',
    contrato: WidgetProxyChatContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { message: 'ola', agent_id: UUID },
      v2: { message: 'ola', agent_id: UUID, session_id: 'sess-1' },
    },
  },
  {
    nome: 'whatsapp-router',
    contrato: WhatsAppRouterContracts as unknown as Contrato,
    padrao: 'v1',
    validos: { v1: { message_id: UUID }, v2: { message_id: UUID, workspace_id: UUID } },
  },
  {
    nome: 'slack-agent-notify',
    contrato: SlackAgentNotifyContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { agent_id: UUID, workspace_id: UUID, status: 'success' },
      v2: { agent_id: UUID, workspace_id: UUID, status: 'success', trace_id: UUID },
    },
  },
  {
    nome: 'rag-embed-backfill',
    contrato: RagEmbedBackfillContracts as unknown as Contrato,
    padrao: 'v1',
    // Corpo todo opcional: cron invoca sem escopo nenhum.
    validos: {
      v1: { document_id: UUID, workspace_id: UUID },
      v2: { document_id: UUID, workspace_id: UUID, batch_size: 50 },
    },
  },
  {
    nome: 'openclaw-proxy',
    contrato: OpenclawProxyContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { action: 'agent.update', payload: { agent_id: UUID } },
      v2: { action: 'whatsapp.status', payload: { instance_name: 'promo-brindes' } },
    },
  },
  {
    nome: 'eventos-inbox',
    contrato: EventosInboxContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { evento_id: UUID, tipo: 'colaborador.criado' },
      v2: {
        evento_id: UUID,
        tipo: 'colaborador.criado',
        origem: 'dp-v3',
        dados: { matricula: '42' },
        ids: { colaborador_id: UUID },
      },
    },
  },
  {
    nome: 'a2a-server',
    contrato: A2AServerContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'message': {'parts': [{'type': 'text', 'text': 'ola'}]}},
      v2: {'message': {'parts': [{'type': 'text', 'text': 'ola'}]}},
    },
  },
  {
    nome: 'agent-conversational-builder',
    contrato: AgentConversationalBuilderContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'messages': [{'role': 'user', 'content': 'quero um agente de suporte'}]},
      v2: {'messages': [{'role': 'user', 'content': 'quero um agente de suporte'}]},
    },
  },
  {
    nome: 'agent-eval-runner',
    contrato: AgentEvalRunnerContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'dataset_id': '3f1a6c2e-9b4d-4f1a-8c7e-2d5b6a9f0e11', 'agent_id': '7c9e4b1a-2f3d-4a5b-9c8d-1e2f3a4b5c6d'},
      v2: {'dataset_id': '3f1a6c2e-9b4d-4f1a-8c7e-2d5b6a9f0e11', 'agent_id': '7c9e4b1a-2f3d-4a5b-9c8d-1e2f3a4b5c6d'},
    },
  },
  {
    nome: 'agent-invoke',
    contrato: AgentInvokeContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'agente': 'suporte-comercial', 'colaborador': 'ana@example.com', 'sistema_origem': 'zapp-web', 'mensagem': 'resume o pedido 1234'},
      v2: {'agente': 'suporte-comercial', 'colaborador': 'ana@example.com', 'sistema_origem': 'zapp-web', 'mensagem': 'resume o pedido 1234'},
    },
  },
  {
    nome: 'automation-pipeline',
    contrato: AutomationPipelineContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'rule_id': '8a2b4c6d-1e3f-4a5b-8c9d-0e1f2a3b4c5d'},
      v2: {'rule_id': '8a2b4c6d-1e3f-4a5b-8c9d-0e1f2a3b4c5d'},
    },
  },
  {
    nome: 'browser-agent-run',
    contrato: BrowserAgentRunContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'goal': 'abrir o painel e ler o status', 'start_url': 'https://example.com/painel'},
      v2: {'goal': 'abrir o painel e ler o status', 'start_url': 'https://example.com/painel'},
    },
  },
  {
    nome: 'browser-session-cancel',
    contrato: BrowserSessionCancelContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'session_id': '2d4f6a8b-0c1e-4d3f-9a5b-6c7d8e9f0a1b'},
      v2: {'session_id': '2d4f6a8b-0c1e-4d3f-9a5b-6c7d8e9f0a1b'},
    },
  },
  {
    nome: 'cerebro-query',
    contrato: CerebroQueryContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'query': 'quantos agentes temos'},
      v2: {'query': 'quantos agentes temos'},
    },
  },
  {
    nome: 'code-interpreter-execute',
    contrato: CodeInterpreterExecuteContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'runtime': 'python', 'code': 'print(1)'},
      v2: {'runtime': 'python', 'code': 'print(1)'},
    },
  },
  {
    nome: 'computer-use-execute',
    contrato: ComputerUseExecuteContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'goal': 'abrir o painel'},
      v2: {'goal': 'abrir o painel'},
    },
  },
  {
    nome: 'crm-event-dispatch',
    contrato: CrmEventDispatchContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'workspace_id': '11111111-1111-4111-8111-111111111111', 'event_type': 'deal.created', 'entity_type': 'deal'},
      v2: {'workspace_id': '11111111-1111-4111-8111-111111111111', 'event_type': 'deal.created', 'entity_type': 'deal'},
    },
  },
  {
    nome: 'datahub-mcp-server',
    contrato: DatahubMcpServerContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'jsonrpc': '2.0', 'method': 'tools/list'},
      v2: {'jsonrpc': '2.0', 'method': 'tools/list'},
    },
  },
  {
    nome: 'datahub-query',
    contrato: DatahubQueryContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'action': 'list_entities'},
      v2: {'action': 'list_entities'},
    },
  },
  {
    nome: 'dr-orchestrator',
    contrato: DrOrchestratorContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'drill_id': '11111111-1111-4111-8111-111111111111'},
      v2: {'drill_id': '11111111-1111-4111-8111-111111111111'},
    },
  },
  {
    nome: 'eval-judge',
    contrato: EvalJudgeContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'agent_id': '11111111-1111-4111-8111-111111111111', 'test_cases': [{'input': 'Qual o prazo de entrega?'}]},
      v2: {'agent_id': '11111111-1111-4111-8111-111111111111', 'test_cases': [{'input': 'Qual o prazo de entrega?'}]},
    },
  },
  {
    nome: 'geo-code',
    contrato: GeoCodeContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'action': 'health'},
      v2: {'action': 'geocode', 'address': 'Avenida Paulista, 1000, Sao Paulo'},
    },
  },
  {
    nome: 'global-search',
    contrato: GlobalSearchContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'query': 'agente de vendas', 'limit': 8},
      v2: {'query': 'agente de vendas', 'limit': 8},
    },
  },
  {
    nome: 'graph-execute',
    contrato: GraphExecuteContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'graph_id': '22222222-2222-4222-8222-222222222222', 'input': 'Resuma o pedido do cliente'},
      v2: {'graph_id': '22222222-2222-4222-8222-222222222222', 'input': 'Resuma o pedido do cliente'},
    },
  },
  {
    nome: 'hf-autotrain',
    contrato: HfAutotrainContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'action': 'export_traces', 'agent_id': '33333333-3333-4333-8333-333333333333', 'dataset_config': {'source': 'traces', 'max_samples': 1000}},
      v2: {'action': 'check_status', 'job_id': 'fatorx/fatorx-finetune-1', 'training_config': {'repo_name': 'fatorx-finetune-1', 'method': 'lora', 'lora_rank': 16}},
    },
  },
  {
    nome: 'incident-orchestrator',
    contrato: IncidentOrchestratorContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'playbook_id': '44444444-4444-4444-8444-444444444444', 'triggered_by': 'ui', 'trigger_event': {'alert': 'latency_p95'}},
      v2: {'playbook_id': '44444444-4444-4444-8444-444444444444', 'triggered_by': 'ui', 'trigger_event': {'alert': 'latency_p95'}},
    },
  },
  {
    nome: 'kb-analyze-gaps',
    contrato: KbAnalyzeGapsContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'knowledge_base_id': '55555555-5555-4555-8555-555555555555'},
      v2: {'knowledge_base_id': '55555555-5555-4555-8555-555555555555'},
    },
  },
  {
    nome: 'kb-translate-article',
    contrato: KbTranslateArticleContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'article_id': '11111111-1111-4111-8111-111111111111', 'target_language': 'pt-BR'},
      v2: {'article_id': '11111111-1111-4111-8111-111111111111', 'target_language': 'pt-BR'},
    },
  },
  {
    nome: 'memory-tools',
    contrato: MemoryToolsContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'tool': 'memory_search', 'params': {'query': 'reuniao de ontem'}},
      v2: {'tool': 'memory_search', 'params': {'query': 'reuniao de ontem'}},
    },
  },
  {
    nome: 'notebook-podcast-generate',
    contrato: NotebookPodcastGenerateContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'notebook_id': '22222222-2222-4222-8222-222222222222'},
      v2: {'notebook_id': '22222222-2222-4222-8222-222222222222', 'voice': 'alloy'},
    },
  },
  {
    nome: 'notification-sender',
    contrato: NotificationSenderContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'channel': 'in_app', 'recipient': 'user@example.com', 'message': 'ola'},
      v2: {'channel': 'in_app', 'recipient': 'user@example.com', 'message': 'ola'},
    },
  },
  {
    nome: 'oracle-council',
    contrato: OracleCouncilContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'query': 'Vale migrar o cache para Redis?', 'members': [{'model': 'gpt-4o-mini'}, {'model': 'deepseek/deepseek-chat'}]},
      v2: {'query': 'Vale migrar o cache para Redis?', 'members': [{'model': 'gpt-4o-mini', 'persona': 'arquiteto'}, {'model': 'deepseek/deepseek-chat'}]},
    },
  },
  {
    nome: 'pg-net-smoke-test',
    contrato: PgNetSmokeTestContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'url': 'https://httpbin.org/post', 'timeout_ms': 8000},
      v2: {'url': 'https://httpbin.org/post', 'timeout_ms': 8000},
    },
  },
  {
    nome: 'product-mockup',
    contrato: ProductMockupContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'action': 'upscale', 'image_base64': 'aGVsbG8=', 'scale': 2},
      v2: {'action': 'upscale', 'image_base64': 'aGVsbG8=', 'scale': 2},
    },
  },
  {
    nome: 'queue-worker',
    contrato: QueueWorkerContracts as unknown as Contrato,
    padrao: 'v1',
    permissivo: ['v1'],
    validos: {
      v1: {},
      // v1 aceita {} de propósito (o cron invoca sem corpo); a v2 precisa de payload
      // cheio, senão não há campo para mutar e o caso de rigor não prova nada.
      v2: { queue_id: UUID, worker_id: 'worker-1', batch_size: 5 },
    },
  },
  {
    nome: 'quick-agent-test',
    contrato: QuickAgentTestContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'system_prompt': 'Voce e um assistente de teste do Fator X.', 'user_message': 'ola'},
      v2: {'system_prompt': 'Voce e um assistente de teste do Fator X.', 'user_message': 'ola'},
    },
  },
  {
    nome: 'rag-ingest',
    contrato: RagIngestContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'document_id': '11111111-1111-4111-8111-111111111111', 'content': 'conteudo de teste para ingestao'},
      v2: {'document_id': '11111111-1111-4111-8111-111111111111', 'content': 'conteudo de teste para ingestao'},
    },
  },
  {
    nome: 'replay-fork-execute',
    contrato: ReplayForkExecuteContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'fork_id': '22222222-2222-4222-8222-222222222222'},
      v2: {'fork_id': '22222222-2222-4222-8222-222222222222'},
    },
  },
  {
    nome: 'sbom-scanner',
    contrato: SbomScannerContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'workspace_id': '33333333-3333-4333-8333-333333333333', 'snapshot_id': '44444444-4444-4444-8444-444444444444'},
      v2: {'workspace_id': '33333333-3333-4333-8333-333333333333', 'snapshot_id': '44444444-4444-4444-8444-444444444444'},
    },
  },
  {
    nome: 'semantic-search',
    contrato: SemanticSearchContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'query': 'teste de busca semantica'},
      v2: {'query': 'teste de busca semantica'},
    },
  },
  {
    nome: 'skill-classify-llm',
    contrato: SkillClassifyLlmContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'skill_id': 'skill-de-teste', 'name': 'Skill de teste'},
      v2: {'skill_id': 'skill-de-teste', 'name': 'Skill de teste'},
    },
  },
  {
    nome: 'skill-describe-llm',
    contrato: SkillDescribeLlmContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'skill_id': 'skill-abc', 'name': 'Resumo de contrato'},
      v2: {'skill_id': 'skill-abc', 'name': 'Resumo de contrato'},
    },
  },
  {
    nome: 'slack-alert-dispatcher',
    contrato: SlackAlertDispatcherContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'alert': {'workspace_id': '11111111-1111-4111-8111-111111111111', 'category': 'security', 'severity': 'high', 'title': 'Teste de alerta'}},
      v2: {'alert': {'workspace_id': '11111111-1111-4111-8111-111111111111', 'category': 'security', 'severity': 'high', 'title': 'Teste de alerta'}},
    },
  },
  {
    nome: 'slack-dlq-discard',
    contrato: SlackDlqDiscardContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'workspace_id': '11111111-1111-4111-8111-111111111111'},
      v2: {'workspace_id': '11111111-1111-4111-8111-111111111111'},
    },
  },
  {
    nome: 'slack-rag-sync',
    contrato: SlackRagSyncContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'workspace_id': '11111111-1111-4111-8111-111111111111'},
      v2: {'workspace_id': '11111111-1111-4111-8111-111111111111'},
    },
  },
  {
    nome: 'slack-verify-connection',
    contrato: SlackVerifyConnectionContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'workspace_id': '11111111-1111-4111-8111-111111111111'},
      v2: {'workspace_id': '11111111-1111-4111-8111-111111111111'},
    },
  },
  {
    nome: 'smolagent-runtime',
    contrato: SmolagentRuntimeContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'action': 'list_tools'},
      v2: {'action': 'list_tools'},
    },
  },
  {
    nome: 'synthetic-runner',
    contrato: SyntheticRunnerContracts as unknown as Contrato,
    padrao: 'v1',
    permissivo: ['v1'],
    validos: {
      v1: {},
      v2: { check_id: UUID },
    },
  },
  {
    nome: 'validate-access',
    contrato: ValidateAccessContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'workspace_id': '11111111-1111-4111-8111-111111111111'},
      v2: {'workspace_id': '11111111-1111-4111-8111-111111111111'},
    },
  },
  {
    nome: 'visual-search',
    contrato: VisualSearchContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'image': 'data:image/jpeg;base64,AAAA', 'hint': 'caneca azul', 'top_k': 10},
      v2: {'image': 'data:image/jpeg;base64,AAAA', 'hint': 'caneca azul', 'top_k': 10},
    },
  },
  {
    nome: 'voice-session',
    contrato: VoiceSessionContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'action': 'start', 'agent_id': null},
      v2: {'action': 'start', 'agent_id': null},
    },
  },
  {
    nome: 'voice-synthesize',
    contrato: VoiceSynthesizeContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'user_text': 'oi, tudo bem?'},
      v2: {'user_text': 'oi, tudo bem?'},
    },
  },
  {
    nome: 'voice-transcribe',
    contrato: VoiceTranscribeContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'audio_base64': 'AAAA'},
      v2: {'audio_base64': 'AAAA', 'mime_type': 'audio/webm'},
    },
  },
  {
    nome: 'whatsapp-outbound',
    contrato: WhatsAppOutboundContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'to': '+5511999999999', 'text': 'oi'},
      v2: {'to': '+5511999999999', 'text': 'oi'},
    },
  },
  {
    nome: 'workflow-engine-v2',
    contrato: WorkflowEngineV2Contracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: {'workflow_id': '11111111-1111-4111-8111-111111111111'},
      v2: {'workflow_id': '11111111-1111-4111-8111-111111111111', 'input': 'executa'},
    },
  },
];

// ── Utilidades ──────────────────────────────────────────────────────────────

function pedido(payload: unknown, versao?: string): Request {
  return new Request('https://edge.local/fn', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(versao ? { 'x-api-version': versao } : {}),
    },
    body: JSON.stringify(payload),
  });
}

interface CorpoDeErro {
  error?: unknown;
  code?: unknown;
  message?: unknown;
  fields?: Array<{ field?: unknown; message?: unknown; code?: unknown }>;
}

async function corpoDe(res: Response): Promise<CorpoDeErro> {
  const texto = await res.text();
  try {
    return JSON.parse(texto) as CorpoDeErro;
  } catch {
    throw new Error(`corpo não-JSON (status ${res.status}): ${texto.slice(0, 200)}`);
  }
}

/** Confere o envelope canônico inteiro, não só a presença das chaves. */
function assertEnvelope(corpo: CorpoDeErro, rotulo: string, code = VALIDATION_ERROR_CODE): void {
  assertEquals(corpo.code, code, `${rotulo}: code`);
  assert(typeof corpo.error === 'string' && corpo.error.length > 0, `${rotulo}: error vazio`);
  assert(typeof corpo.message === 'string' && corpo.message.length > 0, `${rotulo}: message vazia`);
  assert(Array.isArray(corpo.fields), `${rotulo}: fields não é array`);
  assert(corpo.fields!.length > 0, `${rotulo}: fields vazio`);
  for (const f of corpo.fields!) {
    assert(typeof f.field === 'string' && f.field.length > 0, `${rotulo}: fields[].field`);
    assert(typeof f.message === 'string' && f.message.length > 0, `${rotulo}: fields[].message`);
    if (f.code !== undefined) assert(typeof f.code === 'string', `${rotulo}: fields[].code`);
  }
  // Nenhuma chave fora do contrato: o cliente pode confiar no shape.
  assertEquals(
    Object.keys(corpo as Record<string, unknown>).sort(),
    ['code', 'error', 'fields', 'message'],
    `${rotulo}: chaves do envelope`,
  );
}

/** Raiz do caminho em `fields[]` — `entry.0.id` casa com o campo `entry`. */
function citaCampo(corpo: CorpoDeErro, campo: string): boolean {
  return (corpo.fields ?? []).some((f) => String(f.field).split('.')[0] === campo);
}

/** Valor de tipo diferente do original, para o caso "tipo incorreto". */
function tipoTrocado(valor: unknown): unknown {
  if (typeof valor === 'string') return 12345;
  if (typeof valor === 'number') return 'não-número';
  if (typeof valor === 'boolean') return 'não-booleano';
  if (Array.isArray(valor)) return 'não-array';
  if (valor && typeof valor === 'object') return 'não-objeto';
  return 'sentinela';
}

/** Valor "vazio" do mesmo tipo, para o caso "valor vazio". */
function vazioDoMesmoTipo(valor: unknown): unknown {
  if (typeof valor === 'string') return '';
  if (Array.isArray(valor)) return [];
  if (valor && typeof valor === 'object') return {};
  return null;
}

// ── 1. Payload válido passa, em cada versão ─────────────────────────────────

for (const alvo of ALVOS) {
  for (const [versao, valido] of Object.entries(alvo.validos)) {
    Deno.test(`[válido] ${alvo.nome} ${versao} aceita o payload mínimo`, async () => {
      const { data, error } = await parseBody(pedido(valido, versao), alvo.contrato, {
        defaultVersion: alvo.padrao,
      });
      if (error) {
        const corpo = await corpoDe(error);
        throw new Error(
          `${alvo.nome} ${versao}: payload válido recusado (${error.status}) — ${JSON.stringify(corpo.fields)}`,
        );
      }
      assert(data !== null, `${alvo.nome} ${versao}: data nulo sem erro`);
    });
  }
}

// ── 2-4. Campo ausente, tipo incorreto, valor vazio ─────────────────────────
//
// Mutações geradas a partir do payload válido: não há lista de campos escrita à
// mão, então um campo novo no contrato entra na matriz de testes sozinho.

const MUTACOES: Array<{
  rotulo: string;
  aplicar: (p: Record<string, unknown>, k: string) => Record<string, unknown>;
}> = [
  {
    rotulo: 'ausente',
    aplicar: (p, k) => {
      const copia = { ...p };
      delete copia[k];
      return copia;
    },
  },
  { rotulo: 'tipo incorreto', aplicar: (p, k) => ({ ...p, [k]: tipoTrocado(p[k]) }) },
  { rotulo: 'valor vazio', aplicar: (p, k) => ({ ...p, [k]: vazioDoMesmoTipo(p[k]) }) },
];

for (const alvo of ALVOS) {
  for (const [versao, valido] of Object.entries(alvo.validos)) {
    for (const campo of Object.keys(valido)) {
      for (const mutacao of MUTACOES) {
        Deno.test(`[${mutacao.rotulo}] ${alvo.nome} ${versao}.${campo}`, async () => {
          const payload = mutacao.aplicar(valido, campo);
          const req = pedido(payload, versao);
          const { error } = await parseBody(req, alvo.contrato, { defaultVersion: alvo.padrao });
          // Campo opcional/tolerante: aceitar é resposta legítima. O contrato só
          // exige que, QUANDO recusa, a recusa seja sempre a mesma.
          if (!error) return;
          const rotulo = `${alvo.nome} ${versao}.${campo} (${mutacao.rotulo})`;
          assertEquals(error.status, 422, `${rotulo}: status`);
          const corpo = await corpoDe(error);
          assertEnvelope(corpo, rotulo);
          assert(
            citaCampo(corpo, campo),
            `${rotulo}: fields[] não cita o campo — ${JSON.stringify(corpo.fields)}`,
          );
        });
      }
    }
  }
}

// ── 5. Envelope idêntico em produção e fora dela ────────────────────────────

Deno.test('[envelope] 422 mantém code/message/fields com SUPABASE_URL de produção', async () => {
  const anterior = Deno.env.get('SUPABASE_URL');
  try {
    Deno.env.set('SUPABASE_URL', 'https://qdlnzopxrlsoljcrcmzv.supabase.co');
    const { error: emProducao } = await parseBody(
      pedido({ event_type: '' }),
      WebhookReceiverContracts,
      {
        defaultVersion: 'v1',
      },
    );
    assert(emProducao, 'produção: esperado erro');
    const corpoProd = await corpoDe(emProducao);
    assertEnvelope(corpoProd, 'produção');

    Deno.env.set('SUPABASE_URL', 'https://local.supabase.co');
    const { error: foraDeProducao } = await parseBody(
      pedido({ event_type: '' }),
      WebhookReceiverContracts,
      { defaultVersion: 'v1' },
    );
    assert(foraDeProducao, 'fora de produção: esperado erro');
    const corpoLocal = await corpoDe(foraDeProducao);

    // Mesmo corpo nos dois ambientes — é isso que torna o contrato um contrato.
    assertEquals(corpoProd, corpoLocal, 'envelope difere entre produção e local');
  } finally {
    if (anterior) Deno.env.set('SUPABASE_URL', anterior);
  }
});

// A v1 do eventos-inbox é contrato de COMPATIBILIDADE, e a primeira versão dela
// apertou seis pontos de uma vez — todos reproduzidos abaixo a partir da checagem
// manual de `origin/main` (`lerEnvelope`, que coagia `versao`/`origem` e aceitava
// `ids`/`dados` nulos). Um evento recusado aqui fica preso em retry no remetente,
// então a regra é dura: o que entrava, continua entrando.
Deno.test('[retro] eventos-inbox v1 aceita tudo que a checagem manual aceitava', () => {
  const base = { evento_id: UUID, tipo: 'pedido.criado' };
  const aceitos: Array<{ rotulo: string; payload: Record<string, unknown> }> = [
    { rotulo: 'ids null', payload: { ...base, ids: null } },
    { rotulo: 'dados null', payload: { ...base, dados: null } },
    { rotulo: 'versao null', payload: { ...base, versao: null } },
    { rotulo: 'versao 0', payload: { ...base, versao: 0 } },
    { rotulo: 'versao fracionária', payload: { ...base, versao: 1.5 } },
    { rotulo: 'versao como string', payload: { ...base, versao: '2' } },
    { rotulo: 'origem numérica', payload: { ...base, origem: 7 } },
    { rotulo: 'origem acima de 120', payload: { ...base, origem: 'o'.repeat(200) } },
    { rotulo: 'ocorrido_em null', payload: { ...base, ocorrido_em: null } },
    {
      rotulo: 'tipo longo (a checagem antiga não tinha teto)',
      payload: { ...base, tipo: `${'segmento_longo'.repeat(10)}.criado` },
    },
    {
      rotulo: 'UUID fora das variantes RFC (a regex antiga aceitava)',
      payload: { ...base, evento_id: '11111111-1111-1111-1111-111111111111' },
    },
    { rotulo: 'campo extra', payload: { ...base, extra_do_remetente: 1 } },
  ];

  for (const caso of aceitos) {
    const r = EventosInboxContracts.v1.safeParse(caso.payload);
    assert(
      r.success,
      `eventos-inbox v1 recusou "${caso.rotulo}", que a checagem manual aceitava — ` +
        `evento fica preso em retry. ${JSON.stringify(r.success ? [] : r.error.issues)}`,
    );
  }
});

Deno.test('[envelope] saneamento de campo montado à mão', () => {
  const limpos = sanitizeValidationFields([
    { field: '<script>alert(1)</script>', message: 'Unrecognized key', code: 'unrecognized_keys' },
    { field: 'entry.0.id', message: 'Invalid input', code: 'invalid_type' },
    { field: 'x', message: 'a'.repeat(5000), code: 'CÓDIGO INVÁLIDO' },
    { field: 'ids.CHAVE DO PAYLOAD', message: 'Invalid key in record', code: 'invalid_key' },
  ]);
  assertEquals(limpos[0].field, '(invalid)');
  assertEquals(limpos[1].field, 'entry.0.id');
  assertEquals(limpos[1].code, 'invalid_type');
  assert(limpos[2].message.length <= 200, 'mensagem não truncada');
  assertEquals(limpos[2].code, undefined, 'código fora do formato deveria sair');
  // Só o segmento ruim cai: apagar o caminho inteiro deixaria o cliente sem o pai.
  assertEquals(limpos[3].field, 'ids.(invalid)');
});

// Este é o teste que importa: o anterior monta a issue à mão, numa forma que o
// Zod NUNCA produz. Em `unrecognized_keys` o `path` vem VAZIO e a chave recusada
// vai dentro da `message` — conferido com zod 4.6.6 — então asserir sobre
// `fields[].field` deixava o eco passar. Aqui o corpo inteiro é varrido.
Deno.test('[envelope] nada do payload volta no corpo (caminho real do Zod)', async () => {
  const CHAVE = 'x_interno__SUPABASE_SERVICE_ROLE_KEY_AKIA1234';
  const VALOR = '/home/deploy/.env';
  const casos: Array<{ rotulo: string; contrato: Contrato; versao: string; payload: unknown }> = [
    {
      rotulo: 'chave desconhecida em .strict()',
      contrato: CronExecutorContracts as unknown as Contrato,
      versao: 'v2',
      payload: { [CHAVE]: VALOR },
    },
    {
      rotulo: 'chave de z.record fora do formato',
      contrato: EventosInboxContracts as unknown as Contrato,
      versao: 'v1',
      payload: { evento_id: UUID, tipo: 'a.b', ids: { [CHAVE]: VALOR } },
    },
    {
      rotulo: 'valor fora do enum',
      contrato: OpenclawProxyContracts as unknown as Contrato,
      versao: 'v2',
      payload: { action: CHAVE },
    },
  ];

  for (const caso of casos) {
    const { error } = await parseBody(pedido(caso.payload, caso.versao), caso.contrato, {
      defaultVersion: caso.versao,
    });
    assert(error, `${caso.rotulo}: payload deveria ser recusado`);
    const corpo = await error!.text();
    assert(
      !corpo.includes(CHAVE),
      `${caso.rotulo}: a chave enviada voltou no corpo 422 — ${corpo}`,
    );
    assert(
      !corpo.includes(VALOR),
      `${caso.rotulo}: o valor enviado voltou no corpo 422 — ${corpo}`,
    );
  }
});

Deno.test('[envelope] teto de itens em fields[]', () => {
  const muitos = Array.from({ length: 200 }, (_, i) => ({
    field: `campo_${i}`,
    message: 'Invalid input',
    code: 'invalid_type',
  }));
  assertEquals(buildValidationErrorBody(muitos).fields.length, 25);
});

// ── 6. Versionamento ────────────────────────────────────────────────────────

for (const alvo of ALVOS) {
  Deno.test(`[versão] ${alvo.nome} recusa x-api-version inexistente com 400`, async () => {
    const { error } = await parseBody(pedido(alvo.validos[alvo.padrao], 'v99'), alvo.contrato, {
      defaultVersion: alvo.padrao,
    });
    assert(error, `${alvo.nome}: versão v99 deveria ser recusada`);
    assertEquals(error.status, 400, `${alvo.nome}: status da versão inexistente`);
    const corpo = await corpoDe(error);
    assertEnvelope(corpo, `${alvo.nome} v99`, UNSUPPORTED_VERSION_CODE);
    assert(citaCampo(corpo, 'x-api-version'), `${alvo.nome}: fields[] deveria citar x-api-version`);
  });

  Deno.test(`[versão] ${alvo.nome} sem header usa a versão padrão ${alvo.padrao}`, async () => {
    const { version, error } = await parseBody(pedido(alvo.validos[alvo.padrao]), alvo.contrato, {
      defaultVersion: alvo.padrao,
    });
    assertEquals(version, alvo.padrao, `${alvo.nome}: versão resolvida`);
    assertEquals(error, null, `${alvo.nome}: payload da versão padrão deveria passar`);
  });
}

// ── 7. Compatibilidade retroativa v1 ⇄ v2 ───────────────────────────────────

for (const alvo of ALVOS) {
  const v1 = alvo.validos.v1;
  const v2 = alvo.validos.v2;
  if (!v1 || !v2) continue;

  Deno.test(`[retro] ${alvo.nome}: payload v1 continua aceito na v1`, async () => {
    const { error } = await parseBody(pedido(v1, 'v1'), alvo.contrato, { defaultVersion: 'v1' });
    assertEquals(error, null, `${alvo.nome}: a v1 não pode recusar o payload que já aceitava`);
  });

  Deno.test(`[retro] ${alvo.nome}: v2 é igual ou mais estrita que a v1`, () => {
    // A v2 pode recusar um payload v1 (é o ponto de apertar). O que ela NÃO pode é
    // aceitar algo que a v1 recusa: isso seria afrouxar na versão nova.
    //
    // A versão anterior deste teste só fazia `assert(true)` dentro de um `if`, ou
    // seja, não checava a própria frase do título: uma v2 MAIS FROUXA passava.
    // Agora a v1 é varrida com cada mutação do payload v2, e toda entrada que a v2
    // aceita tem de ser aceita pela v1 também.
    assert(
      alvo.contrato.v1.safeParse(v1).success,
      `${alvo.nome}: payload v1 inválido no próprio v1 — corrija o registry`,
    );

    const candidatos: Array<{ rotulo: string; valor: unknown }> = [
      { rotulo: 'payload v2 íntegro', valor: v2 },
    ];
    for (const chave of Object.keys(v2 as Record<string, unknown>)) {
      for (const mutacao of MUTACOES) {
        candidatos.push({
          rotulo: `${chave} (${mutacao.rotulo})`,
          valor: mutacao.aplicar(v2 as Record<string, unknown>, chave),
        });
      }
    }

    for (const candidato of candidatos) {
      if (!alvo.contrato.v2.safeParse(candidato.valor).success) continue;
      assert(
        alvo.contrato.v1.safeParse(candidato.valor).success,
        `${alvo.nome}: a v2 aceita "${candidato.rotulo}" e a v1 recusa — a versão nova afrouxou`,
      );
    }
  });
}

// ── Rigor: contrato que não recusa nada é contrato que não existe ───────────
//
// Este é o caso que teria pegado `WhatsAppWebhookContracts.v1 = z.any()`: com
// `z.any()` nenhuma mutação do payload válido é recusada, e todos os testes de
// "campo ausente/tipo incorreto/valor vazio" passavam por vacuidade (eles só
// cobram o envelope QUANDO há recusa).

for (const alvo of ALVOS) {
  for (const [versao, valido] of Object.entries(alvo.validos)) {
    const ehPermissivo = (alvo.permissivo ?? []).includes(versao);

    Deno.test(
      `[rigor] ${alvo.nome} ${versao} ${ehPermissivo ? 'é permissivo mas recusa não-objeto' : 'recusa ao menos uma mutação'}`,
      () => {
        if (ehPermissivo) {
          // Piso de toda edge: corpo JSON válido mas não-objeto não entra. É o que
          // estourava TypeError em `detectProvider` do whatsapp-webhook.
          for (const naoObjeto of [[], [1], 42, true, 'texto', null]) {
            assert(
              !alvo.contrato[versao].safeParse(naoObjeto).success,
              `${alvo.nome} ${versao}: aceitou ${JSON.stringify(naoObjeto)}`,
            );
          }
          return;
        }
        const recusadas = Object.keys(valido).flatMap((campo) =>
          MUTACOES.filter(
            (m) => !alvo.contrato[versao].safeParse(m.aplicar(valido, campo)).success,
          ),
        );
        assert(
          recusadas.length > 0,
          `${alvo.nome} ${versao}: nenhuma mutação do payload válido foi recusada — o schema não valida nada. Se for de propósito, declare em "permissivo".`,
        );
      },
    );
  }
}

// ── Garantia de cobertura do registry ───────────────────────────────────────
//
// Contrato novo em `contracts.ts` sem entrada aqui = contrato sem teste. Este
// caso falha quando isso acontece, em vez de passar em silêncio.

Deno.test('[cobertura] todo contrato versionado do _shared está no registry', async () => {
  const modulo = (await import('./contracts.ts')) as Record<string, unknown>;
  const versionados = Object.entries(modulo)
    .filter(([, v]) => {
      if (!v || typeof v !== 'object') return false;
      const r = v as Record<string, unknown>;
      return (
        typeof (r.v1 as { safeParse?: unknown } | undefined)?.safeParse === 'function' &&
        typeof (r.v2 as { safeParse?: unknown } | undefined)?.safeParse === 'function'
      );
    })
    .map(([nome]) => nome);

  const noRegistry = new Set(ALVOS.map((a) => a.contrato).map((c) => c));
  const faltando = versionados.filter((nome) => !noRegistry.has(modulo[nome] as Contrato));
  assertEquals(
    faltando,
    [],
    `contratos versionados sem teste de contrato: ${faltando.join(', ')} — adicione em ALVOS`,
  );
});

// O corpo de sucesso tem de chegar como objeto depois de UM parse. A versao anterior
// serializava duas vezes no caminho < 400 e `response.json()` do supabase-js
// (node_modules/@supabase/functions-js/dist/main/FunctionsClient.js:284, um unico
// parse) devolvia a string "{...}" para 37 edges.
for (const status of [200, 201, 202, 400, 422, 500]) {
  Deno.test(`[envelope] jsonResponse ${status}: um parse devolve objeto`, async () => {
    const req = new Request('https://x.test/', {
      headers: { Origin: 'https://nexus.promobrindes.com.br' },
    });
    const resposta = jsonResponse(req, { ok: true, items: [1, 2] }, status);
    assertEquals(resposta.status, status);
    assertEquals(resposta.headers.get('Content-Type'), 'application/json');
    const corpo = JSON.parse(await resposta.text());
    assertEquals(
      typeof corpo,
      'object',
      `corpo de ${status} chegou como ${typeof corpo}: serializado duas vezes`,
    );
    assertEquals((corpo as { ok: boolean }).ok, true);
    assertEquals((corpo as { items: number[] }).items, [1, 2]);
  });
}
