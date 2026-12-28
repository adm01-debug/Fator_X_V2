/**
 * ═══════════════════════════════════════════════════════════════
 * Fator X — Porta Única de agentes por cargo
 * ═══════════════════════════════════════════════════════════════
 * Uma só porta para os ~20 sistemas do ecossistema Promo Brindes
 * conversarem com os agentes de IA do Fator X.
 *
 *   POST /agent-invoke
 *   {
 *     "agente": "<id-uuid | nome-do-agente>",
 *     "colaborador": "fulano@promobrindes.com.br",
 *     "sistema_origem": "zapp-web",
 *     "contexto": { "cliente_id": "...", "etapa": "..." },
 *     "mensagem": "O que o cliente pediu e qual a próxima ação?"
 *   }
 *
 * Regras de desenho (ESPEC-CREDITOS-E-AGENTES-POR-CARGO §6 e
 * DOMINIO/07-FATOR-X-ANALISE §3):
 *   · o prompt NUNCA vem de fora — quem chama escolhe o agente, não o
 *     comportamento dele; o system prompt mora em `agents.config`;
 *   · toda chamada passa pelo `llm-gateway` (orçamento, guardrails, PII,
 *     detecção de injeção e registro de custo) — nenhum provedor é chamado
 *     direto desta função;
 *   · identidade do colaborador é obrigatória e conferida contra o JWT —
 *     a porta nunca fala em nome de ninguém;
 *   · a conversa (entrada, saída, quem pediu, de qual sistema, custo) fica
 *     gravada em `agent_traces` e não se apaga.
 *
 * Autenticação (mesma cascata do `geo-code`): esta edge sobe com
 * `verify_jwt = true` (`supabase/deployment-manifest.json`), então o gateway
 * recusa com 401 quem não manda `Authorization`, antes deste código.
 *   Nível 1 — X-API-Key de sistema ativa  → define o workspace da chave;
 *             é um recorte a mais, nunca substitui o JWT do nível 2;
 *   Nível 2 — JWT de colaborador logado   → obrigatório; define usuário e workspace;
 *   Nível 3 — o agente tem de pertencer ao workspace resolvido;
 *   Nível 4 — o `colaborador` do corpo tem de ser o dono do JWT.
 *
 * Resposta:
 *   { ok, id_execucao, agente{id,nome}, resposta, sugestoes[], acoes_propostas[],
 *     capacidades{ferramentas}, custo{usd,tokens}, modelo, provedor, latencia_ms }
 * ═══════════════════════════════════════════════════════════════
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  authenticateRequest,
  buildValidationErrorBody,
  createAdminClient,
  exigirCota,
  formatZodErrors,
  getCorsHeaders,
  handleCorsPreflight,
  RATE_LIMITS,
  UNSUPPORTED_VERSION_CODE,
  validateApiKey,
} from '../_shared/mod.ts';
import { AgentInvokeContracts } from '../_shared/contracts.ts';
import {
  colaboradorConfere,
  MAX_CONTEXT_CHARS,
  montarMensagens,
  PUBLIC_STATUSES,
} from './contrato.ts';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { configDoAgente } from '../_shared/agentConfig.ts';
import { mascararDadoPessoal } from '../_shared/guardrailPatterns.ts';
import { percentualDoCanario, versaoDoUsuario, type VersaoDoAgente } from './canario.ts';
import { guardarConversa, lembrar, tiposDeMemoria } from './memoria.ts';

function jsonHeadersFor(req: Request) {
  return { ...getCorsHeaders(req), 'Content-Type': 'application/json' };
}

function fail(req: Request, status: number, error: string, extra?: Record<string, unknown>) {
  return new Response(JSON.stringify({ ok: false, error, ...extra }), {
    status,
    headers: jsonHeadersFor(req),
  });
}

serve(
  handlerComTelemetria('agent-invoke', async (req) => {
    const headers = jsonHeadersFor(req);
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    if (req.method !== 'POST') return fail(req, 405, 'method_not_allowed');

    try {
      // ─── Nível 1/2: quem está chamando ────────────────────────────
      const claims = await validateApiKey(req);
      const authHeader = req.headers.get('authorization') ?? '';
      const bearer = authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : '';

      let colaboradorUserId: string | null = null;
      let colaboradorEmail: string | null = null;
      let callerWorkspaceId: string | null = claims.valid ? claims.workspaceId : null;

      if (bearer) {
        const auth = await authenticateRequest(req, { requireWorkspace: false });
        if (auth.error && auth.error.status === 401) {
          // Bearer presente mas inválido: não deixar cair para o modo "só chave".
          return fail(req, 401, 'token_invalido');
        }
        colaboradorUserId = auth.user?.id ?? null;
        colaboradorEmail = auth.user?.email?.toLowerCase() ?? null;
        callerWorkspaceId = callerWorkspaceId ?? auth.workspaceId ?? null;
      }

      if (!claims.valid && !colaboradorUserId) {
        return fail(req, 401, 'unauthorized', {
          detalhe: 'Envie X-API-Key do sistema de origem e o JWT do colaborador.',
        });
      }

      // A porta atende uma pessoa: sem identidade não há quem cobrar nem quem auditar.
      if (!colaboradorEmail) {
        return fail(req, 401, 'colaborador_obrigatorio', {
          detalhe: 'O Authorization do colaborador é obrigatório nesta porta.',
        });
      }

      // Mesmo teto do gateway: uma chamada de agente custa dinheiro. Por colaborador: contado
      // antes do login, a chave do sistema de origem era uma cota só para todos eles.
      const recusa = await exigirCota(
        req,
        createAdminClient(),
        { ...RATE_LIMITS.llm, name: 'agent-invoke' },
        colaboradorUserId,
      );
      if (recusa) return recusa;

      if (!callerWorkspaceId) {
        return fail(req, 403, 'workspace_nao_resolvido');
      }

      // ─── Validação do contrato ────────────────────────────────────
      const raw = await req.text();
      if (raw.length > MAX_CONTEXT_CHARS * 4) {
        return fail(req, 413, 'payload_grande_demais');
      }
      let body: unknown;
      try {
        body = JSON.parse(raw);
      } catch {
        return fail(req, 400, 'json_invalido');
      }
      // `parseBody` nao serve aqui: o corpo cru e lido acima, para o teto de
      // `MAX_CONTEXT_CHARS * 4` (413 `payload_grande_demais`), que o helper nao tem.
      // A resolucao de versao e o envelope 422 sao os mesmos, como em `openclaw-webhook`.
      // Antes: 422 com `{ ok: false, error: 'validation_error', details: <flatten do Zod> }`.
      const versao = req.headers.get('x-api-version') ?? 'v1';
      const contrato = AgentInvokeContracts[versao as keyof typeof AgentInvokeContracts];
      if (!contrato) {
        return new Response(
          JSON.stringify(
            buildValidationErrorBody(
              [
                {
                  field: 'x-api-version',
                  message: 'Unsupported contract version',
                  code: 'invalid_value',
                },
              ],
              { code: UNSUPPORTED_VERSION_CODE },
            ),
          ),
          { status: 400, headers },
        );
      }
      const parsed = contrato.safeParse(body);
      if (!parsed.success) {
        return new Response(
          JSON.stringify(buildValidationErrorBody(formatZodErrors(parsed.error))),
          { status: 422, headers },
        );
      }
      const { agente: agenteRef, colaborador, sistema_origem, contexto, mensagem } = parsed.data;

      // Nível 4: o corpo não pode falar por outra pessoa.
      if (!colaboradorConfere(colaborador, colaboradorEmail)) {
        return fail(req, 403, 'colaborador_nao_confere', {
          detalhe: 'O colaborador do corpo difere do dono do token.',
        });
      }

      const contextoTexto = contexto ? JSON.stringify(contexto) : '';
      if (contextoTexto.length > MAX_CONTEXT_CHARS) {
        return fail(req, 413, 'contexto_grande_demais', { limite: MAX_CONTEXT_CHARS });
      }

      // ─── Nível 3: o agente existe, está publicado e é do workspace ─
      const admin = createAdminClient();
      const ehUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        agenteRef,
      );
      const agentQuery = admin
        .from('agents')
        .select('id, name, status, model, config, workspace_id, version')
        .limit(1);
      const { data: agentRows, error: agentError } = ehUuid
        ? await agentQuery.eq('id', agenteRef)
        : await agentQuery.eq('name', agenteRef).eq('workspace_id', callerWorkspaceId);
      if (agentError) {
        console.error('[agent-invoke] agents query', agentError.message);
        return fail(req, 500, 'falha_ao_carregar_agente');
      }
      const agent = agentRows?.[0];
      // Uma chave de sistema pode ser presa a um agente (api_keys.agent_id): aceitar outro
      // agente no corpo seria furar o recorte da chave. Compara o id já resolvido, porque
      // `agente` pode vir pelo nome.
      if (claims.valid && claims.agentId && claims.agentId !== agent?.id) {
        return fail(req, 403, 'agente_fora_do_escopo_da_chave');
      }
      if (!agent) return fail(req, 404, 'agente_nao_encontrado');
      if (agent.workspace_id !== callerWorkspaceId) {
        return fail(req, 403, 'agente_de_outro_workspace');
      }
      if (!PUBLIC_STATUSES.has(String(agent.status))) {
        return fail(req, 403, 'agente_nao_publicado', { status: agent.status });
      }

      // ─── Base de conhecimento e regras fixas ──────────────────────
      // O recorte por workspace mora na função do banco. Falha aqui não derruba o atendimento:
      // o agente responde sem material e o trace guarda o motivo.
      const { data: linhasBase, error: erroBase } = await admin.rpc('agent_knowledge_context', {
        p_agente: agent.id,
        p_consulta: mensagem,
      });
      if (erroBase) console.error('[agent-invoke] agent_knowledge_context', erroBase.message);
      const base = (Array.isArray(linhasBase) ? linhasBase[0] : null) as {
        bases_usadas: number;
        trechos: number;
        contexto: string;
        regras_fixas: string[] | null;
      } | null;
      const conhecimento = {
        bases_usadas: base?.bases_usadas ?? 0,
        trechos: base?.trechos ?? 0,
        ausente: erroBase
          ? 'falha_ao_consultar_base'
          : base?.contexto
            ? null
            : 'sem_material_recuperado',
      };

      const cadastro = configDoAgente(agent.config);
      let config = cadastro;
      let modeloDaVersao: string | null = null;
      let versaoAtendida: { numero: number | null; faixa: 'estavel' | 'canary' | null } = {
        numero: agent.version ?? null,
        faixa: null,
      };
      const percentual = percentualDoCanario(cadastro);
      if (percentual > 0) {
        const { data: versoes, error: erroVersoes } = await admin
          .from('agent_versions')
          .select('version, environment, promoted_at, created_at, system_prompt, model, config')
          .eq('agent_id', agent.id)
          .order('version', { ascending: false })
          .limit(12);
        // Sem o histórico, atende com o cadastro atual: dividir às cegas seria pior.
        if (erroVersoes) console.error('[agent-invoke] agent_versions', erroVersoes.message);
        const escolhida = versaoDoUsuario(
          (versoes ?? []) as VersaoDoAgente[],
          colaboradorUserId,
          percentual,
        );
        if (escolhida) {
          const v = escolhida.versao;
          config = {
            ...cadastro,
            ...configDoAgente(v.config),
            ...(v.system_prompt ? { system_prompt: v.system_prompt } : {}),
          };
          modeloDaVersao = v.model;
          versaoAtendida = { numero: v.version, faixa: escolhida.faixa };
        }
      }

      const tiposMemoria = tiposDeMemoria(config);
      const memorias = await lembrar(admin, {
        agentId: agent.id,
        workspaceId: callerWorkspaceId,
        userId: colaboradorUserId!,
        mensagem,
        tipos: tiposMemoria,
      });

      const systemPrompt =
        typeof config.system_prompt === 'string' && config.system_prompt.trim().length > 0
          ? config.system_prompt.trim()
          : `Você é ${agent.name}, agente de IA da Promo Brindes.`;

      // ─── Chamada pelo gateway (nunca provedor direto) ─────────────
      const sessionId = crypto.randomUUID();
      const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
      const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

      const gatewayMessages = montarMensagens({
        systemPrompt,
        sistemaOrigem: sistema_origem,
        contextoTexto,
        mensagem,
        regrasFixas: base?.regras_fixas ?? [],
        conhecimento: base?.contexto ?? '',
        memorias,
      });

      const gwResp = await fetch(`${supabaseUrl}/functions/v1/llm-gateway`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: anonKey,
          Authorization: authHeader,
          'x-caller-function': 'agent-invoke',
        },
        body: JSON.stringify({
          model:
            modeloDaVersao ??
            (typeof config.model === 'string' && config.model ? config.model : agent.model),
          messages: gatewayMessages,
          temperature: 0.3,
          max_tokens: 1024,
          workspace_id: callerWorkspaceId,
          agent_id: agent.id,
          session_id: sessionId,
          // A divisão do canário já foi feita acima: o gateway registra esta versão e não sorteia.
          ...(versaoAtendida.numero === null ? {} : { agent_version: versaoAtendida.numero }),
        }),
        signal: AbortSignal.timeout(90_000),
      });

      const gwText = await gwResp.text();
      let gw: Record<string, unknown> = {};
      try {
        gw = JSON.parse(gwText) as Record<string, unknown>;
      } catch {
        gw = {};
      }
      if (!gwResp.ok) {
        console.error('[agent-invoke] gateway', gwResp.status, gwText.slice(0, 400));
        return fail(req, 502, 'gateway_recusou', {
          status_gateway: gwResp.status,
          detalhe: typeof gw.error === 'string' ? gw.error : undefined,
        });
      }

      const resposta = typeof gw.content === 'string' ? gw.content : '';
      if (!resposta) return fail(req, 502, 'gateway_sem_conteudo');

      const tokens = (gw.tokens ?? {}) as Record<string, unknown>;
      const custoUsd = typeof gw.cost_usd === 'number' ? gw.cost_usd : 0;
      const latenciaMs = typeof gw.latency_ms === 'number' ? gw.latency_ms : null;

      const memoriaGravada = await guardarConversa(admin, {
        agentId: agent.id,
        workspaceId: callerWorkspaceId,
        userId: colaboradorUserId!,
        sessionId,
        mensagem,
        resposta,
        tipos: tiposMemoria,
        governanca: config.memory_episodic_config as Record<string, unknown> | undefined,
      });

      // ─── Registro próprio da porta (não depende do trace do gateway) ─
      const { error: traceError } = await admin.from('agent_traces').insert({
        agent_id: agent.id,
        user_id: colaboradorUserId,
        workspace_id: callerWorkspaceId,
        session_id: sessionId,
        event: 'agent.invoke',
        level: 'info',
        latency_ms: latenciaMs,
        tokens_used: typeof tokens.total === 'number' ? tokens.total : null,
        cost_usd: custoUsd,
        // O registro guarda o texto como o gateway o manda ao provedor: sem dado pessoal.
        input: {
          mensagem: mascararDadoPessoal(mensagem),
          contexto_chaves: contexto ? Object.keys(contexto) : [],
        },
        output: { resposta: mascararDadoPessoal(resposta) },
        // `agent_traces` não tem coluna de modelo nem de provedor: fora daqui o insert falhava.
        metadata: {
          model: typeof gw.model === 'string' ? gw.model : null,
          provider: typeof gw.provider === 'string' ? gw.provider : null,
          porta: 'agent-invoke',
          sistema_origem,
          colaborador,
          via_api_key: claims.valid,
          conhecimento,
          version: versaoAtendida.numero,
          faixa_canario: versaoAtendida.faixa,
          memorias_usadas: memorias.length,
          memoria_gravada: memoriaGravada,
        },
      });
      if (traceError) {
        // Falha de auditoria não pode virar resposta falsa de sucesso.
        console.error('[agent-invoke] agent_traces', traceError.message);
        return fail(req, 500, 'falha_ao_registrar_execucao');
      }

      return new Response(
        JSON.stringify({
          ok: true,
          id_execucao: sessionId,
          agente: { id: agent.id, nome: agent.name },
          resposta,
          sugestoes: [],
          acoes_propostas: [],
          capacidades: { ferramentas: false },
          conhecimento,
          custo: { usd: custoUsd, tokens: tokens.total ?? null },
          modelo: gw.model ?? null,
          provedor: gw.provider ?? null,
          latencia_ms: latenciaMs,
        }),
        { status: 200, headers },
      );
    } catch (error) {
      console.error(
        '[agent-invoke] erro inesperado',
        error instanceof Error ? error.message : error,
      );
      return fail(req, 500, 'erro_interno');
    }
  }),
);
