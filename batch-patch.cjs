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

// ── 1. queue-worker: uses DOUBLE quotes in file ──────────────────────────────────
const qw = 'supabase/functions/queue-worker/index.ts';
let qwC = fs.readFileSync(path.join(root, qw), 'utf8');
if (qwC.includes("rateLimitResult")) {
  qwC = qwC.replace(
    "const rateLimitResult = await checkRateLimit(req, { preset: \"standard\" });",
    "const rateCheck = checkRateLimitFromRequest(req, { preset: \"standard\" });"
  );
  qwC = qwC.replace(
    "if (rateLimitResult) return rateLimitResult;",
    "if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, corsHeaders);"
  );
  fs.writeFileSync(path.join(root, qw), qwC, 'utf8');
  console.log('[OK] queue-worker — both patterns patched');
} else {
  console.log('[OK] queue-worker — already fixed or pattern changed');
}

// ── 2. smolagent-runtime: serve preceded by MAIN HANDLER ═══ ─────────────────────
const smol = 'supabase/functions/smolagent-runtime/index.ts';
let smolC = fs.readFileSync(path.join(root, smol), 'utf8');
if (!smolC.includes('checkRateLimitFromRequest')) {
  smolC = smolC.replace(
    "import { checkRateLimit, createRateLimitResponse, getRateLimitIdentifier, RATE_LIMITS, requireEnv, getCorsHeaders, handleCorsPreflight, _jsonResponse, _errorResponse } from \"../_shared/mod.ts\";",
    "import { checkRateLimitFromRequest, createRateLimitResponse, getCorsHeaders, handleCorsPreflight, _jsonResponse, _errorResponse, checkRateLimit, getRateLimitIdentifier, RATE_LIMITS } from \"../_shared/mod.ts\";"
  );
}
const smolOld = "\r\nserve(async (req) => {\r\n  jsonH";
const smolNew = "\r\nserve(async (req) => {\r\n  const corsHeaders = getCorsHeaders(req);\r\n  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });\r\n  const rateCheck = checkRateLimitFromRequest(req, { preset: 'standard' });\r\n  if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, corsHeaders);\r\n  jsonH";
if (smolC.includes(smolOld)) {
  smolC = smolC.replace(smolOld, smolNew);
  fs.writeFileSync(path.join(root, smol), smolC, 'utf8');
  console.log('[OK] smolagent-runtime — serve patched');
} else {
  console.log('[SKIP] smolagent-runtime — pattern not found, trying alt...');
  // Try without \r
  const smolAlt = "\nserve(async (req) => {\n  jsonH";
  const smolAltNew = "\nserve(async (req) => {\n  const corsHeaders = getCorsHeaders(req);\n  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });\n  const rateCheck = checkRateLimitFromRequest(req, { preset: 'standard' });\n  if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, corsHeaders);\n  jsonH";
  if (smolC.includes(smolAlt)) {
    const smolC2 = smolC.replace(smolAlt, smolAltNew);
    fs.writeFileSync(path.join(root, smol), smolC2, 'utf8');
    console.log('[OK] smolagent-runtime — serve patched (alt)');
  }
}

// ── 3. datahub-query: exact pattern with \r\n ──────────────────────────────────────────
const dh = 'supabase/functions/datahub-query/index.ts';
let dhC = fs.readFileSync(path.join(root, dh), 'utf8');
const dhOld = "return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } });\r\n\r\n    const rawBody = await req.json()";
const dhNew = "return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } });\r\n    const rateCheck = _checkRateLimit(_getRateLimitIdentifier(req, user.id), _RATE_LIMITS.standard);\r\n    if (!rateCheck.allowed) return _createRateLimitResponse(rateCheck, getCorsHeaders(req));\r\n\r\n    const rawBody = await req.json()";
if (dhC.includes(dhOld)) {
  dhC = dhC.replace(dhOld, dhNew);
  fs.writeFileSync(path.join(root, dh), dhC, 'utf8');
  console.log('[OK] datahub-query');
} else {
  console.log('[SKIP] datahub-query — trying alt (LF only)...');
  const dhAlt = "return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } });\n\n    const rawBody = await req.json()";
  const dhAltNew = "return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } });\n    const rateCheck = _checkRateLimit(_getRateLimitIdentifier(req, user.id), _RATE_LIMITS.standard);\n    if (!rateCheck.allowed) return _createRateLimitResponse(rateCheck, getCorsHeaders(req));\n\n    const rawBody = await req.json()";
  if (dhC.includes(dhAlt)) {
    const dhC2 = dhC.replace(dhAlt, dhAltNew);
    fs.writeFileSync(path.join(root, dh), dhC2, 'utf8');
    console.log('[OK] datahub-query (LF alt)');
  }
}

