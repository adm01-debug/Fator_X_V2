const fs = require('fs');
const path = require('path');
const root = 'C:\\Users\\Joaquim\\Fator-X-V2';

function patch(file, from, to) {
  const fp = path.join(root, file);
  let c = fs.readFileSync(fp, 'utf8');
  if (c.includes(from)) {
    c = c.replace(from, to);
    fs.writeFileSync(fp, c, 'utf8');
    console.log('[OK]', file);
    return true;
  } else {
    console.log('[SKIP]', file, '— pattern not found');
    return false;
  }
}

let fixed = 0;

// ── Fix 1: .success → .allowed + correct createRateLimitResponse ─────────────
// Pattern: if (!rate.success) return createRateLimitResponse(rate.remaining, rate.reset, corsHeaders);
// Fix:     if (!rate.allowed) return createRateLimitResponse(rate, corsHeaders);

const successFns = [
  'agent-eval-runner', 'bitrix24-webhook', 'browser-session-cancel',
  'cost-calculator', 'dr-orchestrator', 'global-search', 'graph-execute',
  'kb-analyze-gaps', 'kb-translate-article', 'lgpd-manager',
  'memory-tools', 'migrate-helper', 'pg-net-smoke-test', 'product-mockup',
  'rag-embed-backfill', 'sbom-scanner', 'slack-agent-notify',
  'slack-alert-dispatcher', 'slack-dlq-discard', 'slack-dlq-retry',
  'slack-events-webhook', 'slack-rag-sync', 'slack-verify-connection',
  'validate-access', 'visual-search', 'voice-session',
  'voice-synthesize', 'voice-transcribe', 'whatsapp-router', 'whatsapp-webhook',
];

for (const fn of successFns) {
  const f = `supabase/functions/${fn}/index.ts`;
  const fp = path.join(root, f);

  // Try multiple variations of the pattern
  const patterns = [
    [
      /\.success\) return createRateLimitResponse\((\w+)\.remaining, (\w+)\.reset, ([^)]+)\)/g,
      `.allowed) return createRateLimitResponse($1, $3)`
    ],
  ];

  let c = fs.readFileSync(fp, 'utf8');
  let changed = false;

  // Pattern A: rate.remaining, rate.reset, corsHeaders
  if (c.includes('.success) return createRateLimitResponse')) {
    // Replace all occurrences of the old pattern
    const newC = c.replace(
      /\.success\) return createRateLimitResponse\(\w+\.remaining, \w+\.reset, ([^)]+)\)/g,
      '.allowed) return createRateLimitResponse(rate, $1)'
    );
    if (newC !== c) {
      fs.writeFileSync(fp, newC, 'utf8');
      console.log('[OK]', fn, '— .success → .allowed');
      changed = true;
      fixed++;
    }
  }

  if (!changed) {
    // Try with \r\n variants
    const newC2 = c.replace(
      /\.success\) return createRateLimitResponse\(\w+\.remaining, \w+\.reset,\s+([^)]+)\)/g,
      '.allowed) return createRateLimitResponse(rate, $1)'
    );
    if (newC2 !== c) {
      fs.writeFileSync(fp, newC2, 'utf8');
      console.log('[OK]', fn, '— .success → .allowed (alt)');
      fixed++;
    } else if (!c.includes('.success) return createRateLimitResponse')) {
      console.log('[INFO]', fn, '— no .success pattern found (may be already fixed or uses different API)');
    }
  }
}

// ── Fix 2: datahub-query — rateCheck.success → rateCheck.allowed ─────────────
patch(
  'supabase/functions/datahub-query/index.ts',
  'rateCheck.success) return createRateLimitResponse(rateCheck.remaining, rateCheck.reset, getCorsHeaders(req))',
  'rateCheck.allowed) return createRateLimitResponse(rateCheck, getCorsHeaders(req))'
);

// ── Fix 3: Missing rate limit — openclaw-webhook ──────────────────────────────
const ow = 'supabase/functions/openclaw-webhook/index.ts';
let owC = fs.readFileSync(path.join(root, ow), 'utf8');
if (!owC.includes('rateCheck') && owC.includes('import')) {
  // Find serve block and add after OPTIONS
  const serveIdx = owC.indexOf("serve(async (req)");
  if (serveIdx !== -1) {
    const insertAt = owC.indexOf('}', serveIdx + 20);
    const newLines = "\n  const rateCheck = checkRateLimitFromRequest(req, { preset: 'light' });\n  if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, corsHeaders);";
    owC = owC.slice(0, insertAt + 1) + newLines + owC.slice(insertAt + 1);
    fs.writeFileSync(path.join(root, ow), owC, 'utf8');
    console.log('[OK] openclaw-webhook — rate limit added');
  } else {
    console.log('[SKIP] openclaw-webhook — serve block not found');
  }
} else if (owC.includes('rateCheck') || owC.includes('checkRateLimit(')) {
  console.log('[OK] openclaw-webhook — already has rate limit');
} else {
  console.log('[SKIP] openclaw-webhook — no imports found');
}

// ── Fix 4: Missing rate limit — webhook-receiver ──────────────────────────────
const wr = 'supabase/functions/webhook-receiver/index.ts';
let wrC = fs.readFileSync(path.join(root, wr), 'utf8');
if (!wrC.includes('rateCheck') && !wrC.includes('checkRateLimit')) {
  const serveIdx = wrC.indexOf("serve(async (req)");
  if (serveIdx !== -1) {
    const afterServe = wrC.slice(serveIdx);
    const braceIdx = afterServe.indexOf('}');
    const insertAt = serveIdx + braceIdx + 1;
    const newLines = "\n  const rateCheck = checkRateLimitFromRequest(req, { preset: 'light' });\n  if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, corsHeaders);";
    wrC = wrC.slice(0, insertAt) + newLines + wrC.slice(insertAt);
    fs.writeFileSync(path.join(root, wr), wrC, 'utf8');
    console.log('[OK] webhook-receiver — rate limit added');
  } else {
    console.log('[SKIP] webhook-receiver — serve block not found');
  }
} else if (wrC.includes('rateCheck') || wrC.includes('checkRateLimit')) {
  console.log('[OK] webhook-receiver — already has rate limit');
} else {
  console.log('[SKIP] webhook-receiver — no imports found');
}

// ── Fix 5: Missing rate limit — workflow-engine-v2 ───────────────────────────
const we = 'supabase/functions/workflow-engine-v2/index.ts';
let weC = fs.readFileSync(path.join(root, we), 'utf8');
if (!weC.includes('rateCheck') && !weC.includes('checkRateLimit')) {
  const serveIdx = weC.indexOf("serve(async (req)");
  if (serveIdx !== -1) {
    const afterServe = weC.slice(serveIdx);
    const braceIdx = afterServe.indexOf('}');
    const insertAt = serveIdx + braceIdx + 1;
    const newLines = "\n  const rateCheck = checkRateLimitFromRequest(req, { preset: 'standard' });\n  if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, corsHeaders);";
    weC = weC.slice(0, insertAt) + newLines + weC.slice(insertAt);
    fs.writeFileSync(path.join(root, we), weC, 'utf8');
    console.log('[OK] workflow-engine-v2 — rate limit added');
  } else {
    console.log('[SKIP] workflow-engine-v2 — serve block not found');
  }
} else if (weC.includes('rateCheck') || weC.includes('checkRateLimit')) {
  console.log('[OK] workflow-engine-v2 — already has rate limit');
} else {
  console.log('[SKIP] workflow-engine-v2 — no imports found');
}

console.log(`\nBatch complete.`);
