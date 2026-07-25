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

function patchAll(file, changes) {
  const fp = path.join(root, file);
  let c = fs.readFileSync(fp, 'utf8');
  let count = 0;
  for (const [from, to] of changes) {
    if (c.includes(from)) {
      c = c.replace(from, to);
      count++;
    }
  }
  fs.writeFileSync(fp, c, 'utf8');
  console.log(`[OK] ${file} — ${count}/${changes.length} patches applied`);
}

// ── 1. queue-worker: fix signature ──────────────────────────────────────────────
patchAll('supabase/functions/queue-worker/index.ts', [
  [
    "const rateLimitResult = await checkRateLimit(req, { preset: 'standard' });",
    "const rateCheck = checkRateLimitFromRequest(req, { preset: 'standard' });"
  ],
  [
    "if (rateLimitResult) return rateLimitResult;",
    "if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, corsHeaders);"
  ]
]);

// ── 2. smolagent-runtime: add imports + call ──────────────────────────────────
const smol = 'supabase/functions/smolagent-runtime/index.ts';
let smolC = fs.readFileSync(path.join(root, smol), 'utf8');

if (!smolC.includes('checkRateLimitFromRequest')) {
  smolC = smolC.replace(
    "import { checkRateLimit, createRateLimitResponse, getRateLimitIdentifier, RATE_LIMITS, requireEnv, getCorsHeaders, handleCorsPreflight, _jsonResponse, _errorResponse } from \"../_shared/mod.ts\";",
    "import { checkRateLimitFromRequest, createRateLimitResponse, getCorsHeaders, handleCorsPreflight, _jsonResponse, _errorResponse, checkRateLimit, getRateLimitIdentifier, RATE_LIMITS } from \"../_shared/mod.ts\";"
  );
}

const smolOld = "  const corsHeaders = getCorsHeaders(req);\n  if (req.method === 'OPTIONS')";
const smolNew = "  const corsHeaders = getCorsHeaders(req);\n  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });\n  const rateCheck = checkRateLimitFromRequest(req, { preset: 'standard' });\n  if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, corsHeaders);\n  if (req.method === 'OPTIONS')";

if (smolC.includes(smolOld)) {
  smolC = smolC.replace(smolOld, smolNew);
  fs.writeFileSync(path.join(root, smol), smolC, 'utf8');
  console.log('[OK] smolagent-runtime — imports + rate limit');
} else {
  console.log('[SKIP] smolagent-runtime — pattern not found');
}

// ── 3. datahub-query ──────────────────────────────────────────────────────────
patchAll('supabase/functions/datahub-query/index.ts', [
  [
    "if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } });\n\n    const rawBody",
    "if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } });\n    const rateCheck = _checkRateLimit(_getRateLimitIdentifier(req, user.id), _RATE_LIMITS.standard);\n    if (!rateCheck.allowed) return _createRateLimitResponse(rateCheck, getCorsHeaders(req));\n\n    const rawBody"
  ]
]);

// ── 4. product-mockup ─────────────────────────────────────────────────────────
patchAll('supabase/functions/product-mockup/index.ts', [
  [
    "if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);\n\n    const hfToken",
    "if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);\n    const rateCheck = _checkRateLimit(_getRateLimitIdentifier(req, user.id), _RATE_LIMITS.standard);\n    if (!rateCheck.allowed) return _createRateLimitResponse(rateCheck, _getCorsHeaders(req));\n\n    const hfToken"
  ]
]);

// ── 5. llm-gateway: check what it has ────────────────────────────────────────
const llm = 'supabase/functions/llm-gateway/index.ts';
const llmC = fs.readFileSync(path.join(root, llm), 'utf8');
if (!llmC.includes('checkRateLimit') && llmC.includes('_checkRateLimit')) {
  // Has underscore imports — find serve and add call
  const llmOld = "  if (req.method === 'OPTIONS') return handleCorsPreflight(req);\n\n  try {";
  const llmNew = "  if (req.method === 'OPTIONS') return handleCorsPreflight(req);\n  const rateCheck = _checkRateLimit(_getRateLimitIdentifier(req), _RATE_LIMITS.heavy);\n  if (!rateCheck.allowed) return _createRateLimitResponse(rateCheck, getCorsHeaders(req));\n\n  try {";
  if (llmC.includes(llmOld)) {
    const patched = llmC.replace(llmOld, llmNew);
    fs.writeFileSync(path.join(root, llm), patched, 'utf8');
    console.log('[OK] llm-gateway — rate limit added');
  } else {
    console.log('[SKIP] llm-gateway — serve pattern not found');
  }
} else if (llmC.includes('checkRateLimit') && !llmC.includes('checkRateLimit(')) {
  console.log('[SKIP] llm-gateway — import exists but no call needed or already has call');
} else {
  console.log('[INFO] llm-gateway — check manually');
}

console.log('\nBatch complete.');
