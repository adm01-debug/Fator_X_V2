import 'https://deno.land/x/xhr@0.1.0/mod.ts';
import { serveComTelemetria } from '../_shared/edgeTelemetry.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import {
  callLovable,
  LOVABLE_CHAT_COMPLETIONS_URL,
  criarFiltroDeBlocos,
  mascararPiiML,
  redactConversation,
  callOpenRouter,
  callAnthropic,
  callOpenAICompatible,
  callHuggingFace,
  type LLMCallParams,
  type LLMResult,
} from './providers.ts';
import {
  getCorsHeaders,
  handleCorsPreflight,
  parseBody,
  createAdminClient,
  errorResponse,
  requireEnv,
  exigirCota,
  workspaceDoUsuario,
  type RateLimitConfig,
} from '../_shared/mod.ts';
import { LLMGatewayContracts } from '../_shared/contracts.ts';
import { ehChamadaDeServico, identificarServico } from '../_shared/gatewayServico.ts';
import {
  acharDadoPessoal,
  acharInjecao,
  mascararDadoPessoal,
} from '../_shared/guardrailPatterns.ts';
import { workspaceSecrets } from '../_shared/workspaceSecrets.ts';
import { configDoAgente } from '../_shared/agentConfig.ts';
import { injectAgentContext } from './agent-context.ts';
import {
  criarAcumuladorDeChamadas,
  ferramentasAnthropic,
  ferramentasOpenAI,
} from './ferramentas.ts';
import {
  carregarAgenteDaChamada,
  escolherVariante,
  registrarExecucaoDoExperimento,
} from './variantes.ts';
import { startEdgeTrace } from '../_shared/otel.ts';
import { registrarIdentidade } from '../_shared/requestIdentity.ts';
import { maybeInjectFault, applyFault } from '../_shared/chaos.ts';

// CORS handled by _shared/cors.ts — dynamic origin whitelist
// corsHeaders removed — using getCorsHeaders(req) from _shared/cors.ts

// ═══ Rate Limiting ═══
// Contado no isolate e no Postgres (`exigirCota`): só em memória, o teto valia por instância ativa.
const COTA_POR_USUARIO: RateLimitConfig = {
  windowMs: 60_000,
  maxRequests: 30,
  name: 'llm-gateway',
};
/** Chamada de serviço não tem pessoa: a cota é do workspace, somando bot, agendador e cadência. */
const COTA_POR_WORKSPACE: RateLimitConfig = {
  windowMs: 60_000,
  maxRequests: 120,
  name: 'llm-gateway-servico',
};

/** Termina depois da resposta. Sem o `waitUntil` o isolate pode ser encerrado antes de gravar. */
function emSegundoPlano(trabalho: Promise<unknown>): void {
  const seguro = trabalho.catch((e: unknown) => {
    console.error('llm-gateway: tarefa pós-resposta falhou:', e instanceof Error ? e.message : e);
  });
  (
    globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }
  ).EdgeRuntime?.waitUntil?.(seguro);
}

// Validation logic removed — now using parseBody with LLMGatewayContracts

interface PrecoCadastrado {
  padrao: string;
  /** Cadastrado pelo workspace; falso = catálogo da plataforma. */
  doWorkspace: boolean;
  inputPricePerMToken: number;
  outputPricePerMToken: number;
}

const PRECOS_VALEM_MS = 5 * 60_000;
const precosPorWorkspace = new Map<string, { precos: PrecoCadastrado[]; ate: number }>();

/** Preços de `model_pricing` em vigor agora no workspace, do padrão mais específico ao mais curto. */
async function precosVigentes(
  supabase: SupabaseClient,
  workspaceId: string | undefined,
): Promise<PrecoCadastrado[]> {
  if (!workspaceId) return [];
  const guardado = precosPorWorkspace.get(workspaceId);
  if (guardado && guardado.ate > Date.now()) return guardado.precos;
  const agora = new Date().toISOString();
  const { data, error } = await supabase
    .from('model_pricing')
    .select('workspace_id, model_pattern, input_cost_per_1k, output_cost_per_1k, effective_from')
    // Do workspace, ou do catálogo da plataforma (sem dono).
    .or(`workspace_id.eq.${workspaceId},workspace_id.is.null`)
    .lte('effective_from', agora)
    .or(`effective_to.is.null,effective_to.gt.${agora}`)
    // Duas linhas em vigor para o mesmo padrão: vale a mais nova.
    .order('effective_from', { ascending: false });
  if (error) {
    console.error('model_pricing lookup falhou', error.message);
    return [];
  }
  const precos = (data ?? [])
    .map((p) => ({
      padrao: String(p.model_pattern ?? '').toLowerCase(),
      doWorkspace: !!p.workspace_id,
      inputPricePerMToken: Number(p.input_cost_per_1k) * 1000,
      outputPricePerMToken: Number(p.output_cost_per_1k) * 1000,
    }))
    .filter(
      (p) =>
        p.padrao &&
        Number.isFinite(p.inputPricePerMToken) &&
        Number.isFinite(p.outputPricePerMToken),
    )
    .sort(
      (a, b) => b.padrao.length - a.padrao.length || Number(b.doWorkspace) - Number(a.doWorkspace),
    );
  if (precosPorWorkspace.size >= 500) precosPorWorkspace.clear();
  precosPorWorkspace.set(workspaceId, { precos, ate: Date.now() + PRECOS_VALEM_MS });
  return precos;
}

// ═══ Cost Calculation from DB pricing ═══
// Every path converts to price per 1M tokens *before* multiplying, so the
// whole price layer speaks one unit. Returns null when the model has no price.
// Ordem: preço vigente que o workspace cadastrou para o modelo exato, depois a tabela do código, e
// por último o padrão parcial do banco (`gpt-4o` cobrindo uma variante sem preço próprio).
async function calculateCost(
  supabase: SupabaseClient,
  workspaceId: string | undefined,
  model: string,
  promptTokens: number,
  completionTokens: number,
): Promise<number | null> {
  const custoDoBanco = (p: PrecoCadastrado) =>
    (promptTokens / 1_000_000) * p.inputPricePerMToken +
    (completionTokens / 1_000_000) * p.outputPricePerMToken;
  const cadastrados = await precosVigentes(supabase, workspaceId);
  const id = model.toLowerCase();
  const exato = cadastrados.find((p) => p.padrao === id);
  if (exato) return custoDoBanco(exato);
  const providerCost = aiCostUsd(model, promptTokens, completionTokens);
  if (providerCost !== null) return providerCost;
  const parcial = cadastrados.find((p) => id.includes(p.padrao));
  if (parcial) return custoDoBanco(parcial);
  // No price registered: report the gap instead of inventing a number.
  console.warn(`calculateCost: modelo sem preço cadastrado — ${model}`);
  return null;
}

