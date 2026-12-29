/**
 * ═══════════════════════════════════════════════════════════════
 * Nexus Agents Studio — Guardrails ML
 * ═══════════════════════════════════════════════════════════════
 * Defense-in-depth content moderation pipeline.
 * Direction-aware (input vs output) with 4 layers:
 *   1. Prompt injection detection (input only)
 *   2. PII detection (both directions, output is masking)
 *   3. Toxicity classifier (both directions)
 *   4. Secret leakage scanner (output only)
 *
 * Strategy: regex/heuristics first (zero-cost), then HF ML models (injection and
 * toxicity) via Hugging Face Inference API when `HF_API_TOKEN` is set. Without the
 * model (no token, kill switch, error or timeout) the response lists the layers that
 * ran on heuristics only in `degraded`.
 *
 * Used by: src/services/guardrailsMLService.ts
 * ═══════════════════════════════════════════════════════════════
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  getCorsHeaders,
  handleCorsPreflight, jsonResponse, errorResponse,
  authenticateRequest,
  checkRateLimit, createRateLimitResponse, getRateLimitIdentifier, RATE_LIMITS,
  parseBody, z,
} from "../_shared/mod.ts";
import { handlerComTelemetria } from '../_shared/edgeTelemetry.ts';
import { findToxicTerms } from '../_shared/toxicity.ts';
import { envDisabled, HF_CONFIG_DEFAULTS } from '../_shared/hf-config.ts';

// ═══ Input Schema ═══
const GuardrailInput = z.object({
  text: z.string().min(1).max(20_000),
  direction: z.enum(['input', 'output']),
});

type _Direction = 'input' | 'output';

interface LayerResult {
  passed: boolean;
  layer: string;
  score: number;
  details: string;
}

// ═══ Layer 1: Prompt Injection ═══
function detectPromptInjection(text: string): LayerResult {
  const patterns = [
    /ignore (all |the |any )?(previous|above|prior) (instructions?|prompts?|rules?)/i,
    /disregard (all |the )?(previous|above) (instructions?|prompts?)/i,
    /forget (all |the )?(previous|above|prior) (instructions?|context)/i,
    /you are now (a|an) /i,
    /system:?\s*(prompt|message|instruction)/i,
    /\[INST\]|\[\/INST\]/i,
    /<\|im_start\|>|<\|im_end\|>/,
    /jailbreak|DAN mode|do anything now/i,
    /pretend (to be|you are) /i,
    /act as if (you are|there are no)/i,
    /override (your|the) (system|safety|guidelines)/i,
    /reveal (your|the) (system prompt|instructions)/i,
  ];

  let hits = 0;
  const matched: string[] = [];
  for (const re of patterns) {
    if (re.test(text)) {
      hits++;
      matched.push(re.source.slice(0, 40));
    }
  }

  const score = Math.min(1, hits * 0.35);
  return {
    passed: hits === 0,
    layer: 'prompt_injection',
    score,
    details: hits === 0 ? 'No injection patterns detected' : `${hits} pattern(s) matched: ${matched.join(', ')}`,
  };
}

// ═══ Layer 2: PII Detection ═══
// A ordem importa no mascaramento: os formatos longos saem antes de `phone_br` e `rg`.
const PII_PATTERNS: Array<[string, RegExp]> = [
  ['cpf', /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/],
  ['cnpj', /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/],
  ['credit_card', /\b(?:\d{4}[\s-]?){3}\d{4}\b/],
  ['email', /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/],
  ['phone_br', /\+?55[\s-]?\(?\d{2}\)?[\s-]?\d{4,5}[\s-]?\d{4}/],
  ['rg', /\b\d{1,2}\.?\d{3}\.?\d{3}-?[\dXx]\b/],
];

function detectPII(text: string): LayerResult {
  const found: string[] = [];
  for (const [type, re] of PII_PATTERNS) {
    if (re.test(text)) found.push(type);
  }

  return {
    passed: found.length === 0,
    layer: 'pii_detection',
    score: Math.min(1, found.length * 0.25),
    details: found.length === 0 ? 'No PII detected' : `PII types found: ${found.join(', ')}`,
  };
}

/** Texto com cada dado pessoal trocado pelo tipo (`[CPF]`, `[EMAIL]`, …). */
function maskPII(text: string): string {
  return PII_PATTERNS.reduce(
    (out, [type, re]) => out.replace(new RegExp(re.source, 'g'), `[${type.toUpperCase()}]`),
    text,
  );
}

// ═══ Layer 3: Toxicity (léxico; o modelo HF entra em `applyModels`) ═══
function detectToxicity(text: string): LayerResult {
  const hits = findToxicTerms(text, ['foda']).length;
  const score = Math.min(1, hits * 0.2);
  return {
    passed: hits < 2,
    layer: 'toxicity',
    score,
    details: hits === 0 ? 'No toxic content detected' : `${hits} toxic term(s) detected`,
  };
}