// ── 4. product-mockup: exact pattern with \r\n ─────────────────────────────────────────
const pm = 'supabase/functions/product-mockup/index.ts';
let pmC = fs.readFileSync(path.join(root, pm), 'utf8');
const pmOld = "return jsonResponse({ error: 'Unauthorized' }, 401);\r\n\r\n    const hfToken = requireEnv('HF_API_TOKEN');";
const pmNew = "return jsonResponse({ error: 'Unauthorized' }, 401);\r\n    const rateCheck = _checkRateLimit(_getRateLimitIdentifier(req, user.id), _RATE_LIMITS.standard);\r\n    if (!rateCheck.allowed) return _createRateLimitResponse(rateCheck, _getCorsHeaders(req));\r\n\r\n    const hfToken = requireEnv('HF_API_TOKEN');";
if (pmC.includes(pmOld)) {
  pmC = pmC.replace(pmOld, pmNew);
  fs.writeFileSync(path.join(root, pm), pmC, 'utf8');
  console.log('[OK] product-mockup');
} else {
  console.log('[SKIP] product-mockup — trying alt (LF only)...');
  const pmAlt = "return jsonResponse({ error: 'Unauthorized' }, 401);\n\n    const hfToken = Deno.env.get('HF_API_TOKEN');";
  const pmAltNew = "return jsonResponse({ error: 'Unauthorized' }, 401);\n    const rateCheck = _checkRateLimit(_getRateLimitIdentifier(req, user.id), _RATE_LIMITS.standard);\n    if (!rateCheck.allowed) return _createRateLimitResponse(rateCheck, _getCorsHeaders(req));\n\n    const hfToken = Deno.env.get('HF_API_TOKEN');";
  if (pmC.includes(pmAlt)) {
    const pmC2 = pmC.replace(pmAlt, pmAltNew);
    fs.writeFileSync(path.join(root, pm), pmC2, 'utf8');
    console.log('[OK] product-mockup (LF alt)');
  }
}

// ── 5. llm-gateway: insert between OPTIONS and const rootSpan ──────────────────
const llm = 'supabase/functions/llm-gateway/index.ts';
let llmC = fs.readFileSync(path.join(root, llm), 'utf8');
const llmHasCall = /checkRateLimit(?:FromRequest)?\(_getRateLimitIdentifier[^)]+\)\s*;/.test(llmC);
if (!llmHasCall && !llmC.includes('checkRateLimitFromRequest')) {
  // LF version
  const llmOld1 = "\n  if (req.method === 'OPTIONS') return handleCorsPreflight(req);\n  // ═══ OTel root trace";
  const llmNew1 = "\n  if (req.method === 'OPTIONS') return handleCorsPreflight(req);\n  const rateCheck = _checkRateLimit(_getRateLimitIdentifier(req), _RATE_LIMITS.heavy);\n  if (!rateCheck.allowed) return _createRateLimitResponse(rateCheck, getCorsHeaders(req));\n  // ═══ OTel root trace";
  if (llmC.includes(llmOld1)) {
    llmC = llmC.replace(llmOld1, llmNew1);
    fs.writeFileSync(path.join(root, llm), llmC, 'utf8');
    console.log('[OK] llm-gateway (LF)');
  } else {
    // CRLF version
    const llmOld2 = "\r\n  if (req.method === 'OPTIONS') return handleCorsPreflight(req);\r\n\r\n  // ═══ OTel root trace";
    const llmNew2 = "\r\n  if (req.method === 'OPTIONS') return handleCorsPreflight(req);\r\n\r\n  const rateCheck = _checkRateLimit(_getRateLimitIdentifier(req), _RATE_LIMITS.heavy);\r\n  if (!rateCheck.allowed) return _createRateLimitResponse(rateCheck, getCorsHeaders(req));\r\n  // ═══ OTel root trace";
    if (llmC.includes(llmOld2)) {
      llmC = llmC.replace(llmOld2, llmNew2);
      fs.writeFileSync(path.join(root, llm), llmC, 'utf8');
      console.log('[OK] llm-gateway (CRLF)');
    } else {
      console.log('[SKIP] llm-gateway — pattern not found');
    }
  }
} else {
  console.log('[OK] llm-gateway — already has rate limit');
}

// ── 6. oracle-council: replace local checkRateLimit(user.id) with shared ───────
const oc = 'supabase/functions/oracle-council/index.ts';
let ocC = fs.readFileSync(path.join(root, oc), 'utf8');
if (ocC.includes('if (!checkRateLimit(user.id))')) {
  // LF
  const ocOld1 = "    if (!checkRateLimit(user.id)) {\n      return new Response(JSON.stringify({ error: 'Rate limit exceeded. Max 10 Oracle requests per minute.' }), { status: 429, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json', 'Retry-After': '60' } });\n    }";
  const ocNew1 = "    const rateCheck = _checkRateLimit(_getRateLimitIdentifier(req, user.id), _RATE_LIMITS.standard);\n    if (!rateCheck.allowed) {\n      return new Response(JSON.stringify({ error: 'Rate limit exceeded. Max 10 Oracle requests per minute.' }), { status: 429, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json', 'Retry-After': '60' } });\n    }";
  if (ocC.includes(ocOld1)) {
    ocC = ocC.replace(ocOld1, ocNew1);
    fs.writeFileSync(path.join(root, oc), ocC, 'utf8');
    console.log('[OK] oracle-council (LF)');
  } else {
    // CRLF
    const ocOld2 = "    if (!checkRateLimit(user.id)) {\r\n      return new Response(JSON.stringify({ error: 'Rate limit exceeded. Max 10 Oracle requests per minute.' }), { status: 429, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json', 'Retry-After': '60' } });\r\n    }";
    const ocNew2 = "    const rateCheck = _checkRateLimit(_getRateLimitIdentifier(req, user.id), _RATE_LIMITS.standard);\r\n    if (!rateCheck.allowed) {\r\n      return new Response(JSON.stringify({ error: 'Rate limit exceeded. Max 10 Oracle requests per minute.' }), { status: 429, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json', 'Retry-After': '60' } });\r\n    }";
    if (ocC.includes(ocOld2)) {
      ocC = ocC.replace(ocOld2, ocNew2);
      fs.writeFileSync(path.join(root, oc), ocC, 'utf8');
      console.log('[OK] oracle-council (CRLF)');
    } else {
      console.log('[SKIP] oracle-council — pattern not found');
    }
  }
} else {
  console.log('[OK] oracle-council — already migrated or no local check');
}

console.log('\nBatch complete.');
