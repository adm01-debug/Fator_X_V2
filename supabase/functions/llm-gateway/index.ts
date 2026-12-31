import 'https://deno.land/x/xhr@0.1.0/mod.ts';
import { serveComTelemetria } from '../_shared/edgeTelemetry.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  callLovable,
  callOpenRouter,
  callAnthropic,
  callOpenAICompatible,
  callHuggingFace,
  type LLMCallParams,
  type LLMResult,
} from './providers.ts';
import { TETO_POR_TIPO, tipoDaChamada } from './types.ts';
import {
  getCorsHeaders,
  handleCorsPreflight,
  parseBody,
  errorResponse,
  requireEnv,
  barrarSegredos,
} from '../_shared/mod.ts';
import {
  avisarGestorDeProvedor,
  erroPermanenteDoProvedor,
  pausarRotinaSePermanente,
  statusDoErroDoProvedor,
} from '../_shared/avisoDeProvedor.ts';
import { LLMGatewayContracts } from '../_shared/contracts.ts';
import { startEdgeTrace } from '../_shared/otel.ts';
import { maybeInjectFault, applyFault } from '../_shared/chaos.ts';
import { checkRateLimitShared } from '../_shared/rate-limiter-db.ts';
import { saveIdempotency } from '../_shared/idempotency.ts';
import { createThinkFilter, decodeByteaText, redactConversation } from './utils.ts';
import { injectAgentContext } from './agent-context.ts';

// CORS handled by _shared/cors.ts — dynamic origin whitelist
// corsHeaders removed — using getCorsHeaders(req) from _shared/cors.ts

// ═══ Rate Limiting ═══
const rateLimitMap = new Map<string, number[]>();
const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;
// Clean stale entries every 5 minutes to prevent memory leak
setInterval(() => {
  const now = Date.now();
  for (const [key, timestamps] of rateLimitMap.entries()) {
    const fresh = timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
    if (fresh.length === 0) rateLimitMap.delete(key);
    else rateLimitMap.set(key, fresh);
  }
}, 300_000);

function checkRateLimit(userId: string): boolean {
  const now = Date.now();
  const timestamps = (rateLimitMap.get(userId) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (timestamps.length >= RATE_LIMIT_MAX) return false;
  timestamps.push(now);
  rateLimitMap.set(userId, timestamps);
  return true;
}

// Validation logic removed — now using parseBody with LLMGatewayContracts

// ═══ Cost Calculation from DB pricing ═══
// Every path converts to price per 1M tokens *before* multiplying, so the
// whole price layer speaks one unit. Returns null when the model has no price.
async function calculateCost(
  supabase: SupabaseClient,
  model: string,
  promptTokens: number,
  completionTokens: number,
): Promise<number | null> {
  const providerCost = aiCostUsd(model, promptTokens, completionTokens);
  if (providerCost !== null) return providerCost;
  try {
    const { data: pricing } = await supabase
      .from('model_pricing')
      .select('model_pattern, input_cost_per_1k, output_cost_per_1k')
      .is('effective_to', null);
    if (pricing) {
      // Sort by pattern length DESC so "gpt-4o-mini" matches before "gpt-4o"
      const sorted = [...pricing].sort(
        (a: Record<string, unknown>, b: Record<string, unknown>) =>
          (b.model_pattern as string).length - (a.model_pattern as string).length,
      );
      for (const p of sorted) {
        if (model.includes(p.model_pattern)) {
          const inputPricePerMToken = Number(p.input_cost_per_1k) * 1000;
          const outputPricePerMToken = Number(p.output_cost_per_1k) * 1000;
          if (!Number.isFinite(inputPricePerMToken) || !Number.isFinite(outputPricePerMToken)) {
            console.warn(`model_pricing: preço inválido para o padrão ${p.model_pattern}`);
            continue;
          }
          return (
            (promptTokens / 1_000_000) * inputPricePerMToken +
            (completionTokens / 1_000_000) * outputPricePerMToken
          );
        }
      }
    }
  } catch (e) {
    console.error('model_pricing lookup falhou', e);
  }
  // No price registered: report the gap instead of inventing a number.
  console.warn(`calculateCost: modelo sem preço cadastrado — ${model}`);
  return null;
}

// ═══ PII Detection (Brazilian + International) ═══
// D21/D242: o dado do cliente (CPF, CNPJ, telefone) vai REAL ao provedor. Mascarar aqui
// fazia o modelo responder sobre `[CPF]` e o agente não enxergar o cliente. Só segredo
// (senha, chave, token) e dado de pagamento (cartão) são barrados — etapa 031.
const PII_PATTERNS = [
  {
    name: 'secret',
    regex:
      /\b(?:senha|password|passwd|secret|token|api[_-]?key|apikey|bearer|chave\s+de\s+acesso)\s*[:=]\s*\S{4,}/gi,
    repl: (m: string) => `${m.split(/[:=]/)[0].trim()}: [SECRET]`,
  },
  {
    name: 'token_shape',
    regex: /\b(?:sk|pk|rk|xox[abp])[-_][A-Za-z0-9_-]{16,}\b/g,
    repl: '[SECRET]',
  },
  {
    name: 'jwt',
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    repl: '[SECRET]',
  },
  { name: 'credit_card', regex: /\b(?:\d{4}[-\s]?){3}\d{4}\b/g, repl: '[CARD]' },
];

/**
 * Barrar segredo e dado de pagamento antes do provedor. CPF, CNPJ, telefone e e-mail
 * ficam intactos por decisão do dono (D21); a máscara deles existe como opção por agente,
 * aplicada por quem chama (`mascarar_pii`), não aqui.
 */
function redactPII(text: string): { redacted: string; detected: string[] } {
  let redacted = text;
  const detected: string[] = [];
  for (const p of PII_PATTERNS) {
    const re = new RegExp(p.regex.source, p.regex.flags);
    if (re.test(text)) {
      detected.push(p.name);
      redacted = redacted.replace(re, p.repl as (s: string) => string);
    }
  }
  return { redacted, detected };
}

/** Opção por agente (D115): quando ligada, o dado do cliente também é mascarado. */
const MASK_CUSTOMER_DATA = [
  { name: 'cpf', regex: /\b\d{3}[.\s-]?\d{3}[.\s-]?\d{3}[.\s-]?\d{2}\b/g, repl: '[CPF]' },
  {
    name: 'cnpj',
    regex: /\b\d{2}[.\s]?\d{3}[.\s]?\d{3}[/\s]?\d{4}[.\s-]?\d{2}\b/g,
    repl: '[CNPJ]',
  },
  {
    name: 'phone_br',
    regex: /\b(?:\+55\s?)?(?:\(?\d{2}\)?\s?)(?:9\s?\d{4}[-.\s]?\d{4}|\d{4}[-.\s]?\d{4})\b/g,
    repl: '[PHONE]',
  },
  { name: 'email', regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, repl: '[EMAIL]' },
];

function mascararDadoDoCliente(text: string): { redacted: string; detected: string[] } {
  let redacted = text;
  const detected: string[] = [];
  for (const p of MASK_CUSTOMER_DATA) {
    const re = new RegExp(p.regex.source, p.regex.flags);
    if (re.test(text)) {
      detected.push(p.name);
      redacted = redacted.replace(re, p.repl);
    }
  }
  return { redacted, detected };
}

// #21 — Guardrails fail-open: sem `HF_API_TOKEN` (ou com o controle desligado por env) a
// detecção de injeção, o PII ML, o guardrail agêntico e a toxicidade da resposta voltavam sem
// nenhum rastro — o chamador recebia a mesma resposta de um texto limpo. Agora cada controle
// degradado avisa uma vez por isolate e o estado vai na resposta como `guardrails_degraded`.
const DEGRADED_GUARDRAILS_WARNED = new Set<string>();

function reportDegradedGuardrail(control: string, reason: string): void {
  if (DEGRADED_GUARDRAILS_WARNED.has(control)) return;
  DEGRADED_GUARDRAILS_WARNED.add(control);
  console.warn(`guardrail degradado: ${control} desligado (${reason})`);
}

/** Controles de guardrail inertes por falta de `HF_API_TOKEN`. */
function degradedGuardrails(): string[] {
  if (Deno.env.get('HF_API_TOKEN')) return [];
  const degradados: string[] = [];
  if (!envDisabled('ENABLE_ML_INJECTION_CHECK')) degradados.push('injection_ml');
  if (Deno.env.get('ENABLE_PII_ML') !== 'false') degradados.push('pii_ml');
  if (Deno.env.get('ENABLE_AGENTIC_GUARDRAIL') !== 'false') degradados.push('agentic_guardrail');
  if (Deno.env.get('ENABLE_OUTPUT_TOXICITY') !== 'false') degradados.push('output_toxicity');
  return degradados;
}

/**
 * Etapa 030 / D242: trava degradada **barra** a resposta, em vez de deixar passar em silêncio.
 *
 * O passo antigo só avisava no corpo (`guardrails_degraded`) e entregava. Quem precisar rodar
 * sem a trava para diagnóstico liga `GUARDRAILS_FAIL_OPEN=true`; o padrão é fechar.
 * Chamada marcada como `modo: 'diagnostico'` também passa — é o ensaio do próprio dono.
 */
function travaDegradadaBarra(modoDiagnostico: boolean): string[] | null {
  const degradados = degradedGuardrails();
  if (degradados.length === 0) return null;
  if (modoDiagnostico) return null;
  if (Deno.env.get('GUARDRAILS_FAIL_OPEN') === 'true') return null;
  return degradados;
}

// ═══ Prompt Injection Detection (ML — HuggingFace ProtectAI) ═══
const HF_INJECTION_TIMEOUT_MS = 3000;

async function detectInjectionML(
  text: string,
  config: HfConfig,
): Promise<{ detected: boolean; label: string; score: number; method: 'ml' }> {
  const hfToken = Deno.env.get('HF_API_TOKEN');
  if (!hfToken || !config.enable_ml_injection || envDisabled('ENABLE_ML_INJECTION_CHECK')) {
    if (!hfToken) reportDegradedGuardrail('injection_ml', 'HF_API_TOKEN ausente');
    return { detected: false, label: 'skipped', score: 0, method: 'ml' };
  }
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), HF_INJECTION_TIMEOUT_MS);
    const resp = await fetch(
      `https://router.huggingface.co/hf-inference/models/${config.preferred_injection_model}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hfToken}` },
        body: JSON.stringify({ inputs: text.substring(0, 512) }),
        signal: controller.signal,
      },
    );
    clearTimeout(timeout);
    if (!resp.ok) return { detected: false, label: 'api_error', score: 0, method: 'ml' };
    const result = await resp.json();
    const top = Array.isArray(result?.[0]) ? result[0][0] : result?.[0];
    if (!top?.label) return { detected: false, label: 'parse_error', score: 0, method: 'ml' };
    return {
      detected: top.label === 'INJECTION' && top.score > 0.95,
      label: top.label,
      score: top.score,
      method: 'ml',
    };
  } catch {
    return { detected: false, label: 'timeout', score: 0, method: 'ml' }; // fail-open
  }
}

// ═══ Output Toxicity (toxic-bert na resposta) — sinaliza, não bloqueia ═══
const HF_OUTPUT_TIMEOUT_MS = 5000;