// ═══ PII Detection (Brazilian + International) — padrões em `_shared/guardrailPatterns.ts` ═══
function redactPII(text: string): { redacted: string; detected: string[] } {
  return { redacted: mascararDadoPessoal(text), detected: acharDadoPessoal(text) };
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

// ═══ Prompt Injection Detection (Regex Fallback) — padrões em `_shared/guardrailPatterns.ts` ═══
function detectInjection(text: string): {
  detected: boolean;
  patterns: string[];
  riskLevel: string;
} {
  const patterns = acharInjecao(text);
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
    const config = configDoAgente(agent.config);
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

interface RespostaDoEngine {
  action?: string;
  results?: Array<{ rail?: string; action?: string; score?: number }>;
  used_defaults?: boolean;
}

/** Consulta o `guardrails-engine`. `null` = não respondeu; a chamada segue com o que já se sabe. */
async function consultarGuardrailsEngine(corpo: {
  action: 'check_input' | 'check_output';
  text: string;
  agent_id: string;
}): Promise<RespostaDoEngine | null> {
  const res = await fetch(`${requireEnv('SUPABASE_URL')}/functions/v1/guardrails-engine`, {
    method: 'POST',
    headers: {
      apikey: requireEnv('SUPABASE_ANON_KEY'),
      Authorization: `Bearer ${requireEnv('SUPABASE_SERVICE_ROLE_KEY')}`,
      'Content-Type': 'application/json',
      'x-caller-function': 'llm-gateway',
    },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    console.error(
      `guardrails-engine respondeu ${res.status}: política do agente ${corpo.agent_id} não avaliada`,
    );
    return null;
  }
  return (await res.json()) as RespostaDoEngine;
}

const regrasQueBloquearam = (body: RespostaDoEngine) =>
  (body.results ?? [])
    .filter((r) => r.action === 'block')
    .map((r) => ({
      name: `policy_${r.rail ?? 'unknown'}`,
      severity: 'block',
      reason: `Política do workspace (score ${Number(r.score ?? 0).toFixed(2)})`,
    }));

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
  /** O agente tem política salva: a resposta dele também precisa ser conferida. */
  temPolitica: boolean;
}> {
  const semPolitica = { blocked: false, triggered: [], temPolitica: false };
  if (!agentId) return semPolitica;
  try {
    const body = await consultarGuardrailsEngine({ action: 'check_input', text: userMessage, agent_id: agentId }); // prettier-ignore
    if (!body) return semPolitica;
    const temPolitica = body.used_defaults === false;
    // `used_defaults: true` = o agente não tem política salva; nada a acrescentar.
    if (body.used_defaults || body.action !== 'block') return { ...semPolitica, temPolitica };
    return { blocked: true, triggered: regrasQueBloquearam(body), temPolitica };
  } catch (err) {
    console.error('guardrails-engine indisponível:', err instanceof Error ? err.message : err);
    return semPolitica;
  }
}

/**
 * A mesma política, nas regras de SAÍDA (segredo exposto, toxicidade, dado pessoal). Só para agente com
 * política salva: a tela oferecia "bloquear" nessas regras e nada conferia a resposta do modelo.
 */
async function conferirRespostaPelaPolitica(
  agentId: string,
  resposta: string,
): Promise<Array<{ name: string; severity: string; reason: string }>> {
  if (!resposta) return [];
  try {
    const body = await consultarGuardrailsEngine({
      action: 'check_output',
      text: resposta.slice(0, 50_000),
      agent_id: agentId,
    });
    return body?.action === 'block' ? regrasQueBloquearam(body) : [];
  } catch (err) {
    console.error('guardrails-engine indisponível:', err instanceof Error ? err.message : err);
    return [];
  }
}

const RESPOSTA_BLOQUEADA = 'Resposta bloqueada pela política de segurança do agente';

// ═══ Checagens da resposta que só sinalizam (toxicidade e resposta sem lastro) ═══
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

/** #29 — a resposta se apoia no contexto do prompt? `null` = não avaliado. */
async function scoreHallucination(systemMsg: string, content: string): Promise<number | null> {
  const hfToken = Deno.env.get('HF_API_TOKEN');
  // Prompt de sistema curto não traz contexto de RAG com que comparar.
  if (!hfToken || !content || systemMsg.length <= 200) return null;
  if (Deno.env.get('ENABLE_HALLUCINATION_CHECK') === 'false') return null;
  try {
    const resp = await fetch(
      'https://router.huggingface.co/hf-inference/models/facebook/bart-large-mnli',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hfToken}` },
        body: JSON.stringify({
          inputs: `${systemMsg.substring(0, 800)}. ${content.substring(0, 300)}`,
          parameters: { candidate_labels: ['grounded', 'hallucinated'] },
        }),
        signal: AbortSignal.timeout(HF_OUTPUT_TIMEOUT_MS),
      },
    );
    if (!resp.ok) return null;
    const result = await resp.json();
    const i = result?.labels?.indexOf('hallucinated') ?? -1;
    return i >= 0 ? Math.round(result.scores[i] * 100) / 100 : null;
  } catch {
    return null;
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
  userId: string | null,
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
    const { data: bs, error } = await supabase.rpc('check_budget', { p_workspace_id: workspaceId });
    // Mesma regra da carteira: não gastar o que não se conseguiu conferir. O erro era descartado e a
    // chamada seguia sem teto nenhum.
    if (error) {
      console.error('check_budget falhou:', error.message);
      return { allowed: false, reason: 'budget_check_unavailable' };
    }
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
  } catch (e) {
    console.error('check_budget falhou:', e instanceof Error ? e.message : e);
    return { allowed: false, reason: 'budget_check_unavailable' };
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
            if (configDoAgente(agent?.config).budget_kill_switch) {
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

// ═══ Record Trace + Usage (non-blocking) ═══
export async function recordTrace(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  supabase: any,
  p: {
    workspaceId?: string;
    agentId?: string;
    sessionId?: string;
    /** Nulo na chamada de serviço sem `on_behalf_of`. */
    userId?: string | null;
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
     * balde. Resolvida em `escolherVariante`.
     */
    agentVersion?: number | null;
    extraMetadata?: Record<string, unknown>;
  },
): Promise<{ id: string; metadata: Record<string, unknown> } | null> {
  const caller = p.caller || 'external';
  let gravada: { id: string; metadata: Record<string, unknown> } | null = null;
  try {
    // 1. agent_traces (primary observability)
    // Sem agente vai `null`: o UUID zerado viola a FK `agent_traces_agent_id_fkey` e a trace
    // (com o custo dela) se perdia inteira.
    const metadata = {
      prompt_tokens: p.promptTokens,
      completion_tokens: p.completionTokens,
      guardrails: p.guardrailsTriggered,
      caller,
      version: p.agentVersion ?? null,
      ...p.extraMetadata,
    };
    const { data: linha, error: traceErr } = await supabase
      .from('agent_traces')
      .insert({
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
      })
      .select('id')
      .single();
    if (traceErr) console.error('Telemetry agent_trace failed:', traceErr.message);
    else if (linha?.id) gravada = { id: linha.id, metadata };

    // 2. Sessions lifecycle — upsert session + insert session_trace
    // Cada passo tem o seu proprio tratamento: falhar ao gravar a sessao NAO pode
    // levar embora o registro de consumo e custo (blocos 3 e 4). Antes, tudo isso
    // estava num `if` so e o `.catch()` pendurado num builder do PostgREST estourava
    // `TypeError`, matando os blocos 3 e 4 junto.
    if (p.sessionId && (p.userId || p.workspaceId)) {
      const agentId = p.agentId || null;
      const { data: existingSession, error: sessErr } = await supabase
        .from('sessions')
        .select('id, workspace_id')
        .eq('id', p.sessionId)
        .maybeSingle();
      if (sessErr) console.error('Telemetry session read failed:', sessErr.message);
      else if (existingSession?.workspace_id && existingSession.workspace_id !== p.workspaceId) {
        // Quem grava é a `service_role`: sem esta conferência, um id de sessão alheio receberia o passo.
        console.error('Telemetry: sessão de outro workspace, passo não gravado');
        return gravada;
      } else if (!existingSession) {
        const { error: insErr } = await supabase.from('sessions').insert({
          id: p.sessionId,
          agent_id: agentId,
          user_id: p.userId,
          workspace_id: p.workspaceId,
          status: 'active',
        });
        if (insErr) console.error('Telemetry session insert failed:', insErr.message);
      }

      const { data: strace, error: straceErr } = await supabase
        .from('session_traces')
        .insert({
          session_id: p.sessionId,
          agent_id: agentId,
          user_id: p.userId,
          workspace_id: p.workspaceId,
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
          // `agent_id`: é por ele que a aba de observabilidade do agente filtra os eventos.
          data: { level: p.level, guardrails: p.guardrailsTriggered, agent_id: agentId },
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
  return gravada;
}

// ═══ Usage + Aggregate (non-blocking) ═══
// Irmaos do bloco de sessao, nao filhos: o registro de consumo exige `workspaceId`
// e o agregado diario exige `userId`. Estavam dentro do `if (sessionId && userId)`,
// entao uma chamada sem sessao nao gravava custo nenhum.
export async function recordUsage(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Edge Function: fronteira JSON dinâmica (Supabase/HTTP), tipagem estrita adiciona ruído sem ganho de segurança.
  supabase: any,
  p: {
    workspaceId?: string;
    agentId?: string;
    /** Nulo na chamada de serviço sem `on_behalf_of`: o gasto é do workspace. */
    userId?: string | null;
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
  },
) {
  const caller = p.caller || 'external';
  try {
    // 3. usage_records
    const custo = colunasDeCusto(p.costUsd);
    if (p.workspaceId) {
      const { error: urErr } = await supabase.from('usage_records').insert({
        workspace_id: p.workspaceId,
        user_id: p.userId ?? null,
        agent_id: p.agentId || null,
        record_type: 'llm_call',
        tokens: p.totalTokens,
        cost_usd: custo.cost_usd,
        metadata: {
          ...custo.metadata,
          model: p.model,
          provider: p.provider,
          latency_ms: p.latencyMs,
          caller,
        },
      });
      if (urErr) console.error('Telemetry usage_records failed:', urErr.message);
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
      if (credErr && credErr.code !== 'PGRST202')
        console.error('Carteira de créditos (consumo) falhou:', credErr.message);
    }

    // 4. Daily aggregate
    if (p.userId || p.workspaceId) {
      const today = new Date().toISOString().split('T')[0];
      // Sem agente vai nulo: o índice único é (agent_id, date), e com o UUID zerado só o primeiro
      // usuário do dia conseguia gravar. Pelo mesmo índice, a busca não filtra por workspace: a linha
      // antiga, sem workspace, não seria achada e o insert seguinte seria recusado.
      const consulta = supabase
        .from('agent_usage')
        .select('id, requests, tokens_input, tokens_output, total_cost_usd')
        .eq('date', today);
      const doAgente = p.agentId
        ? consulta.eq('agent_id', p.agentId)
        : consulta.is('agent_id', null).eq('workspace_id', p.workspaceId ?? null);
      const { data: existing, error: selErr } = await (
        p.userId ? doAgente.eq('user_id', p.userId) : doAgente.is('user_id', null)
      )
        .limit(1)
        .maybeSingle();
      if (selErr) {
        console.error('Telemetry agent_usage read failed:', selErr.message);
        return;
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
            agent_id: p.agentId || null,
            user_id: p.userId ?? null,
            workspace_id: p.workspaceId ?? null,
            date: today,
            requests: 1,
            tokens_input: p.promptTokens,
            tokens_output: p.completionTokens,
            total_cost_usd: p.costUsd ?? 0,
          });
      if (writeErr) console.error('Telemetry agent_usage write failed:', writeErr.message);
    }
  } catch (e: unknown) {
    console.error('Usage recording failed:', e instanceof Error ? e.message : e);
  }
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

const CHAVES_DOS_PROVEDORES = [
  'huggingface_api_key',
  'anthropic_api_key',
  'openai_api_key',
  'google_ai_api_key',
  'openrouter_api_key',
] as const;

/** Modelo de cada provedor quando a chave do cliente é de outro que não o do modelo pedido. */
const MODELO_EQUIVALENTE: Record<string, string> = {
  openai: 'gpt-4o',
  anthropic: 'claude-sonnet-4-6',
  google: 'gemini-2.5-pro',
};

async function resolveFallbackChain(
  supabase: SupabaseClient,
  workspaceId: string | undefined,
  requestedModel: string,
): Promise<ProviderOption[]> {
  const chain: ProviderOption[] = [];

  // Chave própria (BYO). `workspaceSecrets` confere que quem chama enxerga o workspace e só então lê
  // com a `service_role`, a única que alcança `workspace_secret_value()`. Lendo com o client do usuário
  // a RPC era recusada, e quem cadastrava a própria chave era cobrado em silêncio na da plataforma.
  const chaves: Partial<Record<(typeof CHAVES_DOS_PROVEDORES)[number], string>> = workspaceId
    ? await workspaceSecrets(supabase, workspaceId, CHAVES_DOS_PROVEDORES)
    : {};
  // 1. Direct provider mapping for requested model
  const providerMap: Array<{
    match: string;
    keyName: (typeof CHAVES_DOS_PROVEDORES)[number];
    provider: string;
  }> = [
    { match: 'huggingface/', keyName: 'huggingface_api_key', provider: 'huggingface' },
    { match: 'claude', keyName: 'anthropic_api_key', provider: 'anthropic' },
    { match: 'gpt', keyName: 'openai_api_key', provider: 'openai' },
    { match: 'gemini', keyName: 'google_ai_api_key', provider: 'google' },
  ];

  if (workspaceId) {
    // Primary: direct provider for the model
    const direto = providerMap.find((pm) => requestedModel.includes(pm.match));
    const chaveDireta = direto && chaves[direto.keyName];
    if (direto && chaveDireta) {
      chain.push({
        apiKey: chaveDireta,
        provider: direto.provider,
        model: requestedModel,
        priority: 1,
        byoWorkspaceId: workspaceId,
      });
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
    if (chaves.openrouter_api_key)
      chain.push({
        apiKey: chaves.openrouter_api_key,
        provider: 'openrouter',
        model: requestedModel,
        priority: 2,
        byoWorkspaceId: workspaceId,
      });
    // Tertiary: other providers with model mapping (cross-provider fallback). Só quando o pedido foi a
    // um desses provedores: mandar `deepseek-flash` para a OpenAI só gastaria uma tentativa.
    if (direto && MODELO_EQUIVALENTE[direto.provider]) {
      for (const pm of providerMap) {
        const chave = chaves[pm.keyName];
        const equivalente = MODELO_EQUIVALENTE[pm.provider];
        if (pm.provider === direto.provider || !chave || !equivalente) continue;
        chain.push({
          apiKey: chave,
          provider: pm.provider,
          model: equivalente,
          priority: 3,
          byoWorkspaceId: workspaceId,
        });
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

// ═══ Call with Fallback — tries each provider in chain (com Circuit Breaker) ═══
import {
  AI_API_KEY_ENV,
  AI_CHAT_COMPLETIONS_URL,
  AI_CHAT_DEFAULTS,
  HERMES_API_KEY_ENV,
  HERMES_CHAT_COMPLETIONS_URL,
  aiCostUsd,
  aiModel,
  colunasDeCusto,
} from '../_shared/ai-provider.ts';

/** HERMES_BASE_URL, quando existir, sobrepõe o default — mesma regra do providers/openai.ts. */
function hermesUrl(): string {
  const base = Deno.env.get('HERMES_BASE_URL');
  return base ? `${base.replace(/\/+$/, '')}/chat/completions` : HERMES_CHAT_COMPLETIONS_URL;
}

/** Evita repetir o aviso de provedor ausente em toda requisição da mesma instância. */
let hermesMissingNoted = false;
import { getBreaker } from '../_shared/circuitBreaker.ts';
import { drainBreakerTransition } from '../_shared/breakerEvents.ts';
import { loadHfConfig, envDisabled, type HfConfig } from '../_shared/hf-config.ts';

async function callWithFallback(
  chain: ProviderOption[],
  callParams: LLMCallParams,
  supabaseUrl: string,
): Promise<{
  result: LLMResult;
  provider: string;
  model: string;
  attempt: number;
  errors: string[];
}> {
  const errors: string[] = [];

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
      return {
        result,
        provider: opt.provider,
        model: result.model ?? opt.model,
        attempt: i + 1,
        errors,
      };
    } catch (err) {
      breaker.recordFailure(err);
      drainBreakerTransition(breaker, {
        function: 'llm-gateway',
        workspaceId: opt.byoWorkspaceId,
      });
      const errMsg = `[${opt.provider}/${opt.model}] ${err instanceof Error ? err.message : 'Unknown error'}`;
      errors.push(errMsg);
      console.error(`Fallback attempt ${i + 1} failed:`, errMsg);
      // Continue to next provider
    }
  }
  throw new Error(`Todos os ${chain.length} provedores falharam: ${errors.join(' | ')}`);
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
  // O stream termina depois da resposta: quem fecha a trace dele é o próprio stream.
  let encerraNoStream = false;

  try {
    const authHeader = req.headers.get('Authorization');
    const caller = (
      req.headers.get('x-caller-function') ||
      req.headers.get('x-caller') ||
      'external'
    ).slice(0, 64);
    if (!authHeader)
      return refuse(errorResponse(req, 'Missing authorization', 401), 'missing_authorization');

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    // Cliente de quem chamou. Na chamada de serviço vira o de `service_role`, depois de conferida.
    let supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const deServico = ehChamadaDeServico(req);
    let userId: string | null = null;

    if (!deServico) {
      const {
        data: { user },
        error: authError,
      } = await trace.withSpan('auth.verify', 'auth', async (span) => {
        const res = await supabase.auth.getUser();
        if (res.error || !res.data?.user) span.setStatus('error', res.error?.message || 'no user');
        else span.setAttribute('user.id', res.data.user.id);
        return res;
      });
      if (authError || !user)
        return refuse(errorResponse(req, 'Unauthorized', 401), 'unauthorized');
      userId = user.id;
      const semCota = await exigirCota(req, supabase, COTA_POR_USUARIO, userId);
      if (semCota) return refuse(semCota, 'rate_limited');
    }

    // Parse and Validate body with contract validation
    const { data: body, error: validationError } = await parseBody(req, LLMGatewayContracts, {
      defaultVersion: 'v1',
    });
    if (validationError) return refuse(validationError, 'validation_failed');
    if (!body) return refuse(errorResponse(req, 'Invalid request body', 400), 'invalid_body');

    const { model, messages, temperature, max_tokens, stream, workspace_id, agent_id, session_id } =
      body;
    // Só a v2 do contrato traz ferramentas.
    const { tools, tool_choice } = body as Pick<LLMCallParams, 'tools' | 'tool_choice'>;
    rootSpan.setAttribute('gen_ai.request.model', model);
    rootSpan.setAttribute('gen_ai.system', 'llm-gateway');
    if (agent_id) rootSpan.setAttribute('agent.id', agent_id);
    if (session_id) rootSpan.setAttribute('session.id', session_id);
    const userMessage = messages.filter((m) => m.role === 'user').pop()?.content || '';

    let workspaceId: string | undefined;
    if (deServico) {
      // Bot do Slack, agendador, cadência: sem pessoa logada, com o workspace dito e conferido.
      const servico = await identificarServico(req, body);
      if (!servico.ok) {
        return refuse(
          new Response(JSON.stringify({ error: servico.error }), {
            status: servico.status,
            headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
          }),
          'service_forbidden',
        );
      }
      ({ supabase, userId, workspaceId } = servico);
      const semCota = await exigirCota(
        req,
        supabase,
        COTA_POR_WORKSPACE,
        null,
        `workspace:${workspaceId}`,
      );
      if (semCota) return refuse(semCota, 'rate_limited');
    } else {
      // Gastar em nome de outra pessoa é só para servidor.
      if (body.on_behalf_of) {
        return refuse(errorResponse(req, 'Forbidden', 403), 'on_behalf_of_forbidden');
      }
      // Etapa 076 do docs/qa/04-PLANO.md (TEN-03, parte 3 de 3). Antes era
      //   const workspaceId = member?.workspace_id || workspace_id;
      // ou seja: o `workspace_id` do CORPO entrava como fallback, sem nenhuma validacao,
      // sempre que a consulta de filiacao nao devolvesse linha. O corpo e escolha do
      // usuario na UI e precisa ser aceito — mas so depois de confirmada a associacao.
      //
      // A checagem usa o client anon+JWT que ja esta em maos (`supabase`), nao
      // `service_role`: assim a RLS de `workspace_members` e a segunda barreira.
      workspaceId = (await workspaceDoUsuario(supabase, userId!, workspace_id)) ?? undefined;
      if (workspace_id && !workspaceId) {
        return refuse(errorResponse(req, 'Unauthorized', 403), 'workspace_forbidden');
      }
    }
    if (userId) registrarIdentidade(req, { userId, workspaceId });

    const agente = await carregarAgenteDaChamada(supabase, agent_id);
    // GUARD: a `service_role` ignora a RLS, então é aqui que o agente é preso ao workspace da chamada.
    if (deServico && agent_id && agente?.workspace_id !== workspaceId) {
      return refuse(
        new Response(JSON.stringify({ error: 'Agente não pertence ao workspace' }), {
          status: 403,
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        }),
        'agent_forbidden',
      );
    }
    // Versao do prompt em uso — vai para `metadata.version` de toda trace deste
    // request, para o canary separar metricas por versao.
    const variante = await escolherVariante(supabase, agente, {
      mensagens: messages,
      modelo: model,
      usuario: userId,
      sessao: session_id,
      versaoEscolhida: body.agent_version,
    });
    const agentVersion = variante.versao;
    const extraMetadata = variante.experimento
      ? { experiment_id: variante.experimento.id, variant: variante.experimento.variante }
      : undefined;

    // Trace e consumo são prova de gasto: quem grava é o servidor, não a sessão da pessoa, para o banco
    // poder fechar a escrita direta. Como a `service_role` ignora a RLS, o agente só entra no registro
    // quando é do workspace da chamada.
    const registro = deServico ? supabase : createAdminClient();
    const workspaceDoAgente = agente
      ? (agente.workspace_id ?? workspaceId)
      : agent_id &&
        (await registro.from('agents').select('workspace_id').eq('id', agent_id).maybeSingle()).data
          ?.workspace_id;
    const agenteDoRegistro =
      workspaceId && workspaceDoAgente === workspaceId ? agent_id : undefined;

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

    /**
     * `redacted` é o que vai ao provedor e o que fica no registro. Começa pela regex; adiante o
     * detector por modelo acrescenta o que achar.
     */
    const pii = redactPII(userMessage);

    /** Trace de chamada barrada antes do provedor: sem token e sem custo. */
    const registrarBloqueio = (b: {
      saida: string;
      evento: string;
      nivel: string;
      regras: Array<{ name: string; severity: string; reason: string }>;
    }) =>
      emSegundoPlano(
        recordTrace(registro, {
          workspaceId,
          agentId: agenteDoRegistro,
          sessionId: session_id,
          userId,
          userInput: pii.redacted,
          assistantOutput: b.saida,
          model,
          provider: 'none',
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          costUsd: 0,
          latencyMs: 0,
          guardrailsTriggered: b.regras,
          event: b.evento,
          level: b.nivel,
          caller,
          agentVersion,
          extraMetadata,
        }),
      );

    // ═══ TIMING START ═══
    const t0 = Date.now();

    // ═══ PROMPT INJECTION DETECTION (Layer 1: ML via HuggingFace) ═══
    const hfConfig = await loadHfConfig(supabase, workspaceId);
    const injectionML = await detectInjectionML(userMessage, hfConfig);
    if (injectionML.detected) {
      registrarBloqueio({
        saida: '[INJECTION_BLOCKED_ML]',
        evento: 'injection_block_ml',
        nivel: 'critical',
        regras: [
          {
            name: `ml_${injectionML.label}`,
            severity: 'block',
            reason: `ML score: ${injectionML.score.toFixed(4)}`,
          },
        ],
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
      registrarBloqueio({
        saida: '[INJECTION_BLOCKED]',
        evento: 'injection_block',
        nivel: 'critical',
        regras: injection.patterns.map((p) => ({
          name: p,
          severity: 'block',
          reason: 'prompt_injection_regex',
        })),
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
              registrarBloqueio({
                saida: '[TOXICITY_BLOCKED]',
                evento: 'toxicity_block',
                nivel: 'warning',
                regras: [
                  {
                    name: 'toxicity',
                    severity: 'block',
                    reason: `toxic score: ${toxicityScore.toFixed(4)}`,
                  },
                ],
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

    // ═══ PII REDACTION (input) ═══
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
            const mascarado = mascararPiiML(userMessage, piiEntities);
            pii.redacted = mascarado.redacted;
            pii.detected.push(...mascarado.detected);
          }
        }
      } catch {
        /* ML PII is optional, timeout ok */
      }
    }

    // O histórico passa pela regex; a última pergunta leva também o que o detector ML achou.
    const safeMessages = redactConversation(variante.mensagens, (text) =>
      text === userMessage ? pii.redacted : redactPII(text).redacted,
    );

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
    let temPolitica = false;
    // Etapa 177: a política salva em `guardrail_policies` também bloqueia.
    if (gr.passed) {
      const policy = await checkWorkspaceGuardrailPolicies(agent_id, userMessage);
      temPolitica = policy.temPolitica;
      if (policy.blocked) {
        gr.passed = false;
        gr.triggered = [...gr.triggered, ...policy.triggered];
      }
    }
    if (!gr.passed) {
      registrarBloqueio({
        saida: '[BLOCKED]',
        evento: 'guardrail_block',
        nivel: 'warning',
        regras: gr.triggered,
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
    if (budget.reason === 'budget_check_unavailable')
      return refuse(
        new Response(JSON.stringify({ error: 'Orçamento não pôde ser conferido, tente de novo' }), {
          status: 503,
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        }),
        'budget_check_unavailable',
      );
    if (!budget.allowed)
      return refuse(
        new Response(JSON.stringify({ error: 'Budget exceeded', reason: budget.reason }), {
          status: 402,
          headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
        }),
        'budget_exceeded',
      );
    // `Expose-Headers`: sem ele o navegador recebe o aviso e não deixa a tela ler.
    const budgetWarningHeader: Record<string, string> = budget.warning
      ? {
          'X-Budget-Warning': `${(budget.pct ?? 0).toFixed(0)}% used`,
          'Access-Control-Expose-Headers': 'X-Budget-Warning, x-trace-id',
        }
      : {};

    // ═══ CARTEIRA DE CRÉDITOS DO COLABORADOR ═══
    // Depois do orçamento do workspace: o saldo é pessoal e acumula entre meses.
    const carteira = await checkCarteiraCredito(supabase, userId);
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
    const chain = await resolveFallbackChain(supabase, workspaceId ?? undefined, variante.modelo);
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
      userId,
      messages: safeMessages,
      agente,
      redact: (text) => redactPII(text).redacted,
    });

    // ═══ CONSOLIDATED TRACE ENRICHMENT (C3 fix: single update, no race condition) ═══
    // Roda depois da resposta, com ou sem stream: nenhuma destas checagens segura quem está esperando.
    const enriquecerTrace = async (
      traceGravada: ReturnType<typeof recordTrace>,
      resposta: string,
    ): Promise<void> => {
      const metadata: Record<string, unknown> = {};
      const systemMsg = messages.find((m) => m.role === 'system')?.content ?? '';
      const [outputToxicityScore, hallucinationScore] = await Promise.all([
        scoreOutputToxicity(resposta),
        scoreHallucination(systemMsg, resposta),
      ]);
      // Add pre-computed values
      if (detectedLanguage) metadata.detected_language = detectedLanguage;
      if (toxicityScore > 0.1) metadata.toxicity_score = Math.round(toxicityScore * 1000) / 1000;
      if (outputToxicityScore > 0.1)
        metadata.output_toxicity = Math.round(outputToxicityScore * 1000) / 1000;
      if (hallucinationScore !== null && hallucinationScore > 0.3)
        metadata.hallucination_risk = hallucinationScore;
      if (agenticRisk) metadata.agentic_risk = agenticRisk;

      const hfTokenClassify = Deno.env.get('HF_API_TOKEN');
      if (hfTokenClassify) {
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
                  inputs: pii.redacted.substring(0, 500),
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
                body: JSON.stringify({ inputs: pii.redacted.substring(0, 512) }),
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
                body: JSON.stringify({ inputs: pii.redacted.substring(0, 500) }),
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
      }

      // Single atomic update with ALL metadata merged
      // Junta ao que `recordTrace` gravou e mira a linha DESTA chamada: antes o update trocava a
      // coluna inteira (sumiam tokens, guardrails e chamador) da trace mais recente do usuário.
      if (Object.keys(metadata).length === 0) return;
      const linha = await traceGravada;
      if (!linha) return;
      const { error } = await registro
        .from('agent_traces')
        .update({ metadata: { ...linha.metadata, ...metadata } })
        .eq('id', linha.id);
      if (error) console.error('Telemetry trace enrichment failed:', error.message);
    };

    /** Trace, consumo, experimento e enriquecimento da chamada que o provedor atendeu. */
    const registrarChamada = (c: {
      evento: string;
      nivel: string;
      resposta: string;
      model: string;
      provider: string;
      promptTokens: number;
      completionTokens: number;
      totalTokens: number;
      costUsd: number | null;
      latencyMs: number;
      regras: Array<{ name: string; severity: string; reason: string }>;
    }): void => {
      const consumo = {
        workspaceId,
        agentId: agenteDoRegistro,
        userId,
        model: c.model,
        provider: c.provider,
        promptTokens: c.promptTokens,
        completionTokens: c.completionTokens,
        totalTokens: c.totalTokens,
        costUsd: c.costUsd,
        latencyMs: c.latencyMs,
        caller,
      };
      const traceGravada = recordTrace(registro, {
        ...consumo,
        sessionId: session_id,
        userInput: pii.redacted,
        assistantOutput: redactPII(c.resposta).redacted,
        guardrailsTriggered: c.regras,
        event: c.evento,
        level: c.nivel,
        agentVersion,
        extraMetadata: {
          ...extraMetadata,
          // O modelo pedido só entra quando não foi ele que respondeu.
          ...(c.model === model ? {} : { requested_model: model }),
        },
      });
      emSegundoPlano(traceGravada);
      emSegundoPlano(recordUsage(registro, { ...consumo, requestId: trace.traceId }));
      emSegundoPlano(enriquecerTrace(traceGravada, c.resposta));
      const { experimento } = variante;
      if (experimento) {
        emSegundoPlano(
          traceGravada.then((linha) =>
            registrarExecucaoDoExperimento(registro, experimento, {
              ...consumo,
              success: true,
              traceId: linha?.id,
            }),
          ),
        );
      }
    };
    /** O provedor não respondeu: conta como falha da variante sorteada. */
    const registrarFalhaDoExperimento = (latencyMs: number): void => {
      if (!variante.experimento) return;
      emSegundoPlano(
        registrarExecucaoDoExperimento(registro, variante.experimento, {
          agentId: agenteDoRegistro,
          userId,
          workspaceId,
          latencyMs,
          costUsd: 0,
          promptTokens: 0,
          completionTokens: 0,
          success: false,
        }),
      );
    };

    // ═══ STREAMING SSE BRANCH ═══
    if (stream) {
      const startTime = Date.now();
      const encoder = new TextEncoder();
      encerraNoStream = true;
      const encerrarTrace = (status: 'ok' | 'error', motivo?: string) => {
        rootSpan.setAttribute('http.status_code', 200);
        if (motivo) rootSpan.setStatus('error', motivo);
        trace.endSpan(rootSpan, status);
        trace.end(status);
      };
      const readable = new ReadableStream({
        async start(controller) {
          // `encerrado`: o controller já foi fechado (com a resposta ou com o erro).
          let encerrado = false;
          // Quem fechou a janela não recebe mais nada, mas o provedor já cobrou: o laço segue até o
          // fim para registrar o consumo, sem começar outro provedor.
          let clienteSaiu = false;
          const escreverLinha = (linha: string) => {
            try {
              controller.enqueue(encoder.encode(`data: ${linha}\n\n`));
            } catch {
              clienteSaiu = true;
            }
          };
          const escrever = (evento: Record<string, unknown>) =>
            escreverLinha(JSON.stringify(evento));
          const fechar = () => {
            encerrado = true;
            if (!clienteSaiu) controller.close();
          };
          // Try each provider in the chain for streaming (fallback support)
          for (let ci = 0; ci < chain.length && !encerrado; ci++) {
            const opt = chain[ci];
            let streamTimeout: ReturnType<typeof setTimeout> | undefined;
            // Depois do primeiro token na tela, trocar de provedor repetiria a resposta.
            let enviouTexto = false;
            try {
              let fullContent = '';
              const filtro = criarFiltroDeBlocos();
              const chamadas = criarAcumuladorDeChamadas();
              const mostrar = (token: string) => {
                enviouTexto = true;
                escrever({ token, model: opt.model, provider: opt.provider });
              };
              // Agente com política salva: o texto espera a conferência. O que já foi para a tela não
              // volta, então conferir só no fim não bloquearia nada.
              const enviarTexto = (texto: string) => {
                if (!texto) return;
                fullContent += texto;
                if (!temPolitica) mostrar(texto);
              };
              let promptTokens = 0,
                completionTokens = 0;
              // Sem `usage` na resposta o consumo é desconhecido, não zero.
              let consumoMedido = false;
              const isAnthropic = opt.provider === 'anthropic';
              const isHuggingFace = opt.provider === 'huggingface';
              const isLovable = opt.provider === 'lovable';
              const isGoogle = opt.provider === 'google';
              const url = isAnthropic
                ? 'https://api.anthropic.com/v1/messages'
                : isHuggingFace
                  ? 'https://router.huggingface.co/v1/chat/completions'
                  : isLovable
                    ? LOVABLE_CHAT_COMPLETIONS_URL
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
                // Sem isto o provedor não manda o consumo no stream, e a chamada saía com custo zero.
                stream_options: { include_usage: true },
                ...ferramentasOpenAI({ tools, tool_choice }),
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
                    ...ferramentasAnthropic({ tools, tool_choice }),
                  })
                : JSON.stringify(streamBody);
              // Timeout for streaming connection (90s)
              const streamController = new AbortController();
              streamTimeout = setTimeout(() => streamController.abort(), 90_000);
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
                    continue; // `[DONE]` do provedor: o do gateway sai no fim, depois do resumo.
                  }
                  try {
                    const parsed = JSON.parse(line.substring(6));
                    let token = '';
                    if (isAnthropic) {
                      if (parsed.type === 'content_block_delta') token = parsed.delta?.text || '';
                      if (
                        parsed.type === 'content_block_start' &&
                        parsed.content_block?.type === 'tool_use'
                      ) {
                        const { id, name } = parsed.content_block;
                        chamadas.push([{ index: parsed.index, id, function: { name } }]);
                      }
                      if (parsed.delta?.type === 'input_json_delta') {
                        const pedaco = { arguments: parsed.delta.partial_json };
                        chamadas.push([{ index: parsed.index, function: pedaco }]);
                      }
                      if (parsed.type === 'message_delta') {
                        completionTokens = parsed.usage?.output_tokens || completionTokens;
                      }
                      if (parsed.type === 'message_start') {
                        promptTokens = parsed.message?.usage?.input_tokens || 0;
                        consumoMedido = true;
                      }
                    } else {
                      token = parsed.choices?.[0]?.delta?.content || '';
                      const pedacos = parsed.choices?.[0]?.delta?.tool_calls;
                      if (Array.isArray(pedacos)) chamadas.push(pedacos);
                      if (parsed.usage) {
                        consumoMedido = true;
                        promptTokens = parsed.usage.prompt_tokens || 0;
                        completionTokens = parsed.usage.completion_tokens || 0;
                      }
                    }
                    // Raciocínio e chamada de ferramenta do modelo não vão para a tela.
                    if (token) enviarTexto(filtro.push(token));
                  } catch {
                    /* skip unparseable lines */
                  }
                }
              }
              clearTimeout(streamTimeout);
              enviarTexto(filtro.fim());
              const cleanContent = fullContent.trim();
              const toolCalls = chamadas.fim();
              // Final summary event
              const latencyMs = Date.now() - startTime;
              const totalTokens = promptTokens + completionTokens;
              const costUsd = consumoMedido
                ? await calculateCost(
                    supabase,
                    workspaceId,
                    opt.model,
                    promptTokens,
                    completionTokens,
                  )
                : null;
              const bloqueios =
                temPolitica && agent_id
                  ? await conferirRespostaPelaPolitica(agent_id, cleanContent)
                  : [];
              // Antes de escrever na tela: quem fechou a janela no meio também gastou.
              registrarChamada({
                evento: bloqueios.length > 0 ? 'guardrail_block' : 'llm_call_stream',
                nivel: injection.detected || bloqueios.length > 0 ? 'warning' : 'info',
                resposta: cleanContent,
                model: opt.model,
                provider: opt.provider,
                promptTokens,
                completionTokens,
                totalTokens,
                costUsd,
                latencyMs,
                regras: [...gr.triggered, ...bloqueios],
              });
              if (bloqueios.length > 0) {
                escrever({ error: RESPOSTA_BLOQUEADA, guardrails_triggered: bloqueios });
                fechar();
                encerrarTrace('error', 'guardrail_block');
                break;
              }
              if (temPolitica && cleanContent) mostrar(cleanContent);
              const degradados = degradedGuardrails();
              escrever({
                done: true,
                model: opt.model,
                provider: opt.provider,
                requested_model: model,
                model_replaced: opt.model !== model,
                tool_calls: toolCalls,
                tokens: { prompt: promptTokens, completion: completionTokens, total: totalTokens },
                cost_usd: costUsd,
                latency_ms: latencyMs,
                guardrails_degraded: degradados.length > 0 ? degradados : undefined,
              });
              escreverLinha('[DONE]');
              fechar();
              rootSpan.setAttribute('gen_ai.response.model', opt.model);
              encerrarTrace('ok');
            } catch (err) {
              console.error(
                `Stream fallback ${ci + 1} (${chain[ci].provider}) failed:`,
                err instanceof Error ? err.message : err,
              );
              clearTimeout(streamTimeout);
              if (!encerrado && (enviouTexto || clienteSaiu || ci === chain.length - 1)) {
                // Falhou no meio da resposta, ou era o último da cadeia: avisa e fecha.
                registrarFalhaDoExperimento(Date.now() - startTime);
                encerrarTrace('error', err instanceof Error ? err.message : 'stream_error');
                escrever({ error: err instanceof Error ? err.message : 'Stream error' });
                fechar();
              }
              // Otherwise continue to next provider
            }
          }
          if (!encerrado) {
            registrarFalhaDoExperimento(Date.now() - startTime);
            encerrarTrace('error', 'all_providers_failed');
            escrever({ error: 'All streaming providers failed' });
            fechar();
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
      model: variante.modelo,
      messages: promptMessages,
      temperature: temperature ?? 0.7,
      max_tokens: max_tokens ?? 4000,
      tools,
      tool_choice,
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
      const r = await callWithFallback(chain, callParams, supabaseUrl).catch((e) => {
        registrarFalhaDoExperimento(Date.now() - startTime);
        throw e;
      });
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
      workspaceId,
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

    const bloqueios =
      temPolitica && agent_id ? await conferirRespostaPelaPolitica(agent_id, result.content) : [];

    // ═══ TRACE (non-blocking) ═══
    registrarChamada({
      evento: bloqueios.length > 0 ? 'guardrail_block' : 'llm_call',
      nivel:
        fallbackErrors.length > 0 || injection.detected || bloqueios.length > 0
          ? 'warning'
          : 'info',
      resposta: result.content,
      model: usedModel,
      provider,
      promptTokens: result.usage.prompt_tokens,
      completionTokens: result.usage.completion_tokens,
      totalTokens: result.usage.total_tokens,
      costUsd,
      latencyMs: totalMs,
      regras: [...gr.triggered, ...bloqueios],
    });

    if (bloqueios.length > 0) {
      return refuse(
        new Response(
          JSON.stringify({ error: RESPOSTA_BLOQUEADA, guardrails_triggered: bloqueios }),
          { status: 403, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } },
        ),
        'guardrail_block_output',
      );
    }

    const guardrailsDegraded = degradedGuardrails();

    return new Response(
      JSON.stringify({
        content: result.content,
        tool_calls: result.tool_calls,
        model: usedModel,
        provider,
        // Quem escolheu um modelo precisa saber quando foi outro que respondeu.
        requested_model: model,
        model_replaced: usedModel !== model,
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
        agentic_risk: agenticRisk || undefined,
        budget_warning_pct: budget.warning ? (budget.pct ?? 0) : undefined,
        trace_id: trace.traceId,
      }),
      {
        headers: {
          ...getCorsHeaders(req),
          ...budgetWarningHeader,
          'Content-Type': 'application/json',
          'x-trace-id': trace.traceId,
        },
      },
    );
  } catch (error: unknown) {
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
    // Close root span + trace if still running (success path). O stream fecha a dele no fim.
    if (!encerraNoStream) {
      try {
        trace.endSpan(rootSpan, 'ok');
        trace.end('ok');
      } catch {
        /* already ended */
      }
    }
  }
});
