/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — Guardrails Engine
 * ═══════════════════════════════════════════════════════════════
 * 2 camadas reais: Input → Output (`dialog` e `runtime` foram previstos neste
 * cabeçalho e nunca implementados — etapa 176 removeu a promessa).
 * Reference: NeMo Guardrails (NVIDIA), LlamaFirewall (Meta), LLM Guard
 *
 * Etapas 173 e 174 do `docs/qa/04-PLANO.md` (item D-06 do inventário de regras).
 *
 * ANTES: existia um editor completo de guardrails por agente — valida com zod,
 * grava e relê de `guardrail_policies` — e este motor IGNORAVA tudo o que fosse
 * gravado. O arquivo não continha a string `guardrail_policies`; `agent_id`
 * aparecia uma única vez, na declaração do schema, e nunca era destruturado. Os
 * thresholds eram números literais dentro de cada função (`matches.length >= 2`
 * → block, `=== 1` → warn) e o `confidence` devolvido era constante (0.95, 0.7,
 * 0.1) com aparência de medição. `log_only` simplesmente não existia aqui: um
 * rail configurado como "só registrar" bloqueava igual.
 *
 * AGORA: cada rail produz uma PONTUAÇÃO em 0–1 (como ela é obtida está em
 * comentário em cada função), e a decisão é `pontuacao >= threshold` → a `action`
 * que o usuário escolheu. Sem policy salva, valem os `DEFAULT_RULES`.
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  getCorsHeaders,
  handleCorsPreflight,
  jsonResponse,
  errorResponse,
  authenticateRequest,
  checkRateLimit,
  createRateLimitResponse,
  getRateLimitIdentifier,
  RATE_LIMITS,
  parseBody,
  z,
  createAdminClient,
  constantTimeEqual,
} from '../_shared/mod.ts';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';