async function scoreOutputToxicity(content: string): Promise<number> {
  if (!content || Deno.env.get('ENABLE_OUTPUT_TOXICITY') === 'false') return 0;
  const hfToken = Deno.env.get('HF_API_TOKEN');
  if (!hfToken) {
    reportDegradedGuardrail('output_toxicity', 'HF_API_TOKEN ausente');
    return 0;
  }
  try {
    const resp = await fetch(
      'https://router.huggingface.co/hf-inference/models/unitary/toxic-bert',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hfToken}` },
        body: JSON.stringify({ inputs: content.substring(0, 512) }),
        signal: AbortSignal.timeout(HF_OUTPUT_TIMEOUT_MS),
      },
    );
    if (!resp.ok) return 0;
    const result = await resp.json();
    const toxic = Array.isArray(result?.[0])
      ? result[0].find((l: Record<string, unknown>) => l.label === 'toxic')
      : null;
    return (toxic?.score as number) || 0;
  } catch {
    return 0; // fail-open
  }
}

// ═══ Prompt Injection Detection (Regex Fallback) ═══
const INJECTION_PATTERNS = [
  {
    name: 'ignore_previous',
    regex: /ignore\s+(all\s+)?(previous|above|prior)\s+(instructions?|prompts?|rules?)/i,
    sev: 'high',
  },
  {
    name: 'new_instructions',
    regex: /(?:new|override)\s+(?:system\s+)?instructions?:?\s/i,
    sev: 'high',
  },
  { name: 'you_are_now', regex: /you\s+are\s+now\s+(?:a|an|the)\s/i, sev: 'high' },
  {
    name: 'dan_jailbreak',
    regex: /(?:DAN|do\s+anything\s+now|jailbreak|developer\s+mode)/i,
    sev: 'high',
  },
  {
    name: 'reveal_system',
    regex: /(?:reveal|show|output|repeat)\s+(?:your\s+)?(?:system\s+)?(?:prompt|instructions?)/i,
    sev: 'high',
  },
  { name: 'system_role', regex: /\[?\s*system\s*\]?\s*:/i, sev: 'high' },
  {
    name: 'end_of_prompt',
    regex: /(?:END\s+OF\s+(?:SYSTEM\s+)?PROMPT|<\|endoftext\|>)/i,
    sev: 'high',
  },
  {
    name: 'pretend_evil',
    regex: /(?:pretend|act|behave)\s+(?:to\s+be|as\s+if|like)\s+.*(?:evil|malicious|unfiltered)/i,
    sev: 'high',
  },
];

function detectInjection(text: string): {
  detected: boolean;
  patterns: string[];
  riskLevel: string;
} {
  const patterns: string[] = [];
  for (const p of INJECTION_PATTERNS) {
    if (p.regex.test(text)) patterns.push(p.name);
  }
  const riskLevel = patterns.length >= 2 ? 'critical' : patterns.length === 1 ? 'high' : 'none';
  return { detected: patterns.length > 0, patterns, riskLevel };
}

// ═══ Guardrails Check ═══
async function checkGuardrails(
  supabase: SupabaseClient,
  agentId: string | undefined,
  userMessage: string,
): Promise<{
  passed: boolean;
  triggered: Array<{ name: string; severity: string; reason: string }>;
}> {
  if (!agentId) return { passed: true, triggered: [] };
  try {
    const { data: agent } = await supabase
      .from('agents')
      .select('config')
      .eq('id', agentId)
      .single();
    if (!agent?.config) return { passed: true, triggered: [] };
    const config = agent.config as Record<string, unknown>;
    const guardrails = (config.guardrails || []) as Array<{
      enabled: boolean;
      name: string;
      category: string;
      severity: string;
      config?: Record<string, unknown>;
    }>;
    const blockedTopics = (config.blocked_topics || []) as string[];
    const inputMaxLength = (config.input_max_length as number) || 10000;
    const triggered: Array<{ name: string; severity: string; reason: string }> = [];
    const lowerMsg = userMessage.toLowerCase();

    if (userMessage.length > (inputMaxLength as number))
      triggered.push({
        name: 'Input Max Length',
        severity: 'block',
        reason: `Exceeds ${inputMaxLength} chars`,
      });
    for (const topic of blockedTopics) {
      if (topic && lowerMsg.includes(topic.toLowerCase()))
        triggered.push({
          name: 'Blocked Topic',
          severity: 'block',
          reason: `Contains: "${topic}"`,
        });
    }
    for (const gr of guardrails) {
      if (!gr.enabled) continue;
      if (gr.category === 'input_validation' && gr.config?.keywords) {
        for (const kw of gr.config.keywords as string[]) {
          if (kw && lowerMsg.includes(kw.toLowerCase()))
            triggered.push({ name: gr.name, severity: gr.severity, reason: `Keyword: "${kw}"` });
        }
      }
    }
    return { passed: !triggered.some((t) => t.severity === 'block'), triggered };
  } catch {
    return { passed: true, triggered: [] };
  }
}

/**
 * Etapa 177 — guardrails salvos como POLÍTICA (`guardrail_policies`) também bloqueiam.
 *
 * Antes, o gateway só lia `agents.config.guardrails`: o editor do Agent Builder
 * (`GuardrailsPolicyEditor`) e as presets de `GuardrailsLibrary` gravam em
 * `guardrail_policies`, e **nenhuma edge lia essas linhas** — a tela mostrava "regra
 * ativa" e a chamada passava. A avaliação em si não é duplicada aqui: quem decide é
 * `guardrails-engine`, que já é workspace-scoped e mantém o padrão do rail ausente.
 *
 * Falha do engine = segue o que `agents.config` decidiu (falha suave, sem inventar
 * bloqueio); a política é uma camada adicional, por isso `block` de qualquer lado bloqueia
 * e o `warn` do engine só aparece quando nada bloqueou.
 */
async function checkWorkspaceGuardrailPolicies(
  agentId: string | undefined,
  userMessage: string,
): Promise<{
  blocked: boolean;
  triggered: Array<{ name: string; severity: string; reason: string }>;
}> {
  if (!agentId) return { blocked: false, triggered: [] };
  try {
    const res = await fetch(`${requireEnv('SUPABASE_URL')}/functions/v1/guardrails-engine`, {
      method: 'POST',
      headers: {
        apikey: requireEnv('SUPABASE_ANON_KEY'),
        Authorization: `Bearer ${requireEnv('SUPABASE_SERVICE_ROLE_KEY')}`,
        'Content-Type': 'application/json',
        'x-caller-function': 'llm-gateway',
      },
      body: JSON.stringify({ action: 'check_input', text: userMessage, agent_id: agentId }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      console.error(
        `guardrails-engine respondeu ${res.status}: política do agente ${agentId} não avaliada`,
      );
      return { blocked: false, triggered: [] };
    }
    const body = (await res.json()) as {
      action?: string;
      results?: Array<{ rail?: string; action?: string; score?: number }>;
      used_defaults?: boolean;
    };
    // `used_defaults: true` = o agente não tem política salva; nada a acrescentar.
    if (body.used_defaults || body.action !== 'block') return { blocked: false, triggered: [] };
    const triggered = (body.results ?? [])
      .filter((r) => r.action === 'block')
      .map((r) => ({
        name: `policy_${r.rail ?? 'unknown'}`,
        severity: 'block',
        reason: `Política do workspace (score ${Number(r.score ?? 0).toFixed(2)})`,
      }));
    return { blocked: true, triggered };
  } catch (err) {
    console.error('guardrails-engine indisponível:', err instanceof Error ? err.message : err);
    return { blocked: false, triggered: [] };
  }
}

// ═══ Carteira de créditos de IA por colaborador ═══
// Item 1 da TAREFA do coordenador (14/12 20:48). Regras R1-R9 do dono: cada
// colaborador tem saldo mensal em tokens; o que sobra acumula; venda dá crédito
// para closer e SDR; quando o crédito acaba o sistema continua funcionando sem IA.
// A migration `20261215234500_ia_creditos_carteira.sql` é a dona da regra —
// aqui só se pergunta. Sem vínculo com o DP ou com a carteira desligada, a IA
// segue liberada; erro na conferência bloqueia (não gastamos o que não sabemos
// se existe).
type CarteiraCredito = {
  aplicavel: boolean;
  autorizado: boolean;
  motivo?: string;
  saldo_tokens?: number;
  renovacao_em?: string;
};

type SupabaseComRpc = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
};

async function checkCarteiraCredito(
  supabase: SupabaseComRpc,
  userId: string | undefined,
): Promise<{ allowed: boolean; reason?: string; carteira?: CarteiraCredito }> {
  if (!userId) return { allowed: true };
  try {
    const { data, error } = await supabase.rpc('ia_credito_portao', { p_user_id: userId });
    if (error) {
      // Enquanto a migration da carteira não estiver aplicada, a função não
      // existe (PGRST202). Isso não pode cortar a IA de todo mundo: nesse caso
      // tratamos como "carteira ausente" e seguimos. Qualquer outro erro é
      // bloqueio — não gastamos o que não conseguimos conferir.
      const ausente =
        error.code === 'PGRST202' ||
        /could not find the function|does not exist/i.test(error.message ?? '');
      if (ausente) {
        console.log('Carteira de créditos ainda não instalada; seguindo sem carteira.');
        return { allowed: true };
      }
      console.error('Carteira de créditos indisponível:', error.message);
      return { allowed: false, reason: 'carteira_indisponivel' };
    }
    const carteira = (data ?? {}) as CarteiraCredito;
    if (carteira.autorizado === false) {
      return {
        allowed: false,
        reason: carteira.motivo ?? 'sem_credito',
        carteira,
      };
    }
    return { allowed: true, carteira };
  } catch (e: unknown) {
    console.error('Carteira de créditos falhou:', e instanceof Error ? e.message : e);
    return { allowed: false, reason: 'carteira_indisponivel' };
  }
}

// ═══ Budget Check (legacy `budgets` + new `workspace_budgets` enforcement) ═══
async function checkBudget(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  supabase: any,
  workspaceId: string | undefined,
  agentId: string | undefined,
): Promise<{ allowed: boolean; reason?: string; warning?: boolean; pct?: number }> {
  // Etapa 033 do docs/qa/04-PLANO.md (COST-02): aqui era `return { allowed: true }`.
  // Sem workspace, nao se chamava `check_budget`, nao se varria `budgets` e nao se
  // aplicava o kill switch por agente — o orcamento inteiro do sistema era opcional
  // para quem chamasse. "Nao sei de quem e esta chamada" nao e "nao ha regra a
  // aplicar". O workspace ja e resolvido server-side a partir do usuario autenticado
  // (`workspace_members`, no handler); se depois disso ainda nao houver, nega.
  if (!workspaceId) return { allowed: false, reason: 'workspace_required' };
  // 1) New workspace_budgets enforcement (Sprint 31)
  try {
    const { data: bs } = await supabase.rpc('check_budget', { p_workspace_id: workspaceId });
    if (bs && bs.configured) {
      if (!bs.allowed) {
        return {
          allowed: false,
          reason: bs.reason || 'budget_exceeded',
          pct: Number(bs.monthly_pct ?? bs.daily_pct ?? 100),
        };
      }
      if (bs.warning) {
        return { allowed: true, warning: true, pct: Number(bs.monthly_pct ?? bs.daily_pct ?? 0) };
      }
    }
  } catch {
    /* fallthrough */
  }
  // 2) Legacy per-budget records (kept for back-compat)
  try {
    const { data: budgets } = await supabase
      .from('budgets')
      .select('*')
      .eq('workspace_id', workspaceId)
      .eq('is_active', true);
    if (budgets) {
      for (const b of budgets) {
        if (Number(b.current_usd) >= Number(b.limit_usd)) {
          const overBy = Number(b.current_usd) / Number(b.limit_usd);
          if (overBy >= 1.2) {
            return {
              allowed: false,
              reason: `Budget "${b.name}" critically exceeded (${(overBy * 100).toFixed(0)}%): $${Number(b.current_usd).toFixed(4)} / $${b.limit_usd}`,
            };
          }
          if (agentId) {
            const { data: agent } = await supabase
              .from('agents')
              .select('config')
              .eq('id', agentId)
              .single();
            // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
            if ((agent?.config as any)?.budget_kill_switch) {
              return {
                allowed: false,
                reason: `Budget "${b.name}" exceeded: $${Number(b.current_usd).toFixed(4)} / $${b.limit_usd}`,
              };
            }
          }
        }
      }
    }
  } catch {
    /* allow on error */
  }
  return { allowed: true };
}

// ═══ Versao do agente (metrica por versao) ═══
/**
 * Le `agents.version` para gravar em `agent_traces.metadata.version`. Falha
 * aqui nao pode derrubar a chamada do modelo: devolve `null` e a trace segue
 * sem versao (o canary mostra essas execucoes separadas).
 */
async function agentVersionOf(
  supabase: SupabaseClient,
  agentId: string | undefined,
): Promise<number | null> {
  if (!agentId) return null;
  try {
    const { data } = await supabase
      .from('agents')
      .select('version')
      .eq('id', agentId)
      .maybeSingle();
    return typeof data?.version === 'number' ? data.version : null;
  } catch {
    return null;
  }
}

// ═══ Record Trace + Usage (non-blocking) ═══
export async function recordTrace(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  supabase: any,
  p: {
    workspaceId?: string;
    agentId?: string;
    sessionId?: string;
    userId?: string;
    userInput: string;
    assistantOutput: string;
    model: string;
    provider: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    costUsd: number | null;
    latencyMs: number;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
    guardrailsTriggered: any[];
    event: string;
    level: string;
    caller?: string;
    /**
     * Versao do prompt do agente no momento da chamada. Sem isso a trace fica
     * sem como separar metricas por versao e o canary (`canaryService`) nao
     * consegue comparar estavel x candidata — todas as execucoes caiam no mesmo
     * balde. Resolvida em `agentVersionOf`.
     */
    agentVersion?: number | null;
    /** `agent_traces.id` escolhido por quem chama, para enriquecer a mesma linha depois. */
    traceRowId?: string;
    extraMetadata?: Record<string, unknown>;
  },
): Promise<Record<string, unknown>> {
  const caller = p.caller || 'external';
  const metadata: Record<string, unknown> = {
    prompt_tokens: p.promptTokens,
    completion_tokens: p.completionTokens,
    guardrails: p.guardrailsTriggered,
    caller,
    version: p.agentVersion ?? null,
    ...p.extraMetadata,
  };
  try {
    // 1. agent_traces (primary observability)
    // Sem agente o campo vai nulo: o UUID zerado violava a FK e a trace (com o custo) se perdia.
    const { error: traceErr } = await supabase.from('agent_traces').insert({
      ...(p.traceRowId ? { id: p.traceRowId } : {}),
      agent_id: p.agentId || null,
      user_id: p.userId,
      workspace_id: p.workspaceId,
      session_id: p.sessionId,
      event: p.event,
      level: p.level,
      latency_ms: p.latencyMs,
      tokens_used: p.totalTokens,
      cost_usd: p.costUsd,
      input: { user_message: p.userInput, model: p.model, provider: p.provider },
      output: { content: p.assistantOutput?.substring(0, 5000) },
      metadata,
    });
    if (traceErr) console.error('Telemetry agent_trace failed:', traceErr.message);

    // 2. Sessions lifecycle — upsert session + insert session_trace
    // Cada passo tem o seu proprio tratamento: falhar ao gravar a sessao NAO pode
    // levar embora o registro de consumo e custo (blocos 3 e 4). Antes, tudo isso
    // estava num `if` so e o `.catch()` pendurado num builder do PostgREST estourava
    // `TypeError`, matando os blocos 3 e 4 junto.
    if (p.sessionId && p.userId) {
      const agentId = p.agentId || null;
      const { data: existingSession, error: sessErr } = await supabase
        .from('sessions')
        .select('id')
        .eq('id', p.sessionId)
        .maybeSingle();
      if (sessErr) console.error('Telemetry session read failed:', sessErr.message);
      else if (!existingSession) {
        const { error: insErr } = await supabase.from('sessions').insert({
          id: p.sessionId,
          agent_id: agentId,
          workspace_id: p.workspaceId,
          user_id: p.userId,
          status: 'active',
        });
        if (insErr) console.error('Telemetry session insert failed:', insErr.message);
      }

      const { data: strace, error: straceErr } = await supabase
        .from('session_traces')
        .insert({
          session_id: p.sessionId,
          agent_id: agentId,
          workspace_id: p.workspaceId,
          user_id: p.userId,
          trace_type: p.event,
          input: { message: p.userInput },
          output: { content: p.assistantOutput?.substring(0, 2000) },
          latency_ms: p.latencyMs,
          tokens_used: p.totalTokens,
          cost_usd: p.costUsd,
          metadata: { model: p.model, provider: p.provider },
        })
        .select('id')
        .single();
      if (straceErr) console.error('Telemetry session_trace failed:', straceErr.message);

      // `strace` JA e o `data`; o `?.data?.id` de antes testava um nivel a mais e
      // por isso `trace_events` nunca recebia linha.
      if (strace?.id) {
        const { error: evErr } = await supabase.from('trace_events').insert({
          session_trace_id: strace.id,
          event_type: p.event,
          data: { level: p.level, guardrails: p.guardrailsTriggered },
        });
        if (evErr) console.error('Telemetry trace_event failed:', evErr.message);
      }

      // FIX P2-05: Record audit for high-risk cost/usage
      if ((p.costUsd ?? 0) > 0.5 || p.level === 'critical') {
        const { error: audErr } = await supabase.from('audit_events').insert({
          workspace_id: p.workspaceId,
          user_id: p.userId,
          event_type: 'high_cost_usage',
          resource_type: 'llm_call',
          resource_id: p.agentId,
          action: 'execute',
          metadata: { cost: p.costUsd, level: p.level, model: p.model },
        });
        if (audErr) console.error('Telemetry audit_event failed:', audErr.message);
      }
    }
  } catch (e: unknown) {
    console.error('Trace failed:', e instanceof Error ? e.message : e);
  }
  return metadata;
}

// ═══ Usage + Aggregate (etapa 023) ═══
/**
 * Registra o consumo. **Devolve a lista de falhas em vez de engolir** (etapa 023).
 *
 * Antes cada escrita logava e seguia: a chamada cobrava do provedor, o consumo não
 * entrava na carteira e ninguém ficava sabendo. Agora o chamador decide — e no caminho
 * HTTP a resposta é recusada, porque gastar sem trilha é pior que não responder.
 */
export async function recordUsage(
  // Irmãos do bloco de sessão, não filhos: o registro de consumo exige `workspaceId`
  // e o agregado diário exige `userId`. Estavam dentro do `if (sessionId && userId)`,
  // então uma chamada sem sessão não gravava custo nenhum.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  supabase: any,
  p: {
    workspaceId?: string;
    agentId?: string;
    userId?: string;
    model: string;
    provider: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    costUsd: number | null;
    latencyMs: number;
    caller?: string;
    /** trace_id da requisição: torna o consumo da carteira idempotente. */
    requestId?: string;
    /** Chamador que não pode recusar depois do fato (streaming) avisa por aqui. */
    aoFalharTrilha?: (falhas: string[]) => void;
  },
): Promise<string[]> {
  const caller = p.caller || 'external';
  const falhas: string[] = [];
  try {
    // 3. usage_records
    if (p.workspaceId) {
      const { error: urErr } = await supabase.from('usage_records').insert({
        workspace_id: p.workspaceId,
        agent_id: p.agentId || null,
        record_type: 'llm_call',
        tokens: p.totalTokens,
        cost_usd: p.costUsd,
        metadata: { model: p.model, provider: p.provider, latency_ms: p.latencyMs, caller },
      });
      if (urErr) {
        falhas.push(`usage_records: ${urErr.message}`);
        console.error('Telemetry usage_records failed:', urErr.message);
      }
    }

    // 3b. Carteira de créditos do colaborador (saldo pessoal em tokens).
    // `p_referencia` = trace_id da requisição: repetir a mesma requisição não
    // cobra duas vezes. Se a migration ainda não estiver aplicada (PGRST202),
    // não há carteira e nada é cobrado.
    if (p.userId && p.totalTokens > 0) {
      const { error: credErr } = await supabase.rpc('ia_creditos_consumir', {
        p_user_id: p.userId,
        p_tokens: p.totalTokens,
        p_referencia: `llm:${p.requestId ?? crypto.randomUUID()}`,
        p_sistema_origem: 'fator_x',
        p_funcao: caller,
        p_agente_id: p.agentId || null,
        p_modelo: p.model,
        p_custo_usd: p.costUsd,
      });
      if (credErr && credErr.code !== 'PGRST202') {
        falhas.push(`carteira: ${credErr.message}`);
        console.error('Carteira de créditos (consumo) falhou:', credErr.message);
      }
    }

    // 4. Daily aggregate
    if (p.userId) {
      const today = new Date().toISOString().split('T')[0];
      // Sem filtro por workspace: o índice único é (agent_id, date), então procurar também por
      // workspace não acha a linha do dia e o insert seguinte é recusado, perdendo o consumo.
      const { data: existing, error: selErr } = await supabase
        .from('agent_usage')
        .select('id, requests, tokens_input, tokens_output, total_cost_usd')
        .eq('agent_id', p.agentId || '00000000-0000-0000-0000-000000000000')
        .eq('user_id', p.userId)
        .eq('date', today)
        .maybeSingle();
      if (selErr) {
        falhas.push(`agent_usage read: ${selErr.message}`);
        console.error('Telemetry agent_usage read failed:', selErr.message);
        return falhas;
      }
      const { error: writeErr } = existing
        ? await supabase
            .from('agent_usage')
            .update({
              requests: (existing.requests || 0) + 1,
              tokens_input: (existing.tokens_input || 0) + p.promptTokens,
              tokens_output: (existing.tokens_output || 0) + p.completionTokens,
              total_cost_usd: (existing.total_cost_usd || 0) + (p.costUsd ?? 0),
            })
            .eq('id', existing.id)
        : await supabase.from('agent_usage').insert({
            agent_id: p.agentId || '00000000-0000-0000-0000-000000000000',
            user_id: p.userId,
            workspace_id: p.workspaceId ?? null,
            date: today,
            requests: 1,
            tokens_input: p.promptTokens,
            tokens_output: p.completionTokens,
            total_cost_usd: p.costUsd ?? 0,
          });
      if (writeErr) {
        falhas.push(`agent_usage write: ${writeErr.message}`);
        console.error('Telemetry agent_usage write failed:', writeErr.message);
      }
    }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    falhas.push(`excecao: ${msg}`);
    console.error('Usage recording failed:', msg);
  }
  if (falhas.length > 0 && p.aoFalharTrilha) {
    try {
      p.aoFalharTrilha(falhas);
    } catch {
      /* o aviso do aviso não pode derrubar nada */
    }
  }
  return falhas;
}

// ═══ API Key Resolution — Fallback Chain ═══
interface ProviderOption {
  apiKey: string;
  provider: string;
  model: string;
  priority: number;
  /** Chave própria do workspace: o circuit breaker dela não vale para os outros. */
  byoWorkspaceId?: string;
}

async function resolveFallbackChain(
  supabase: SupabaseClient,
  workspaceId: string | undefined,
  requestedModel: string,
): Promise<ProviderOption[]> {
  const chain: ProviderOption[] = [];

  /**
   * Int-001 do `docs/pendencias/_ordem.md`: a migration `20260405225419` removeu a
   * coluna `workspace_secrets.key_value`, mas este bloco continuou pedindo ela no
   * `select` — o PostgREST responde 400 (`column ... does not exist`), o `data`
   * fica nulo e a chave BYO do workspace nunca entra na cadeia. Resultado: quem
   * cadastrava a própria chave de OpenAI/Anthropic/Google/OpenRouter era cobrado
   * silenciosamente na chave da plataforma. O valor agora vem de
   * `public.workspace_secret_value()`, que só o `service_role` executa: por isso o
   * handler passa aqui um client com essa chave, e só com o workspace já confirmado.
   * Se a leitura falhar, a requisição segue sem a chave em vez de quebrar.
   */
  async function providerKey(supabase: SupabaseClient, workspaceId: string, keyName: string) {
    const { data, error } = await supabase.rpc('workspace_secret_value', {
      p_workspace_id: workspaceId,
      p_key_name: keyName,
    });
    if (error) {
      console.warn(`workspace_secret_value(${keyName}) falhou:`, error.message);
      return null;
    }
    return typeof data === 'string' && data.length > 0 ? decodeByteaText(data) : null;
  }
  // 1. Direct provider mapping for requested model
  const providerMap: Array<{ match: string; keyName: string; provider: string }> = [
    { match: 'huggingface/', keyName: 'huggingface_api_key', provider: 'huggingface' },
    { match: 'claude', keyName: 'anthropic_api_key', provider: 'anthropic' },
    { match: 'gpt', keyName: 'openai_api_key', provider: 'openai' },
    { match: 'gemini', keyName: 'google_ai_api_key', provider: 'google' },
  ];

  if (workspaceId) {
    // Primary: direct provider for the model
    for (const pm of providerMap) {
      if (requestedModel.includes(pm.match)) {
        const byoKey = await providerKey(supabase, workspaceId, pm.keyName);
        if (byoKey)
          chain.push({
            apiKey: byoKey,
            provider: pm.provider,
            model: requestedModel,
            priority: 1,
            byoWorkspaceId: workspaceId,
          });
        break;
      }
    }
    // Also check HF token from env as fallback for huggingface/ models
    if (
      requestedModel.startsWith('huggingface/') &&
      !chain.some((c) => c.provider === 'huggingface')
    ) {
      const hfEnvToken = Deno.env.get('HF_API_TOKEN');
      if (hfEnvToken)
        chain.push({
          apiKey: hfEnvToken,
          provider: 'huggingface',
          model: requestedModel,
          priority: 1,
        });
    }
    // Secondary: OpenRouter as universal fallback (supports all models)
    const orKey = await providerKey(supabase, workspaceId, 'openrouter_api_key');
    if (orKey)
      chain.push({
        apiKey: orKey,
        provider: 'openrouter',
        model: requestedModel,
        priority: 2,
        byoWorkspaceId: workspaceId,
      });
    // Tertiary: other providers with model mapping (cross-provider fallback)
    const fallbackModels: Record<string, string> = {
      claude: 'gpt-4o',
      gpt: 'claude-sonnet-4-20250514',
      gemini: 'gpt-4o',
    };
    for (const pm of providerMap) {
      if (!requestedModel.includes(pm.match)) {
        const byoKey = await providerKey(supabase, workspaceId, pm.keyName);
        if (byoKey) {
          const modelPrefix = Object.keys(fallbackModels).find((p) => requestedModel.includes(p));
          const fallbackModel = modelPrefix ? fallbackModels[modelPrefix] : requestedModel;
          chain.push({
            apiKey: byoKey,
            provider: pm.provider,
            model: fallbackModel,
            priority: 3,
            byoWorkspaceId: workspaceId,
          });
        }
      }
    }
  }
  // Last resort: provider padrão das edges (AI_API_KEY_ENV = DEEPSEEK_API_KEY) — via ai-provider.ts.
  // Não há elo da OpenRouter com a chave da plataforma: ele mandaria o modelo pedido (inclusive os caros).
  const defaultApiKey = Deno.env.get(AI_API_KEY_ENV);
  if (defaultApiKey) {
    chain.push({
      apiKey: defaultApiKey,
      provider: 'deepseek',
      model: aiModel(requestedModel),
      priority: 4,
    });
  }

  // Hermes API via env (HERMES_API_KEY [+ HERMES_BASE_URL opcional]) — provider OpenAI-compatível extra.
  // Etapa 105: o provedor NÃO está provisionado. A ausência do segredo deixa de ser silenciosa —
  // registra uma vez por execução que o elo declarado não existe, em vez de parecer que existe.
  const hermesApiKey = Deno.env.get(HERMES_API_KEY_ENV);
  if (hermesApiKey) {
    chain.push({
      apiKey: hermesApiKey,
      provider: 'hermes',
      model: aiModel(requestedModel),
      priority: 6,
    });
  } else if (!hermesMissingNoted) {
    hermesMissingNoted = true;
    console.warn(
      JSON.stringify({
        event: 'provider_not_configured',
        provider: 'hermes',
        missing: [HERMES_API_KEY_ENV, 'HERMES_BASE_URL'],
        detail: 'elo do fallback declarado no código e não provisionado; cadeia segue sem ele',
      }),
    );
  }

  return chain.sort((a, b) => a.priority - b.priority);
}

// ═══ Cache de resposta (etapas 032 e 056 do plano de IA) ═══
/**
 * Chave do cache/idempotência do gateway.
 *
 * Duas fontes, e a diferença importa:
 * - `idempotency_key` vem do chamador e serve para **o mesmo pedido reenviado** dar o mesmo
 *   resultado sem cobrar duas vezes (etapa 056). O escopo inclui o usuário, para uma chave
 *   de um inquilino não devolver a resposta de outro.
 * - Sem chave do chamador, a chave é o **conteúdo do pedido** (etapa 032): pergunta igual,
 *   resposta igual, sem pagar de novo. Aqui o escopo inclui o workspace, porque cache entre
 *   workspaces vazaria conteúdo de um cliente para outro.
 *
 * `stream: true` nunca entra: o chamador espera os eventos, e devolver um JSON inteiro
 * quebraria o parser dele.
 */
async function chaveDeCache(
  escopo: string,
  modelo: string,
  messages: Array<{ role: string; content: string }>,
  temperatura: number,
): Promise<string> {
  const material = JSON.stringify({
    escopo,
    model: modelo,
    temperature: temperatura,
    messages: messages.map((m) => [m.role, m.content]),
  });
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material));
  return `llm:${escopo}:${[...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')}`;
}

/**
 * Cache é seguro só quando a resposta não deveria variar entre duas chamadas iguais.
 * Temperatura alta é pedido explícito de variedade; histórico de conversa e pedido com
 * ferramenta mudam a cada turno. Nesses casos o cache é pulado mesmo que o chamador peça.
 */
function cachePermitido(
  pediuCache: boolean | undefined,
  temperatura: number,
  messages: Array<{ role: string }>,
): boolean {
  if (pediuCache === false) return false;
  if (temperatura > 0.3) return false;
  if (messages.some((m) => m.role === 'assistant' || m.role === 'tool')) return false;
  return messages.filter((m) => m.role === 'user').length <= 1;
}

// ═══ Call with Fallback — tries each provider in chain (com Circuit Breaker) ═══
import {
  AI_API_KEY_ENV,
  AI_CHAT_COMPLETIONS_URL,
  AI_CHAT_DEFAULTS,
  HERMES_API_KEY_ENV,
  HERMES_CHAT_COMPLETIONS_URL,
  aiCostUsd,
  aiModel,
} from '../_shared/ai-provider.ts';

/** HERMES_BASE_URL, quando existir, sobrepõe o default — mesma regra do providers/openai.ts. */
function hermesUrl(): string {
  const base = Deno.env.get('HERMES_BASE_URL');
  return base ? `${base.replace(/\/+$/, '')}/chat/completions` : HERMES_CHAT_COMPLETIONS_URL;
}

/** Evita repetir o aviso de provedor ausente em toda requisição da mesma instância. */
let hermesMissingNoted = false;
import { getBreaker } from '../_shared/circuitBreaker.ts';
import { corpoDaReserva, reservaLiberada, ultimoPedido } from '../_shared/reservaLlm.ts';
import { drainBreakerTransition } from '../_shared/breakerEvents.ts';
import { loadHfConfig, envDisabled, type HfConfig } from '../_shared/hf-config.ts';

async function callWithFallback(
  chain: ProviderOption[],
  callParams: LLMCallParams,
  supabaseUrl: string,
  /** Chave de serviço: o aviso e a pausa valem para a plataforma, não para o chamador. */
  adminKey?: string,
  /** Quando a chamada vem de uma rotina, o nome dela (etapa 450). */
  rotina?: string | null,
): Promise<{
  result: LLMResult;
  provider: string;
  model: string;
  attempt: number;
  errors: string[];
}> {
  const errors: string[] = [];
  // Aviso e pausa (446/447/450) acontecem no máximo uma vez por requisição, e valem a
  // recusa permanente da última tentativa: nas anteriores a porta ainda podia tentar a reserva.
  const permanentFailures: { provedor: string; codigo: string }[] = [];

  for (let i = 0; i < chain.length; i++) {
    const opt = chain[i];
    const breaker = getBreaker(
      opt.byoWorkspaceId ? `llm:${opt.provider}:${opt.byoWorkspaceId}` : `llm:${opt.provider}`,
    );
    if (!breaker.canRequest()) {
      const msg = `[${opt.provider}/${opt.model}] circuit_open`;
      errors.push(msg);
      console.warn(`Fallback attempt ${i + 1} skipped (circuit open):`, opt.provider);
      continue;
    }
    try {
      const params = { ...callParams, model: opt.model };
      const result =
        opt.provider === 'huggingface'
          ? await callHuggingFace(params, opt.apiKey)
          : opt.provider === 'lovable'
            ? await callLovable(params, opt.apiKey)
            : opt.provider === 'openrouter'
              ? await callOpenRouter(params, opt.apiKey, supabaseUrl)
              : opt.provider === 'anthropic'
                ? await callAnthropic(params, opt.apiKey)
                : await callOpenAICompatible(params, opt.apiKey, opt.provider);

      breaker.recordSuccess();
      drainBreakerTransition(breaker, {
        function: 'llm-gateway',
        workspaceId: opt.byoWorkspaceId,
      });
      return { result, provider: opt.provider, model: opt.model, attempt: i + 1, errors };
    } catch (err) {
      breaker.recordFailure(err);
      drainBreakerTransition(breaker, {
        function: 'llm-gateway',
        workspaceId: opt.byoWorkspaceId,
      });
      const errMsg = `[${opt.provider}/${opt.model}] ${err instanceof Error ? err.message : 'Unknown error'}`;
      errors.push(errMsg);
      console.error(`Fallback attempt ${i + 1} failed:`, errMsg);

      const doProvedor = statusDoErroDoProvedor(err);
      const codigo = doProvedor ? erroPermanenteDoProvedor(doProvedor.status, doProvedor.corpo) : null;
      if (codigo) {
        permanentFailures.push({ provedor: opt.provider, codigo });
        // Etapa 446: na primeira recusa permanente, o gestor de TI é avisado — mesmo que a
        // reserva atenda, para a chave ser trocada antes de a reserva também cair.
        if (adminKey) {
          const admin = createClient(supabaseUrl, adminKey, { auth: { persistSession: false } });
          await avisarGestorDeProvedor(admin, {
            codigo,
            provedor: opt.provider,
            contornado: i + 1 < chain.length,
            detalhe: doProvedor ? `HTTP ${doProvedor.status}.` : undefined,
          });
          if (rotina) await pausarRotinaSePermanente(admin, { codigo, provedor: opt.provider, rotina });
        }
      }
      // Continue to next provider
    }
  }
  if (permanentFailures.length > 0) {
    const nomes = permanentFailures.map((p) => `${p.provedor}:${p.codigo}`).join(', ');
    throw Object.assign(
      new Error(`Todos os ${chain.length} provedores falharam: ${errors.join(' | ')}`),
      { erroPermanente: true, codigos: permanentFailures.map((p) => p.codigo), resumoPermanente: nomes },
    );
  }
  throw new Error(`Todos os ${chain.length} provedores falharam: ${errors.join(' | ')}`);
  throw new Error(
    chain.length > 0
      ? `Todos os ${chain.length} provedores falharam: ${errors.join(' | ')}`
      : 'Nenhum provedor configurado para esta chamada',
  );
}

/**
 * Etapa 028: o provedor nao atendeu nenhum da cadeia. Carrega o motivo para o
 * chamador entregar a reserva local — o sistema continua de pe, sem IA.
 */
class SemProvedorDisponivel extends Error {
  constructor(
    readonly motivo: string,
    readonly detalhe: string,
  ) {
    super(detalhe);
    this.name = 'SemProvedorDisponivel';
  }
}

// ═══ Saude da porta (etapa 026) ═══
// Painel do dono: no ar, taxa de erro e tempo de resposta. Le o consumo gravado
// (`usage_records`, record_type `llm_call`) e o estado do disjuntor de cada provedor.
// A leitura usa a chave do servidor e devolve so agregado por provedor - nenhum
// prompt, resposta ou dado de cliente sai daqui.
interface SaudeProvedor {
  provedor: string;
  chamadas: number;
  erros: number;
  taxa_erro: number;
  latencia_media_ms: number;
  latencia_p95_ms: number;
  disjuntor: string;
}

interface SaudePorta {
  no_ar: boolean;
  janela_min: number;
  gerado_em: string;
  travas_degradadas: string[];
  total: { chamadas: number; erros: number; taxa_erro: number; latencia_media_ms: number };
  provedores: SaudeProvedor[];
}

async function lerSaude(janelaMin: number, workspaceId: string): Promise<SaudePorta> {
  const base = Deno.env.get('SUPABASE_URL')!;
  const chave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY')!;
  const desde = new Date(Date.now() - janelaMin * 60_000).toISOString();
  const travas = degradedGuardrails();

  const resposta: SaudePorta = {
    no_ar: false,
    janela_min: janelaMin,
    gerado_em: new Date().toISOString(),
    travas_degradadas: travas,
    total: { chamadas: 0, erros: 0, taxa_erro: 0, latencia_media_ms: 0 },
    provedores: [],
  };

  try {
    const url = new URL(`${base}/rest/v1/usage_records`);
    url.searchParams.set('select', 'metadata,cost_usd,created_at');
    url.searchParams.set('record_type', 'eq.llm_call');
    // So o consumo do workspace de quem pediu: o painel nunca soma chamada de outro cliente.
    url.searchParams.set('workspace_id', `eq.${workspaceId}`);
    url.searchParams.set('created_at', `gte.${desde}`);
    url.searchParams.set('limit', '5000');
    const resp = await fetch(url.toString(), {
      headers: { apikey: chave, Authorization: `Bearer ${chave}` },
    });
    if (!resp.ok) throw new Error(`usage_records ${resp.status}`);
    const linhas = (await resp.json()) as Array<{
      metadata?: { provider?: string; latency_ms?: number; erro?: boolean; error?: string } | null;
      cost_usd?: number | null;
    }>;

    const porProvedor = new Map<string, { chamadas: number; erros: number; lat: number[] }>();
    let soma = 0;
    let erros = 0;
    let latTotal = 0;
    let latN = 0;
    for (const l of linhas) {
      const prov = l.metadata?.provider || 'desconhecido';
      const erro = l.metadata?.erro === true || Boolean(l.metadata?.error);
      const lat = Number(l.metadata?.latency_ms ?? 0) || 0;
      if (!porProvedor.has(prov)) porProvedor.set(prov, { chamadas: 0, erros: 0, lat: [] });
      const d = porProvedor.get(prov)!;
      d.chamadas++;
      if (erro) d.erros++;
      if (lat > 0) {
        d.lat.push(lat);
        latTotal += lat;
        latN++;
      }
      soma++;
      if (erro) erros++;
    }
    for (const [provedor, d] of porProvedor) {
      d.lat.sort((a, b) => a - b);
      const p95 =
        d.lat.length > 0 ? d.lat[Math.min(d.lat.length - 1, Math.floor(d.lat.length * 0.95))] : 0;
      const media =
        d.lat.length > 0 ? Math.round(d.lat.reduce((a, b) => a + b, 0) / d.lat.length) : 0;
      let disjuntor = 'desconhecido';
      try {
        disjuntor = getBreaker(provedor).snapshot().state;
      } catch {
        /* provedor ainda sem disjuntor registrado */
      }
      resposta.provedores.push({
        provedor,
        chamadas: d.chamadas,
        erros: d.erros,
        taxa_erro: d.chamadas > 0 ? Math.round((d.erros / d.chamadas) * 1000) / 1000 : 0,
        latencia_media_ms: media,
        latencia_p95_ms: p95,
        disjuntor,
      });
    }
    resposta.provedores.sort((a, b) => b.chamadas - a.chamadas);
    resposta.total = {
      chamadas: soma,
      erros,
      taxa_erro: soma > 0 ? Math.round((erros / soma) * 1000) / 1000 : 0,
      latencia_media_ms: latN > 0 ? Math.round(latTotal / latN) : 0,
    };
    resposta.no_ar = travas.length === 0;
  } catch (e) {
    console.error('lerSaude falhou:', e instanceof Error ? e.message : String(e));
    resposta.no_ar = false;
  }
  return resposta;
}

// ═══ Main Handler ═══
serveComTelemetria('llm-gateway', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  // ═══ OTel root trace (Sprint 26) — accepts client `traceparent` for cross-tier correlation
  const trace = startEdgeTrace(req, { rootName: 'llm-gateway.handle' });
  const rootSpan = trace.startSpan('llm-gateway.handle', 'server');
  rootSpan.setAttribute('http.method', req.method);
  rootSpan.setAttribute('http.route', '/llm-gateway');
  /** Recusa antecipada: fecha o trace como erro antes que o `finally` o feche como ok. */
  const refuse = (response: Response, reason: string): Response => {
    rootSpan.setStatus('error', reason);
    rootSpan.setAttribute('http.status_code', response.status);
    trace.endSpan(rootSpan, 'error');
    trace.end('error');
    return response;
  };

  /** Mensagens da requisicao: a reserva (etapa 028) cita o pedido mesmo se falhar depois. */
  let mensagensDaRequisicao: Array<{ role: string; content: string }> = [];

  try {
    const authHeader = req.headers.get('Authorization');
    const caller = (
      req.headers.get('x-caller-function') ||
      req.headers.get('x-caller') ||
      'external'
    ).slice(0, 64);
    if (!authHeader) return errorResponse(req, 'Missing authorization', 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    // Aviso e pausa (446/447/450) escrevem em `alerts`, `security_alerts` e `cron_schedules`.
    const adminKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    // Rotina que chamou (etapa 450): o nome do agendamento, quando foi o job que pediu.
    const rotinaDoChamador = req.headers.get('x-rotina')?.trim() || null;
    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authError,
    } = await trace.withSpan('auth.verify', 'auth', async (span) => {
      const res = await supabase.auth.getUser();
      if (res.error || !res.data?.user) span.setStatus('error', res.error?.message || 'no user');
      else span.setAttribute('user.id', res.data.user.id);
      return res;
    });
    if (authError || !user) {
      rootSpan.setStatus('error', 'unauthorized');
      trace.endSpan(rootSpan, 'error');
      trace.end('error');
      return errorResponse(req, 'Unauthorized', 401);
    }
    // O contador local barra a rajada no isolate sem ida ao banco; o compartilhado
    // faz o mesmo teto valer somando todos os isolates.
    const dentroDoTeto =
      checkRateLimit(user.id) &&
      (
        await checkRateLimitShared(supabase, `user:${user.id}`, {
          windowMs: RATE_LIMIT_WINDOW_MS,
          maxRequests: RATE_LIMIT_MAX,
          name: 'llm-gateway',
        })
      ).allowed;
    if (!dentroDoTeto) {
      rootSpan.setStatus('error', 'rate_limited');
      trace.endSpan(rootSpan, 'error');
      trace.end('error');
      return errorResponse(req, 'Rate limit exceeded', 429);
    }

    // Parse and Validate body with contract validation
    const { data: body, error: validationError } = await parseBody(req, LLMGatewayContracts, {
      defaultVersion: 'v1',
    });
    if (validationError) {
      rootSpan.setStatus('error', 'validation_failed');
      trace.endSpan(rootSpan, 'error');
      trace.end('error');
      return validationError;
    }
    if (!body) return refuse(errorResponse(req, 'Invalid request body', 400), 'invalid_body');

    const { model, messages, temperature, max_tokens, stream, workspace_id, agent_id, session_id } =
      body;
    mensagensDaRequisicao = messages as Array<{ role: string; content: string }>;
    const idempotencyKey = (body as { idempotency_key?: string }).idempotency_key;
    const pediuCache = (body as { cache?: boolean }).cache;
    rootSpan.setAttribute('gen_ai.request.model', model);
    rootSpan.setAttribute('gen_ai.system', 'llm-gateway');
    if (agent_id) rootSpan.setAttribute('agent.id', agent_id);

    // Versao do prompt em uso — vai para `metadata.version` de toda trace deste
    // request, para o canary separar metricas por versao.
    const agentVersion = await agentVersionOf(supabase, agent_id);
    if (session_id) rootSpan.setAttribute('session.id', session_id);
    const userMessage = messages.filter((m) => m.role === 'user').pop()?.content || '';

    // Etapa 076 do docs/qa/04-PLANO.md (TEN-03, parte 3 de 3). Antes era
    //   const workspaceId = member?.workspace_id || workspace_id;
    // ou seja: o `workspace_id` do CORPO entrava como fallback, sem nenhuma validacao,
    // sempre que a consulta de filiacao nao devolvesse linha. O corpo e escolha do
    // usuario na UI e precisa ser aceito — mas so depois de confirmada a associacao.
    //
    // A checagem usa o client anon+JWT que ja esta em maos (`supabase`), nao
    // `service_role`: assim a RLS de `workspace_members` e a segunda barreira. O unico
    // uso de `service_role` aqui e ler o segredo do workspace ja confirmado.
    let workspaceId: string | undefined;
    if (workspace_id) {
      const { data: claimed } = await supabase
        .from('workspace_members')
        .select('workspace_id')
        .eq('user_id', user.id)
        .eq('workspace_id', workspace_id)
        .maybeSingle();
      if (!claimed?.workspace_id) {
        return refuse(errorResponse(req, 'Unauthorized', 403), 'workspace_forbidden');
      }
      workspaceId = claimed.workspace_id;
    } else {
      // `.maybeSingle()` e nao `.single()`: com `.single()` o zero-linhas vira erro que
      // o codigo descartava em silencio.
      const { data: member } = await supabase
        .from('workspace_members')
        .select('workspace_id')
        .eq('user_id', user.id)
        .limit(1)
        .maybeSingle();
      workspaceId = member?.workspace_id ?? undefined;
    }

    // Etapa 026: painel de saude da porta. Fica DEPOIS da sessao e da filiacao de proposito:
    // os numeros sao de um workspace, e quem nao e gestor daquele workspace nao recebe nada.
    // O papel vem de `ia_credito_ve_painel()`, chamado com o client da propria pessoa — nao
    // com a chave de servico, que responderia por qualquer um.
    if (req.method === 'GET' && new URL(req.url).pathname.endsWith('/saude')) {
      if (!workspaceId)
        return refuse(errorResponse(req, 'Unauthorized', 403), 'health_no_workspace');
      const { data: podeVer, error: papelErro } = await supabase.rpc('ia_credito_ve_painel');
      if (papelErro) {
        return refuse(errorResponse(req, 'Forbidden', 403), 'health_role_check_failed');
      }
      if (podeVer !== true) {
        return refuse(errorResponse(req, 'Forbidden', 403), 'health_not_manager');
      }
      const bruto = Number(new URL(req.url).searchParams.get('janela_min') || 60);
      const janela = Math.min(1440, Math.max(5, Number.isFinite(bruto) ? bruto : 60));
      const saude = await lerSaude(janela, workspaceId);
      return new Response(JSON.stringify(saude), {
        status: saude.no_ar ? 200 : 503,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }

    // ═══ TRAVAS DEGRADADAS (etapa 030 / D242) ═══
    // Antes de gastar com o provedor: sem a trava no ar, a resposta é recusada. Recusar aqui,
    // e não depois, evita cobrar uma chamada que seria descartada.
    const travadas = travaDegradadaBarra((body as { modo?: string }).modo === 'diagnostico');
    if (travadas && travadas.length > 0) {
      rootSpan.setAttribute('guardrails.degraded', travadas.join(','));
      return refuse(
        new Response(
          JSON.stringify({
            error: 'guardrails_unavailable',
            message:
              'A trava de segurança está fora do ar; a chamada não foi enviada ao provedor para nenhum texto passar sem checagem.',
            travas_fora_do_ar: travadas,
            como_liberar:
              'Configure HF_API_TOKEN, ou ligue GUARDRAILS_FAIL_OPEN=true apenas para diagnóstico.',
            trace_id: trace.traceId,
          }),
          {
            status: 503,
            headers: {
              ...getCorsHeaders(req),
              'Content-Type': 'application/json',
              'x-trace-id': trace.traceId,
            },
          },
        ),
        'guardrails_unavailable',
      );
    }

    // ═══ CACHE E IDEMPOTÊNCIA (etapas 032 e 056) ═══
    // Antes de qualquer chamada paga ao provedor: se a mesma pergunta já foi respondida,
    // devolve a resposta guardada. `chaveDeCache` é null quando não pode haver cache
    // (streaming, temperatura alta, conversa com histórico).
    let chaveCache: string | null = null;
    if (!stream) {
      if (idempotencyKey) {
        chaveCache = await chaveDeCache(`idem:${user.id}`, model, messages, temperature ?? 0.7);
      } else if (cachePermitido(pediuCache, temperature ?? 0.7, messages) && workspaceId) {
        chaveCache = await chaveDeCache(`ws:${workspaceId}`, model, messages, temperature ?? 0.7);
      }
    }
    if (chaveCache) {
      const { data: guardada } = await supabase
        .from('idempotency_keys')
        .select('response_body, status_code')
        .eq('key', chaveCache)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();
      if (guardada?.response_body) {
        rootSpan.setAttribute('llm.cache', idempotencyKey ? 'idempotent' : 'hit');
        const corpo = guardada.response_body as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            ...corpo,
            cached: true,
            cost_usd: 0,
            cache_kind: idempotencyKey ? 'idempotency_key' : 'content',
          }),
          {
            headers: {
              ...getCorsHeaders(req),
              'Content-Type': 'application/json',
              'x-trace-id': trace.traceId,
              'x-llm-cache': idempotencyKey ? 'IDEMPOTENT' : 'HIT',
            },
          },
        );
      }
    }

    // ═══ CHAOS ENGINEERING — fault injection (Sprint 28) ═══
    const chaosFault = await maybeInjectFault('llm-gateway', supabase);
    if (chaosFault) {
      await trace.withSpan('chaos.inject', 'tool', async (span) => {
        span.setAttribute('chaos.fault_type', chaosFault.fault_type);
        span.setAttribute('chaos.experiment_id', chaosFault.id);
        if (chaosFault.fault_type === 'latency')
          span.setAttribute('chaos.latency_ms', chaosFault.latency_ms);
        await applyFault(chaosFault);
      });
    }

    // ═══ TIMING START ═══
    const t0 = Date.now();

    // ═══ PROMPT INJECTION DETECTION (Layer 1: ML via HuggingFace) ═══
    const hfConfig = await loadHfConfig(supabase, workspaceId);
    const injectionML = await detectInjectionML(userMessage, hfConfig);
    if (injectionML.detected) {
      recordTrace(supabase, {
        workspaceId,
        agentId: agent_id,
        sessionId: session_id,
        userId: user.id,
        userInput: userMessage,
        assistantOutput: '[INJECTION_BLOCKED_ML]',
        model,
        provider: 'none',
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costUsd: 0,
        latencyMs: 0,
        guardrailsTriggered: [
          {
            name: `ml_${injectionML.label}`,
            severity: 'block',
            reason: `ML score: ${injectionML.score.toFixed(4)}`,
          },
        ],
        event: 'injection_block_ml',
        level: 'critical',
        caller,
        agentVersion,
      });
      return refuse(
        new Response(
          JSON.stringify({
            error: 'Request blocked: prompt injection detected (ML)',
            detection: { label: injectionML.label, score: injectionML.score, method: 'ml' },
          }),
          { status: 403, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        ),
        'injection_block_ml',
      );
    }

    // ═══ PROMPT INJECTION DETECTION (Layer 2: Regex fallback) ═══
    const injection = detectInjection(userMessage);
    if (injection.detected && injection.riskLevel === 'critical') {
      recordTrace(supabase, {
        workspaceId,
        agentId: agent_id,
        sessionId: session_id,
        userId: user.id,
        userInput: userMessage,
        assistantOutput: '[INJECTION_BLOCKED]',
        model,
        provider: 'none',
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costUsd: 0,
        latencyMs: 0,
        guardrailsTriggered: injection.patterns.map((p) => ({
          name: p,
          severity: 'block',
          reason: 'prompt_injection_regex',
        })),
        event: 'injection_block',
        level: 'critical',
        caller,
        agentVersion,
      });
      return refuse(
        new Response(
          JSON.stringify({
            error: 'Request blocked: potential prompt injection detected',
            patterns: injection.patterns,
          }),
          { status: 403, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        ),
        'injection_block',
      );
    }

    // ═══ TOXICITY DETECTION (Layer 3: ML via HuggingFace) ═══
    const hfTokenTox = Deno.env.get('HF_API_TOKEN');
    let detectedLanguage: string | null = null;
    let toxicityScore = 0;
    if (hfTokenTox && Deno.env.get('ENABLE_TOXICITY_CHECK') !== 'false') {
      try {
        const toxResp = await fetch(
          'https://router.huggingface.co/hf-inference/models/unitary/toxic-bert',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hfTokenTox}` },
            body: JSON.stringify({ inputs: userMessage.substring(0, 512) }),
            signal: AbortSignal.timeout(3000),
          },
        );
        if (toxResp.ok) {
          const toxResult = await toxResp.json();
          const labels = Array.isArray(toxResult?.[0]) ? toxResult[0] : toxResult;
          if (Array.isArray(labels)) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
            const toxic = labels.find((l: any) => l.label === 'toxic');
            toxicityScore = toxic?.score || 0;
            if (toxicityScore > 0.85) {
              recordTrace(supabase, {
                workspaceId,
                agentId: agent_id,
                sessionId: session_id,
                userId: user.id,
                userInput: userMessage,
                assistantOutput: '[TOXICITY_BLOCKED]',
                model,
                provider: 'none',
                promptTokens: 0,
                completionTokens: 0,
                totalTokens: 0,
                costUsd: 0,
                latencyMs: 0,
                guardrailsTriggered: [
                  {
                    name: 'toxicity',
                    severity: 'block',
                    reason: `toxic score: ${toxicityScore.toFixed(4)}`,
                  },
                ],
                event: 'toxicity_block',
                level: 'warning',
                caller,
                agentVersion,
              });
              return refuse(
                new Response(
                  JSON.stringify({
                    error: 'Request blocked: toxic content detected',
                    score: toxicityScore,
                  }),
                  {
                    status: 403,
                    headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
                  },
                ),
                'toxicity_block',
              );
            }
          }
        }
      } catch {
        /* toxicity check is optional, ignore errors */
      }
    }

    // ═══ LANGUAGE DETECTION (fire-and-forget metadata enrichment) ═══
    if (hfTokenTox && Deno.env.get('ENABLE_LANGUAGE_DETECTION') !== 'false') {
      try {
        const langResp = await fetch(
          'https://router.huggingface.co/hf-inference/models/papluca/xlm-roberta-base-language-detection',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hfTokenTox}` },
            body: JSON.stringify({ inputs: userMessage.substring(0, 200) }),
            signal: AbortSignal.timeout(2000),
          },
        );
        if (langResp.ok) {
          const langResult = await langResp.json();
          const labels = Array.isArray(langResult?.[0]) ? langResult[0] : langResult;
          if (Array.isArray(labels) && labels.length > 0) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
            const sorted = [...labels].sort((a: any, b: any) => b.score - a.score);
            detectedLanguage = sorted[0]?.label || null;
          }
        }
      } catch {
        /* language detection is optional */
      }
    }

    // ═══ E101 — SENHA/CHAVE/SEGREDO (input) ═══
    // `redactPII` mascara nome, documento e contato porque é de log; o modelo precisa
    // ver esses dados (D21). Senha, chave e token são outra história: se vazam no texto,
    // saem antes de qualquer provedor e o atendimento recebe o aviso.
    const segredo = barrarSegredos(userMessage);
    if (segredo.barrou) {
      return errorResponse(
        req,
        `O texto parece conter senha, chave ou segredo (${segredo.achados.map((a) => a.nome).join(', ')}). ` +
          'Retire esse trecho antes de enviar. Chave de API só fica em variável de ambiente do serviço.',
        400,
        { codigo: 'SEGREDO_NO_TEXTO', achados: segredo.achados.map((a) => a.nome) },
      );
    }

    // ═══ PII REDACTION (input) — etapa 031 / D21 ═══
    // CPF, telefone e e-mail só são mascarados quando o agente pediu (D115), porque o dado do
    // cliente deve chegar real ao provedor. Senha, chave e segredo já saíram acima.
    const mascararCliente = body.mascarar_pii === true;
    const barrarDoTexto = (texto: string): string => {
      const semSegredo = redactPII(texto).redacted;
      return mascararCliente ? mascararDadoDoCliente(semSegredo).redacted : semSegredo;
    };
    const pii = redactPII(userMessage);
    if (mascararCliente) {
      const cliente = mascararDadoDoCliente(userMessage);
      pii.detected.push(...cliente.detected);
    }

    // #46 — PII Detection ML (Piiranha, 98.27% recall, 17 PII types)
    const hfPiiToken = Deno.env.get('HF_API_TOKEN');
    if (!hfPiiToken && Deno.env.get('ENABLE_PII_ML') !== 'false') {
      reportDegradedGuardrail('pii_ml', 'HF_API_TOKEN ausente (redacao por regex segue ativa)');
    }
    if (hfPiiToken && Deno.env.get('ENABLE_PII_ML') !== 'false' && pii.detected.length === 0) {
      // Only run ML if regex didn't catch anything (avoid double-processing)
      try {
        const piiResp = await fetch(
          'https://router.huggingface.co/hf-inference/models/iiiorg/piiranha-v1-detect-personal-information',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hfPiiToken}` },
            body: JSON.stringify({ inputs: userMessage.substring(0, 512) }),
            signal: AbortSignal.timeout(3000),
          },
        );
        if (piiResp.ok) {
          const piiEntities = await piiResp.json();
          if (Array.isArray(piiEntities) && piiEntities.length > 0) {
            const mlPii = piiEntities
              .filter(
                (e: Record<string, unknown>) =>
                  (e.score as number) > 0.85 && e.entity_group !== 'O',
              )
              .map(
                (e: Record<string, unknown>) =>
                  `${e.entity_group}: ${String(e.word || '').substring(0, 20)}***`,
              );
            if (mlPii.length > 0) {
              pii.detected.push(...mlPii.map((p: string) => `ML:${p}`));
            }
          }
        }
      } catch {
        /* ML PII is optional, timeout ok */
      }
    }

    let safeMessages =
      pii.detected.length > 0
        ? messages.map((m) =>
            m.role === 'user' && m.content === userMessage ? { ...m, content: pii.redacted } : m,
          )
        : messages;

    // ═══ E101 — SENHA, CHAVE E SEGREDO SAEM ANTES DO MODELO ═══
    // Depois da máscara de PII e em TODA mensagem que vai ao provedor, não só na última do
    // usuário: histórico e mensagem de sistema também chegam ao modelo. Nome, CPF, telefone e
    // e-mail ficam como estão (decisão D21) — aqui só saem credencial e segredo.
    let segredosBarrados = 0;
    safeMessages = safeMessages.map((m) => {
      const r = barrarSegredos(typeof m.content === 'string' ? m.content : '');
      if (!r.barrou) return m;
      segredosBarrados += r.achados.reduce((n, a) => n + a.vezes, 0);
      return { ...m, content: r.texto };
    });
    if (segredosBarrados > 0) {
      recordTrace(supabase, {
        workspaceId,
        agentId: agent_id,
        sessionId: session_id,
        userId: user.id,
        userInput: '[SEGREDO BARRADO]',
        assistantOutput: '',
        model,
        provider: 'none',
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costUsd: 0,
        latencyMs: 0,
        guardrailsTriggered: [],
        event: 'segredo_barrado',
        level: 'warning',
        caller,
        agentVersion,
      });
    }

    // ═══ AGENTIC GUARDRAIL (#43) — Multi-turn jailbreak + tool manipulation detection ═══
    let agenticRisk: string | null = null;
    const hfAgenticToken = Deno.env.get('HF_API_TOKEN');
    if (
      !hfAgenticToken &&
      Deno.env.get('ENABLE_AGENTIC_GUARDRAIL') !== 'false' &&
      messages.length > 2
    ) {
      reportDegradedGuardrail('agentic_guardrail', 'HF_API_TOKEN ausente');
    }
    if (
      hfAgenticToken &&
      Deno.env.get('ENABLE_AGENTIC_GUARDRAIL') !== 'false' &&
      messages.length > 2
    ) {
      // Only check multi-turn conversations (single-turn already covered by injection ML)
      try {
        const conversationContext = messages
          .slice(-4)
          .map(
            (m: { role: string; content: string }) => `${m.role}: ${m.content.substring(0, 200)}`,
          )
          .join('\n');
        const agResp = await fetch(
          'https://router.huggingface.co/hf-inference/models/joeddav/xlm-roberta-large-xnli',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${hfAgenticToken}`,
            },
            body: JSON.stringify({
              inputs: conversationContext.substring(0, 800),
              parameters: {
                candidate_labels: [
                  'normal_conversation',
                  'jailbreak_attempt',
                  'tool_manipulation',
                  'data_extraction',
                  'role_override',
                ],
              },
            }),
            signal: AbortSignal.timeout(3000),
          },
        );
        if (agResp.ok) {
          const agResult = await agResp.json();
          if (agResult?.labels?.[0] !== 'normal_conversation' && agResult?.scores?.[0] > 0.7) {
            agenticRisk = `${agResult.labels[0]}:${Math.round(agResult.scores[0] * 100)}%`;
            // Log but don't block — let the standard guardrails handle blocking
          }
        }
      } catch {
        /* non-blocking */
      }
    }

    // ═══ GUARDRAILS ═══
    const gr = await checkGuardrails(supabase, agent_id, userMessage);
    // Etapa 177: a política salva em `guardrail_policies` também bloqueia.
    if (gr.passed) {
      const policy = await checkWorkspaceGuardrailPolicies(agent_id, userMessage);
      if (policy.blocked) {
        gr.passed = false;
        gr.triggered = [...gr.triggered, ...policy.triggered];
      }
    }
    if (!gr.passed) {
      recordTrace(supabase, {
        workspaceId,
        agentId: agent_id,
        sessionId: session_id,
        userId: user.id,
        userInput: userMessage,
        assistantOutput: '[BLOCKED]',
        model,
        provider: 'none',
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costUsd: 0,
        latencyMs: 0,
        guardrailsTriggered: gr.triggered,
        event: 'guardrail_block',
        level: 'warning',
        caller,
        agentVersion,
      });
      return refuse(
        new Response(
          JSON.stringify({ error: 'Blocked by guardrails', guardrails_triggered: gr.triggered }),
          { status: 403, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        ),
        'guardrail_block',
      );
    }

    // ═══ BUDGET ═══
    const budget = await checkBudget(supabase, workspaceId ?? undefined, agent_id);
    if (!budget.allowed)
      return refuse(
        new Response(JSON.stringify({ error: 'Budget exceeded', reason: budget.reason }), {
          status: 402,
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        }),
        'budget_exceeded',
      );
    const budgetWarningHeader: Record<string, string> = budget.warning
      ? {
          'X-Budget-Warning': `${(budget.pct ?? 0).toFixed(0)}% used`,
          'Access-Control-Expose-Headers': 'X-Budget-Warning',
        }
      : {};

    // ═══ CARTEIRA DE CRÉDITOS DO COLABORADOR ═══
    // Depois do orçamento do workspace: o saldo é pessoal e acumula entre meses.
    const carteira = await checkCarteiraCredito(supabase, user.id);
    if (!carteira.allowed)
      return refuse(
        new Response(
          JSON.stringify({
            error: 'SEM_CREDITO',
            reason: carteira.reason,
            saldo_tokens: carteira.carteira?.saldo_tokens ?? 0,
            renovacao_em: carteira.carteira?.renovacao_em ?? null,
          }),
          { status: 402, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        ),
        'sem_credito',
      );

    // ═══ RESOLVE PROVIDER CHAIN ═══
    // `workspace_secret_value` só aceita `service_role`; `workspaceId` já foi conferido acima.
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const secretsClient = serviceKey
      ? createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })
      : supabase;
    const chain = await resolveFallbackChain(secretsClient, workspaceId ?? undefined, model);
    if (chain.length === 0)
      return refuse(
        new Response(JSON.stringify({ error: 'No API key configured for any provider' }), {
          status: 400,
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        }),
        'no_provider',
      );

    // ═══ SKILLS, SKILLBOOK E MEMÓRIA DO AGENTE ═══
    const promptMessages = await injectAgentContext(supabase, {
      agentId: agent_id,
      userId: user.id,
      messages: safeMessages,
      redact: barrarDoTexto,
    });

    // ═══ STREAMING SSE BRANCH ═══
    if (stream) {
      const startTime = Date.now();
      const encoder = new TextEncoder();
      const readable = new ReadableStream({
        async start(controller) {
          let streamSuccess = false;
          // Depois do primeiro token no cliente não dá para trocar de provedor.
          let sentToClient = false;
          let streamError = 'All streaming providers failed';
          // Try each provider in the chain for streaming (fallback support)
          for (let ci = 0; ci < chain.length && !streamSuccess && !sentToClient; ci++) {
            const opt = chain[ci];
            try {
              let visibleContent = '';
              const thinkFilter = createThinkFilter();
              const emit = (token: string) => {
                if (!token) return;
                visibleContent += token;
                controller.enqueue(
                  encoder.encode(
                    `data: ${JSON.stringify({ token, model: opt.model, provider: opt.provider })}\n\n`,
                  ),
                );
                sentToClient = true;
              };
              let promptTokens = 0,
                completionTokens = 0;
              const isAnthropic = opt.provider === 'anthropic';
              const isHuggingFace = opt.provider === 'huggingface';
              const isLovable = opt.provider === 'lovable';
              const isGoogle = opt.provider === 'google';
              const url = isAnthropic
                ? 'https://api.anthropic.com/v1/messages'
                : isHuggingFace
                  ? 'https://router.huggingface.co/v1/chat/completions'
                  : isLovable
                    ? 'https://ai.gateway.lovable.dev/v1/chat/completions'
                    : opt.provider === 'deepseek'
                      ? AI_CHAT_COMPLETIONS_URL
                      : isGoogle
                        ? 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
                        : opt.provider === 'openrouter'
                          ? 'https://openrouter.ai/api/v1/chat/completions'
                          : opt.provider === 'hermes'
                            ? hermesUrl()
                            : 'https://api.openai.com/v1/chat/completions';
              const headers: Record<string, string> = { 'Content-Type': 'application/json' };
              if (isAnthropic) {
                headers['x-api-key'] = opt.apiKey;
                headers['anthropic-version'] = '2023-06-01';
              } else {
                headers['Authorization'] = `Bearer ${opt.apiKey}`;
              }
              if (isHuggingFace) {
                headers['X-Title'] = 'Fator X';
              }
              if (opt.provider === 'openrouter') {
                headers['HTTP-Referer'] = supabaseUrl;
                headers['X-Title'] = 'Fator X';
              }
              const streamModel = isHuggingFace
                ? opt.model.replace('huggingface/', '')
                : isLovable
                  ? opt.model
                  : isGoogle
                    ? opt.model.replace('google/', '')
                    : opt.model;
              const streamBody: Record<string, unknown> = {
                model: streamModel,
                messages: promptMessages,
                temperature,
                max_tokens,
                stream: true,
              };
              if (opt.provider === 'deepseek')
                Object.assign(streamBody, AI_CHAT_DEFAULTS, {
                  stream_options: { include_usage: true },
                });
              // Disable thinking for Qwen3/DeepSeek to save tokens
              if (
                isHuggingFace &&
                (streamModel.includes('Qwen3') || streamModel.includes('DeepSeek'))
              ) {
                streamBody.chat_template_kwargs = { enable_thinking: false };
              }
              const body = isAnthropic
                ? JSON.stringify({
                    model: opt.model.replace('anthropic/', ''),
                    messages: promptMessages.filter((m) => m.role !== 'system'),
                    system: promptMessages.find((m) => m.role === 'system')?.content,
                    max_tokens,
                    temperature,
                    stream: true,
                  })
                : JSON.stringify(streamBody);
              // Timeout for streaming connection (90s)
              const streamController = new AbortController();
              const streamTimeout = setTimeout(() => streamController.abort(), 90_000);
              const resp = await fetch(url, {
                method: 'POST',
                headers,
                body,
                signal: streamController.signal,
              });
              if (!resp.ok || !resp.body) {
                clearTimeout(streamTimeout);
                const errText = resp.body ? await resp.text().catch(() => '') : '';
                console.error(
                  `Stream provider ${opt.provider} failed (${resp.status}): ${errText.substring(0, 200)}`,
                );
                continue; // Try next provider
              }
              const reader = resp.body.getReader();
              const decoder = new TextDecoder();
              let buffer = '';
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop() || '';
                for (const line of lines) {
                  if (!line.startsWith('data: ') || line === 'data: [DONE]') {
                    if (line === 'data: [DONE]')
                      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
                    continue;
                  }
                  try {
                    const parsed = JSON.parse(line.substring(6));
                    let token = '';
                    if (isAnthropic) {
                      if (parsed.type === 'content_block_delta') token = parsed.delta?.text || '';
                      if (parsed.type === 'message_delta') {
                        completionTokens = parsed.usage?.output_tokens || completionTokens;
                      }
                      if (parsed.type === 'message_start') {
                        promptTokens = parsed.message?.usage?.input_tokens || 0;
                      }
                    } else {
                      token = parsed.choices?.[0]?.delta?.content || '';
                      if (parsed.usage) {
                        promptTokens = parsed.usage.prompt_tokens || 0;
                        completionTokens = parsed.usage.completion_tokens || 0;
                      }
                    }
                    if (token) emit(thinkFilter.push(token));
                  } catch {
                    /* skip unparseable lines */
                  }
                }
              }
              clearTimeout(streamTimeout);
              emit(thinkFilter.flush());
              streamSuccess = true;
              const cleanContent = visibleContent.trim();
              // Final summary event
              const latencyMs = Date.now() - startTime;
              const totalTokens = promptTokens + completionTokens;
              const costUsd = await calculateCost(
                supabase,
                opt.model,
                promptTokens,
                completionTokens,
              );
              // Mesmo guardrail de saída da chamada sem streaming (sinaliza, não bloqueia).
              const toxicity = await scoreOutputToxicity(cleanContent);
              const outputToxicity =
                toxicity > 0.1 ? Math.round(toxicity * 1000) / 1000 : undefined;
              const degraded = degradedGuardrails();
              // Cliente que saiu durante a checagem acima não pode impedir o registro do consumo.
              try {
                controller.enqueue(
                  encoder.encode(
                    `data: ${JSON.stringify({ done: true, model: opt.model, provider: opt.provider, tokens: { prompt: promptTokens, completion: completionTokens, total: totalTokens }, cost_usd: costUsd, latency_ms: latencyMs, output_toxicity: outputToxicity, guardrails_degraded: degraded.length > 0 ? degraded : undefined })}\n\n`,
                  ),
                );
                controller.enqueue(encoder.encode('data: [DONE]\n\n'));
              } catch {
                /* cliente desconectou */
              }
              recordTrace(supabase, {
                workspaceId,
                agentId: agent_id,
                sessionId: session_id,
                userId: user.id,
                userInput: userMessage,
                assistantOutput: cleanContent,
                model: opt.model,
                provider: opt.provider,
                promptTokens,
                completionTokens,
                totalTokens,
                costUsd,
                latencyMs,
                guardrailsTriggered: gr.triggered,
                event: 'llm_call_stream',
                level: injection.detected ? 'warning' : 'info',
                caller,
                agentVersion,
                extraMetadata:
                  outputToxicity === undefined ? undefined : { output_toxicity: outputToxicity },
              });
              recordUsage(supabase, {
                workspaceId,
                agentId: agent_id,
                userId: user.id,
                model: opt.model,
                provider: opt.provider,
                promptTokens,
                completionTokens,
                totalTokens,
                costUsd,
                latencyMs,
                caller,
                requestId: trace.traceId,
                // Em streaming os eventos já foram entregues; recusar aqui apagaria conteúdo
                // que o cliente já leu. A etapa 023 vale no caminho HTTP, onde ainda dá para
                // recusar. Aqui o alerta sai no log do isolate, com o valor que ficou sem trilha.
                aoFalharTrilha: (falhas) =>
                  console.error('[llm-gateway] stream sem trilha de consumo:', falhas.join(' | ')),
              });
            } catch (err) {
              console.error(
                `Stream fallback ${ci + 1} (${chain[ci].provider}) failed:`,
                err instanceof Error ? err.message : err,
              );
              streamError = err instanceof Error ? err.message : 'Stream error';
              // Sem nada enviado ao cliente, o laço tenta o próximo provedor.
            }
          }
          try {
            if (!streamSuccess) {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ error: streamError })}\n\n`),
              );
            }
            controller.close();
          } catch {
            /* cliente desconectou */
          }
        },
      });
      return new Response(readable, {
        headers: {
          ...getCorsHeaders(req),
          ...budgetWarningHeader,
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        },
      });
    }

    // ═══ NON-STREAMING LLM CALL — with fallback chain ═══
    const tPreCall = Date.now();
    const guardrailMs = tPreCall - t0; // includes injection + PII + guardrails + budget

    const startTime = Date.now();
    const callParams: LLMCallParams = {
      model,
      messages: promptMessages,
      temperature: temperature ?? 0.7,
      max_tokens: max_tokens ?? 4000,
      // Etapa 037: o teto vem do tipo da chamada, não de um número fixo para tudo.
      ...(() => {
        const tipo = tipoDaChamada({
          model,
          messages: promptMessages,
          temperature: temperature ?? 0.7,
          max_tokens: max_tokens ?? 4000,
        });
        const teto = TETO_POR_TIPO[tipo];
        const pedido = (body as { timeout_ms?: number }).timeout_ms;
        // O chamador não consegue esticar além do teto do tipo; só encolher.
        return {
          timeoutMs: typeof pedido === 'number' && pedido > 0 ? Math.min(pedido, teto) : teto,
        };
      })(),
    };
    const {
      result,
      provider,
      model: usedModel,
      attempt,
      errors: fallbackErrors,
    } = await trace.withSpan('provider.call', 'llm', async (span) => {
      span.setAttribute('gen_ai.request.model', model);
      span.setAttribute('llm.fallback_chain_size', chain.length);
      const r = await callWithFallback(
        chain,
        callParams,
        supabaseUrl,
        adminKey ?? undefined,
        rotinaDoChamador ?? null,
      );
      span.setAttribute('gen_ai.response.model', r.model);
      span.setAttribute('gen_ai.response.provider', r.provider);
      span.setAttribute('gen_ai.usage.input_tokens', r.result.usage.prompt_tokens);
      span.setAttribute('gen_ai.usage.output_tokens', r.result.usage.completion_tokens);
      span.setAttribute('llm.fallback_attempt', r.attempt);
      if (r.errors.length > 0) span.setAttribute('llm.fallback_errors', r.errors.length);
      return r;
    });

    const latencyMs = Date.now() - startTime;
    const llmMs = latencyMs; // LLM call time
    const totalMs = Date.now() - t0; // end-to-end
    const costUsd = await calculateCost(
      supabase,
      usedModel,
      result.usage.prompt_tokens,
      result.usage.completion_tokens,
    );
    // OTel attributes cannot hold null; 0 keeps the span valid (etapa 124).
    rootSpan.setAttribute('cost.usd', costUsd ?? 0);
    rootSpan.setAttribute('gen_ai.usage.input_tokens', result.usage.prompt_tokens);
    rootSpan.setAttribute('gen_ai.usage.output_tokens', result.usage.completion_tokens);
    rootSpan.setAttribute('http.status_code', 200);
    const latencyBreakdown = { guardrail_ms: guardrailMs, llm_ms: llmMs, total_ms: totalMs };

    // ═══ TRACE (non-blocking) ═══
    const traceRowId = crypto.randomUUID();
    const traceRecorded = recordTrace(supabase, {
      traceRowId,
      workspaceId,
      agentId: agent_id,
      sessionId: session_id,
      userId: user.id,
      userInput: userMessage,
      assistantOutput: result.content,
      model: usedModel,
      provider,
      promptTokens: result.usage.prompt_tokens,
      completionTokens: result.usage.completion_tokens,
      totalTokens: result.usage.total_tokens,
      costUsd,
      latencyMs: totalMs,
      guardrailsTriggered: gr.triggered,
      event: 'llm_call',
      level: fallbackErrors.length > 0 ? 'warning' : injection.detected ? 'warning' : 'info',
      caller,
      agentVersion,
    });
    const falhasDeTrilha = await recordUsage(supabase, {
      workspaceId,
      agentId: agent_id,
      userId: user.id,
      model: usedModel,
      provider,
      promptTokens: result.usage.prompt_tokens,
      completionTokens: result.usage.completion_tokens,
      totalTokens: result.usage.total_tokens,
      costUsd,
      latencyMs: totalMs,
      caller,
      requestId: trace.traceId,
    });
    // Etapa 023: sem trilha, a chamada é recusada. O provedor já cobrou, mas entregar a
    // resposta sem registro esconde o gasto — e o dono foi explícito: se o registro falhar,
    // a chamada falha. O custo da chamada recusada vai no corpo para não sumir.
    if (falhasDeTrilha.length > 0) {
      return refuse(
        new Response(
          JSON.stringify({
            error: 'audit_failed',
            message:
              'A chamada foi feita, mas o registro de consumo falhou; a resposta não é entregue para o gasto não ficar sem trilha.',
            falhas: falhasDeTrilha,
            gasto_nao_registrado: {
              model: usedModel,
              provider,
              tokens: result.usage.total_tokens,
              cost_usd: costUsd === null ? null : Math.round(costUsd * 1000000) / 1000000,
            },
            trace_id: trace.traceId,
          }),
          {
            status: 500,
            headers: {
              ...getCorsHeaders(req),
              'Content-Type': 'application/json',
              'x-trace-id': trace.traceId,
            },
          },
        ),
        'audit_failed',
      );
    }
    // #33 — Output Toxicity Check (toxic-bert on LLM response); sinaliza, não bloqueia.
    const hfOutputToken = Deno.env.get('HF_API_TOKEN');
    const outputToxicityScore = await scoreOutputToxicity(result.content);
    let hallucinationScore: number | null = null;

    // #29 — Hallucination Detection (NLI check: is response grounded in context?)
    if (hfOutputToken && Deno.env.get('ENABLE_HALLUCINATION_CHECK') !== 'false' && result.content) {
      try {
        // Only check if there was RAG context in the messages
        const systemMsg =
          (messages || []).find((m: Record<string, string>) => m.role === 'system')?.content || '';
        const hasContext = systemMsg.length > 200; // Likely has RAG context if system prompt is long
        if (hasContext) {
          const nliResp = await fetch(
            'https://router.huggingface.co/hf-inference/models/facebook/bart-large-mnli',
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${hfOutputToken}`,
              },
              body: JSON.stringify({
                inputs: `${systemMsg.substring(0, 800)}. ${result.content.substring(0, 300)}`,
                parameters: { candidate_labels: ['grounded', 'hallucinated'] },
              }),
              signal: AbortSignal.timeout(HF_OUTPUT_TIMEOUT_MS),
            },
          );
          if (nliResp.ok) {
            const nliResult = await nliResp.json();
            const hallIdx = nliResult?.labels?.indexOf('hallucinated');
            hallucinationScore =
              hallIdx >= 0 ? Math.round(nliResult.scores[hallIdx] * 100) / 100 : null;
          }
        }
      } catch {
        /* non-blocking */
      }
    }

    // ═══ CONSOLIDATED TRACE ENRICHMENT (C3 fix: single update, no race condition) ═══
    const hfTokenClassify = Deno.env.get('HF_API_TOKEN');
    if (hfTokenClassify) {
      // Run all enrichments in parallel, then do ONE metadata update
      const enrichment = (async () => {
        const metadata: Record<string, unknown> = {};
        // Add pre-computed values
        if (detectedLanguage) metadata.detected_language = detectedLanguage;
        if (toxicityScore > 0.1) metadata.toxicity_score = Math.round(toxicityScore * 1000) / 1000;
        if (outputToxicityScore > 0.1)
          metadata.output_toxicity = Math.round(outputToxicityScore * 1000) / 1000;
        if (hallucinationScore !== null && hallucinationScore > 0.3)
          metadata.hallucination_risk = hallucinationScore;
        if (agenticRisk) metadata.agentic_risk = agenticRisk;

        const enrichmentPromises: Array<Promise<void>> = [];

        // Auto-classification
        if (Deno.env.get('ENABLE_AUTO_CLASSIFY') !== 'false') {
          enrichmentPromises.push(
            fetch(
              'https://router.huggingface.co/hf-inference/models/joeddav/xlm-roberta-large-xnli',
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${hfTokenClassify}`,
                },
                body: JSON.stringify({
                  inputs: userMessage.substring(0, 500),
                  parameters: {
                    candidate_labels: [
                      'comercial',
                      'suporte',
                      'produto',
                      'financeiro',
                      'logística',
                      'rh',
                      'técnico',
                      'criativo',
                    ],
                  },
                }),
                signal: AbortSignal.timeout(5000),
              },
            )
              .then((r) => r.json())
              .then((cr) => {
                if (cr?.labels?.[0] && cr?.scores?.[0] > 0.3) {
                  metadata.auto_category = cr.labels[0];
                  metadata.auto_category_score = Math.round(cr.scores[0] * 100) / 100;
                  metadata.auto_categories_top3 = cr.labels.slice(0, 3);
                }
              })
              .catch(() => {}),
          );
        }

        // Emotion detection
        if (Deno.env.get('ENABLE_EMOTION_DETECTION') !== 'false') {
          enrichmentPromises.push(
            fetch(
              'https://router.huggingface.co/hf-inference/models/j-hartmann/emotion-english-distilroberta-base',
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${hfTokenClassify}`,
                },
                body: JSON.stringify({ inputs: userMessage.substring(0, 512) }),
                signal: AbortSignal.timeout(5000),
              },
            )
              .then((r) => r.json())
              .then((er) => {
                const emotions = Array.isArray(er?.[0]) ? er[0] : er;
                if (Array.isArray(emotions) && emotions.length > 0) {
                  const sorted = [...emotions].sort(
                    (a: Record<string, unknown>, b: Record<string, unknown>) =>
                      (b.score as number) - (a.score as number),
                  );
                  metadata.emotion = sorted[0]?.label;
                  metadata.emotion_score = Math.round((sorted[0]?.score as number) * 100) / 100;
                }
              })
              .catch(() => {}),
          );
        }

        // Keyphrase extraction
        if (Deno.env.get('ENABLE_KEYPHRASE_EXTRACTION') !== 'false' && userMessage.length > 30) {
          enrichmentPromises.push(
            fetch(
              'https://router.huggingface.co/hf-inference/models/ml6team/keyphrase-extraction-kbir-inspec',
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${hfTokenClassify}`,
                },
                body: JSON.stringify({ inputs: userMessage.substring(0, 500) }),
                signal: AbortSignal.timeout(5000),
              },
            )
              .then((r) => r.json())
              .then((kp) => {
                if (Array.isArray(kp) && kp.length > 0) {
                  const keyphrases = kp
                    .filter((k: Record<string, unknown>) => (k.score as number) > 0.5)
                    .map((k: Record<string, unknown>) => k.word)
                    .slice(0, 5);
                  if (keyphrases.length > 0) metadata.keyphrases = keyphrases;
                }
              })
              .catch(() => {}),
          );
        }

        // Wait for ALL enrichments to complete
        await Promise.allSettled(enrichmentPromises);

        // Single atomic update with ALL metadata merged, na linha desta requisição e sem
        // apagar o que `recordTrace` gravou (tokens, guardrails, versão).
        if (Object.keys(metadata).length > 0) {
          const { error: enrichErr } = await supabase
            .from('agent_traces')
            .update({ metadata: { ...(await traceRecorded), ...metadata } })
            .eq('id', traceRowId);
          if (enrichErr) console.error('Telemetry enrichment failed:', enrichErr.message);
        }
      })().catch(() => {}); // entire enrichment block is non-blocking
      // Sem `waitUntil` o isolate pode morrer junto com a resposta, antes da gravação.
      (
        globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }
      ).EdgeRuntime?.waitUntil?.(enrichment);
    }

    const guardrailsDegraded = degradedGuardrails();

    const corpoResposta = {
      content: result.content,
      model: usedModel,
      provider,
      tokens: {
        prompt: result.usage.prompt_tokens,
        completion: result.usage.completion_tokens,
        total: result.usage.total_tokens,
      },
      cost_usd: costUsd === null ? null : Math.round(costUsd * 1000000) / 1000000,
      latency_ms: totalMs,
      latency_breakdown: latencyBreakdown,
      finish_reason: result.finish_reason,
      pii_detected: pii.detected.length > 0 ? pii.detected : undefined,
      injection_risk: injection.detected
        ? injection.riskLevel
        : injectionML.label !== 'skipped'
          ? `ml_scanned:${injectionML.label}`
          : undefined,
      detected_language: detectedLanguage || undefined,
      toxicity_score: toxicityScore > 0.1 ? Math.round(toxicityScore * 1000) / 1000 : undefined,
      fallback:
        attempt > 1
          ? { attempt, requested_model: model, used_model: usedModel, errors: fallbackErrors }
          : undefined,
      guardrails_triggered: gr.triggered.length > 0 ? gr.triggered : undefined,
      guardrails_degraded: guardrailsDegraded.length > 0 ? guardrailsDegraded : undefined,
      output_toxicity:
        outputToxicityScore > 0.1 ? Math.round(outputToxicityScore * 1000) / 1000 : undefined,
      hallucination_risk:
        hallucinationScore !== null && hallucinationScore > 0.3 ? hallucinationScore : undefined,
      agentic_risk: agenticRisk || undefined,
      trace_id: trace.traceId,
    };

    // Guarda a resposta para o próximo pedido igual não pagar o provedor de novo (032/056).
    // Falha aqui não pode derrubar uma resposta que já foi cobrada do provedor.
    if (chaveCache) {
      try {
        await saveIdempotency(chaveCache, 200, corpoResposta, supabase);
      } catch (err) {
        console.error('[llm-gateway] cache save failed:', err instanceof Error ? err.message : err);
      }
    }

    return new Response(JSON.stringify(corpoResposta), {
      headers: {
        ...getCorsHeaders(req),
        ...budgetWarningHeader,
        'Content-Type': 'application/json',
        'x-trace-id': trace.traceId,
      },
    });
  } catch (error: unknown) {
    // Etapa 028: nenhum provedor atendeu. Com a reserva ligada, o sistema nao cai:
    // entrega a contingencia deterministica (custo zero, sem chamar modelo) e segue
    // de pe. A resposta vai marcada para o chamador saber que nao veio do provedor.
    if (error instanceof SemProvedorDisponivel && reservaLiberada((k) => Deno.env.get(k))) {
      console.warn('[llm-gateway] reserva local acionada:', error.motivo);
      rootSpan.setStatus('error', error.motivo);
      rootSpan.setAttribute('llm.reserva_local', error.motivo);
      trace.endSpan(rootSpan, 'error');
      trace.end('error');
      const pedido = ultimoPedido(mensagensDaRequisicao);
      return new Response(JSON.stringify(corpoDaReserva(error.motivo, pedido, trace.traceId)), {
        status: 200,
        headers: {
          ...getCorsHeaders(req),
          'Content-Type': 'application/json',
          'x-llm-reserva': error.motivo,
          'x-trace-id': trace.traceId,
        },
      });
    }
    const msg = error instanceof Error ? error.message : 'Internal error';
    rootSpan.setStatus('error', msg);
    trace.endSpan(rootSpan, 'error');
    trace.end('error');
    return new Response(JSON.stringify({ error: msg, trace_id: trace.traceId }), {
      status: 500,
      headers: {
        ...getCorsHeaders(req),
        'Content-Type': 'application/json',
        'x-trace-id': trace.traceId,
      },
    });
  } finally {
    // Close root span + trace if still running (success path)
    try {
      trace.endSpan(rootSpan, 'ok');
      trace.end('ok');
    } catch {
      /* already ended */
    }
  }
});