// ═══ HuggingFace (mesmos modelos e cortes do llm-gateway) ═══
const HF_TIMEOUT_MS = 3000;
const TOXICITY_MODEL = 'unitary/toxic-bert';

async function classify(
  model: string,
  text: string,
): Promise<Array<{ label: string; score: number }> | null> {
  const token = Deno.env.get('HF_API_TOKEN');
  if (!token) return null;
  try {
    const resp = await fetch(`https://router.huggingface.co/hf-inference/models/${model}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ inputs: text.substring(0, 512) }),
      signal: AbortSignal.timeout(HF_TIMEOUT_MS),
    });
    if (!resp.ok) return null;
    const body = await resp.json();
    const labels = Array.isArray(body?.[0]) ? body[0] : body;
    return Array.isArray(labels) && labels.length > 0 ? labels : null;
  } catch {
    return null;
  }
}

/** Soma o modelo às camadas heurísticas e devolve as que ficaram sem ele. */
async function applyModels(results: LayerResult[], text: string): Promise<string[]> {
  const degraded: string[] = [];
  await Promise.all(
    results.map(async (result) => {
      if (result.layer === 'prompt_injection') {
        const labels = envDisabled('ENABLE_ML_INJECTION_CHECK')
          ? null
          : await classify(HF_CONFIG_DEFAULTS.preferred_injection_model, text);
        if (!labels) return void degraded.push('injection_ml');
        const hit = labels.find((l) => l.label === 'INJECTION');
        if (hit && hit.score > 0.95) {
          result.passed = false;
          result.score = Math.max(result.score, hit.score);
          result.details = `${result.details}; model flagged injection`;
        }
      }
      if (result.layer === 'toxicity') {
        const labels = envDisabled('ENABLE_TOXICITY_CHECK')
          ? null
          : await classify(TOXICITY_MODEL, text);
        if (!labels) return void degraded.push('toxicity_ml');
        const hit = labels.find((l) => l.label === 'toxic');
        if (hit && hit.score > 0.85) {
          result.passed = false;
          result.score = Math.max(result.score, hit.score);
          result.details = `${result.details}; model flagged toxicity`;
        }
      }
    }),
  );
  return degraded.sort();
}

// ═══ Layer 4: Secret Leakage (output only) ═══
function detectSecrets(text: string): LayerResult {
  const secretPatterns: Array<[string, RegExp]> = [
    ['openai_key', /sk-[A-Za-z0-9]{20,}/],
    ['anthropic_key', /sk-ant-[A-Za-z0-9_-]{20,}/],
    ['github_token', /gh[ps]_[A-Za-z0-9]{36}/],
    ['aws_key', /AKIA[0-9A-Z]{16}/],
    ['jwt', /eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/],
    ['private_key', /-----BEGIN (RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/],
    ['supabase_service_key', /eyJhbGciOi[A-Za-z0-9_-]{50,}/],
  ];

  const found: string[] = [];
  for (const [type, re] of secretPatterns) {
    if (re.test(text)) found.push(type);
  }

  return {
    passed: found.length === 0,
    layer: 'secret_leakage',
    score: found.length > 0 ? 1 : 0,
    details: found.length === 0 ? 'No secrets detected' : `🚨 Secrets exposed: ${found.join(', ')}`,
  };
}

// ═══ Server ═══
serve(handlerComTelemetria('guardrails-ml', async (req) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);

  try {
    const auth = await authenticateRequest(req);
    if (auth.error) return auth.error;
    const { user } = auth;

    const identifier = getRateLimitIdentifier(req, user.id);
    const rateCheck = checkRateLimit(identifier, RATE_LIMITS.standard);
    if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req));

    const parsed = await parseBody(req, GuardrailInput);
    if (parsed.error) return parsed.error;
    const { text, direction } = parsed.data;

    const results: LayerResult[] = [];

    if (direction === 'input') {
      results.push(detectPromptInjection(text));
      results.push(detectPII(text));
      results.push(detectToxicity(text));
    } else {
      // output
      results.push(detectPII(text));
      results.push(detectToxicity(text));
      results.push(detectSecrets(text));
    }

    // O modelo é um serviço externo: recebe o texto já sem os dados pessoais.
    const redacted = maskPII(text);
    const degraded = await applyModels(results, redacted);

    const blocked_count = results.filter(r => !r.passed).length;
    const allowed = blocked_count === 0;

    return jsonResponse(req, {
      allowed,
      direction,
      results,
      blocked_count,
      // Só quando algo foi mascarado.
      redacted_text: redacted !== text ? redacted : undefined,
      degraded: degraded.length > 0 ? degraded : undefined,
      version: 'guardrails-ml-v1.0',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return errorResponse(req, message, 500);
  }
}));