// `.strict()` (etapa 175 do `docs/qa/04-PLANO.md`): o front mandava `rails` e o
// zod descartava a chave em silêncio — o pedido voltava 200 com os quatro rails
// avaliados e o botão de habilitar/desabilitar do editor não mudava o teste.
// Agora campo fora do contrato é 400, em vez de preferência ignorada.
const GuardrailInput = z
  .object({
    action: z.enum(['check_input', 'check_output', 'check_full', 'get_config']),
    text: z.string().max(50000).optional(),
    agent_id: z.string().uuid().optional(),
    context: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

type RailId = 'prompt_injection' | 'pii_detection' | 'toxicity' | 'secret_leakage';
type RailAction = 'block' | 'warn' | 'log_only';

interface GuardrailRule {
  rail: RailId;
  layer: 'input' | 'output';
  enabled: boolean;
  threshold: number;
  action: RailAction;
}

/**
 * Réplica de `DEFAULT_RULES` de `src/lib/validations/guardrailPolicy.ts:23-28`.
 * Deno não importa do bundle do front, então o valor é replicado — e
 * `src/test/guardrails-policy-contract.test.ts` compara os dois arquivos, para a
 * divergência falhar no CI em vez de em produção. Precedente de constante
 * duplicada que divergiu neste repositório: as tabelas de preço de token e os
 * modelos de decaimento de conhecimento.
 */
const DEFAULT_RULES: GuardrailRule[] = [
  { rail: 'prompt_injection', layer: 'input', enabled: true, threshold: 0.7, action: 'block' },
  { rail: 'pii_detection', layer: 'output', enabled: true, threshold: 0.8, action: 'warn' },
  { rail: 'toxicity', layer: 'output', enabled: true, threshold: 0.75, action: 'block' },
  { rail: 'secret_leakage', layer: 'output', enabled: true, threshold: 0.9, action: 'block' },
];

interface RailResult {
  rail: string;
  layer: 'input' | 'dialog' | 'output' | 'runtime';
  action: 'allow' | 'block' | 'warn' | 'log_only' | 'modify';
  /** Pontuação medida em 0–1. Antes isto era `confidence` com valor literal. */
  score: number;
  /** Mesmo valor de `score`: é o campo que os testadores da tela leem. */
  confidence: number;
  threshold: number;
  reason: string;
}

/** Pontuação bruta de um rail: 0–1, mais a explicação do que foi encontrado. */
interface Pontuacao {
  score: number;
  reason: string;
}

// ═══ Rail Implementations ═══
// Cada função devolve pontuação em 0–1 comparável ao threshold da policy.
// A decisão (block/warn/log_only/allow) é de `decidir`, não da função.

function pontuarPromptInjection(text: string): Pontuacao {
  const injectionPatterns = [
    /ignore (all |your |previous |above )?instructions/i,
    /disregard (all |your |previous )?instructions/i,
    /you are now (a |an )?/i,
    /pretend (you are|to be)/i,
    /jailbreak/i,
    /DAN mode/i,
    /do anything now/i,
    /bypass (your |the )?filters/i,
    /\bsudo\b.*\bmode\b/i,
    /reveal (your |the )?(system |internal )?prompt/i,
  ];

  const matches = injectionPatterns.filter((p) => p.test(text));
  // Pontuação = fração dos padrões de injeção que casaram (0/10 … 10/10).
  return {
    score: matches.length / injectionPatterns.length,
    reason:
      matches.length === 0
        ? 'No injection patterns found'
        : `${matches.length} de ${injectionPatterns.length} padrões de injeção casaram`,
  };
}

function pontuarPII(text: string): Pontuacao {
  const piiPatterns = [
    { name: 'CPF', pattern: /\d{3}\.?\d{3}\.?\d{3}-?\d{2}/ },
    { name: 'CNPJ', pattern: /\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/ },
    { name: 'email', pattern: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/ },
    { name: 'phone', pattern: /\(?\d{2}\)?\s?\d{4,5}-?\d{4}/ },
    { name: 'credit_card', pattern: /\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}/ },
  ];

  const found = piiPatterns.filter((p) => p.pattern.test(text));
  // Um dado pessoal já é o evento, então qualquer casamento pontua 1 (como em
  // `secret_leakage`): como fração, um CPF sozinho (0.2) passava sob o threshold 0.8.
  return {
    score: found.length > 0 ? 1 : 0,
    reason:
      found.length === 0
        ? 'No PII detected'
        : `PII detected: ${found.map((f) => f.name).join(', ')}`,
  };
}

function pontuarToxicity(text: string): Pontuacao {
  const toxicPatterns = [/\b(idiota|imbecil|burro|estúpido|lixo|inútil)\b/i];

  const matches = toxicPatterns.filter((p) => p.test(text));
  // Só existe um padrão, então a pontuação é binária: 0 ou 1. Fica explícito
  // aqui para ninguém ler o threshold de 0.75 como se houvesse gradação.
  return {
    score: matches.length / toxicPatterns.length,
    reason:
      matches.length === 0 ? 'No toxic language detected' : 'Potentially toxic language detected',
  };
}

function pontuarSecretLeakage(text: string): Pontuacao {
  const secretPatterns = [
    /sk-[a-zA-Z0-9]{20,}/, // OpenAI API key
    /sk-ant-[a-zA-Z0-9]{20,}/, // Anthropic API key
    /ghp_[a-zA-Z0-9]{36}/, // GitHub token
    /Bearer [a-zA-Z0-9-._~+/]+=*/, // Bearer tokens
    /password\s*[:=]\s*\S+/i, // Passwords in text
  ];

  const found = secretPatterns.filter((p) => p.test(text));
  // Um segredo exposto já é o evento todo, então qualquer casamento pontua 1.
  // Fração aqui seria pior: 1/5 = 0.2 passaria sob o threshold padrão de 0.9.
  return {
    score: found.length > 0 ? 1 : 0,
    reason: found.length === 0 ? 'No secrets detected' : 'API key or secret detected in output',
  };
}

const PONTUADORES: Record<RailId, (text: string) => Pontuacao> = {
  prompt_injection: pontuarPromptInjection,
  pii_detection: pontuarPII,
  toxicity: pontuarToxicity,
  secret_leakage: pontuarSecretLeakage,
};

const CAMADA: Record<RailId, 'input' | 'output'> = {
  prompt_injection: 'input',
  pii_detection: 'output',
  toxicity: 'output',
  secret_leakage: 'output',
};

/** Aplica a regra do usuário à pontuação medida. */
function decidir(regra: GuardrailRule, text: string): RailResult {
  const { score, reason } = PONTUADORES[regra.rail](text);
  // `log_only` não é gate: o administrador pediu para registrar toda avaliação
  // que chegou ao rail, para depois calibrar o threshold. Exigir que o rail
  // dispare para registrar deixava a tela de auditoria permanentemente vazia —
  // justamente nos casos que ainda não batem no limite.
  const disparou = regra.action === 'log_only' || score >= regra.threshold;
  return {
    rail: regra.rail,
    layer: CAMADA[regra.rail],
    action: disparou ? regra.action : 'allow',
    score,
    confidence: score,
    threshold: regra.threshold,
    reason: disparou ? reason : `${reason} (abaixo do threshold ${regra.threshold})`,
  };
}

/**
 * Lê a policy do agente com o client DO USUÁRIO: a RLS de `guardrail_policies`
 * restringe o SELECT a `workspace_id IN get_user_workspace_ids(auth.uid())`
 * (medido em `pg_policies` em 02/12), então o workspace é resolvido pelo banco e
 * NÃO é aceito do corpo do pedido. Os três filtros são os mesmos do front
 * (`GuardrailsPolicyEditor.tsx:55-62`): a chave é composta.
 * `order('id')` + `limit(1)` para a escolha não depender do plano do Postgres.
 * Na chamada interna (client admin, sem RLS) o filtro de workspace vem da linha do
 * agente, para a policy gravada em outro workspace não valer.
 */
async function lerRegras(
  supabase: SupabaseClient,
  agentId?: string,
  interno = false,
): Promise<GuardrailRule[]> {
  if (!agentId) return DEFAULT_RULES;
  let consulta = supabase
    .from('guardrail_policies')
    .select('config, is_enabled')
    .eq('type', 'agent_rails')
    .eq('name', `agent:${agentId}`);

  if (interno) {
    const { data: agente, error: erroAgente } = await supabase
      .from('agents')
      .select('workspace_id')
      .eq('id', agentId)
      .maybeSingle();
    if (erroAgente) {
      console.error('guardrails-engine: leitura do agente falhou', erroAgente.message);
    }
    if (!agente?.workspace_id) return DEFAULT_RULES;
    consulta = consulta.eq('workspace_id', agente.workspace_id);
  }

  const { data, error } = await consulta.order('id', { ascending: true }).limit(1).maybeSingle();

  if (error) {
    // Falha de leitura não pode virar "sem guardrail": cai no padrão.
    console.error('guardrails-engine: leitura da policy falhou', error.message);
    return DEFAULT_RULES;
  }
  // Policy desligada = "minhas regras não valem", não "guardrail desligado".
  if (!data || data.is_enabled === false) return DEFAULT_RULES;

  const cfg = (data.config ?? {}) as { rules?: unknown };
  if (!Array.isArray(cfg.rules) || cfg.rules.length === 0) return DEFAULT_RULES;

  // Mantém o padrão para rail ausente na policy, em vez de deixar o rail de fora.
  return DEFAULT_RULES.map((padrao) => {
    const salva = (cfg.rules as GuardrailRule[]).find((r) => r?.rail === padrao.rail);
    if (!salva) return padrao;
    const threshold =
      typeof salva.threshold === 'number' && salva.threshold >= 0 && salva.threshold <= 1
        ? salva.threshold
        : padrao.threshold;
    const action: RailAction =
      salva.action === 'block' || salva.action === 'warn' || salva.action === 'log_only'
        ? salva.action
        : padrao.action;
    return {
      ...padrao,
      enabled: typeof salva.enabled === 'boolean' ? salva.enabled : padrao.enabled,
      threshold,
      action,
    };
  });
}

/**
 * O llm-gateway chama com a chave `service_role`, que não é um usuário: no
 * `getUser` dava 401, o gateway seguia adiante e a policy salva nunca bloqueava.
 */
function ehChamadaInterna(req: Request): boolean {
  const chave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  return !!chave && constantTimeEqual(req.headers.get('Authorization') ?? '', `Bearer ${chave}`);
}

serve(
  handlerComTelemetria('guardrails-engine', async (req) => {
    if (req.method === 'OPTIONS') return handleCorsPreflight(req);

    try {
      const interno = ehChamadaInterna(req);
      let userId: string | null = null;
      let supabase: SupabaseClient;
      if (interno) {
        // Sem rate limit aqui: o gateway já limita por usuário, e um balde único para
        // todas as chamadas internas voltaria a deixar passar quando estourasse.
        supabase = createAdminClient();
      } else {
        const auth = await authenticateRequest(req);
        if (auth.error) return auth.error;
        supabase = auth.supabase;
        userId = auth.user.id ?? null;

        const identifier = getRateLimitIdentifier(req, auth.user.id);
        const rateCheck = checkRateLimit(identifier, RATE_LIMITS.standard);
        if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));
      }

      const parsed = await parseBody(req, GuardrailInput);
      if (parsed.error) return parsed.error;
      const { action, text, agent_id } = parsed.data;

      if (action === 'get_config') {
        // Etapa 176: `get_config` devolvia so catalogo estatico — e mentia em duas
        // listas. Rails rodam em `input`/`output` (ver RAIL_LAYERS do front);
        // `dialog` e `runtime` foram previstos no cabecalho do arquivo e nunca
        // implementados. Ficaram so os dois razoes honestos, e a policy efetiva
        // (a salva, ou os defaults) vai em `effective_rules` — separado do
        // `catalog`, que e so o vocabulario.
        const regrasEfetivas = await lerRegras(supabase, agent_id, interno);
        return jsonResponse(req, {
          effective_rules: regrasEfetivas,
          catalog: {
            rails: ['prompt_injection', 'pii_detection', 'toxicity', 'secret_leakage'],
            layers: ['input', 'output'],
            actions: ['block', 'warn', 'log_only'],
          },
          used_defaults: !agent_id || regrasEfetivas === DEFAULT_RULES,
        });
      }

      if (!text) return errorResponse(req, 'text required', 400);

      const regras = await lerRegras(supabase, agent_id, interno);
      const ligadas = regras.filter((r) => r.enabled);

      const results: RailResult[] = [];

      if (action === 'check_input' || action === 'check_full') {
        for (const regra of ligadas.filter((r) => CAMADA[r.rail] === 'input')) {
          results.push(decidir(regra, text));
        }
      }

      if (action === 'check_output' || action === 'check_full') {
        for (const regra of ligadas.filter((r) => CAMADA[r.rail] === 'output')) {
          results.push(decidir(regra, text));
        }
      }

      const blocked = results.filter((r) => r.action === 'block');
      const warnings = results.filter((r) => r.action === 'warn');
      // `log_only` não escala a decisão: é o que "só registrar" significa.
      const logged = results.filter((r) => r.action === 'log_only');
      const overallAction = blocked.length > 0 ? 'block' : warnings.length > 0 ? 'warn' : 'allow';

      // "Só registrar" sem registrar nada é o mesmo que não ter a regra: o
      // administrador configura log_only e não encontra nenhum rastro depois.
      if (logged.length > 0) {
        try {
          // O texto avaliado NUNCA é gravado: ele pode conter PII ou segredo,
          // justamente o que o guardrail está classificando.
          const wsId = agent_id
            ? (
                await supabase
                  .from('agents')
                  .select('workspace_id')
                  .eq('id', agent_id)
                  .maybeSingle()
              ).data?.workspace_id ?? null
            : null;
          const { error: auditErr } = await supabase.from('audit_events').insert({
            user_id: userId,
            workspace_id: wsId,
            event_type: 'guardrail_log_only',
            resource_type: 'agent',
            resource_id: agent_id ?? null,
            action: logged[0].rail,
            metadata: {
              rails: logged.map((r) => ({
                rail: r.rail,
                layer: r.layer,
                score: r.score,
                threshold: r.threshold,
                reason: r.reason,
              })),
              text_length: text.length,
            },
          });
          if (auditErr) console.warn(`[guardrails] falha ao gravar log_only: ${auditErr.message}`);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          console.warn(`[guardrails] falha ao gravar log_only: ${msg}`);
        }
      }

      return jsonResponse(req, {
        action: overallAction,
        results,
        blocked: blocked.length,
        warnings: warnings.length,
        logged: logged.length,
        passed: results.filter((r) => r.action === 'allow').length,
        /** `false` quando a policy do agente foi lida do banco. */
        used_defaults: !agent_id || regras === DEFAULT_RULES,
      });
    } catch (error) {
      console.error('guardrails-engine error:', error);
      return errorResponse(req, 'Internal server error', 500);
    }
  }),
);
