# Fix 4 files with missing/broken checkRateLimit calls
$ErrorActionPreference = 'Continue'

function Replace-FileContent {
    param($path, $from, $to)
    $c = Get-Content $path -Raw -Encoding UTF8
    if ($c -match [regex]::Escape($from)) {
        $c = $c -replace [regex]::Escape($from), $to
        Set-Content -Path $path -Value $c -Encoding UTF8 -NoNewline
        Write-Host "[OK] $path"
        return $true
    } else {
        Write-Host "[SKIP] $path — pattern not found"
        return $false
    }
}

$root = "C:\Users\Joaquim\Fator-X-V2"

# ── 1. queue-worker: fix signature ──────────────────────────────────────────
$f = "$root\supabase\functions\queue-worker\index.ts"
Replace-FileContent $f `
    "const rateLimitResult = await checkRateLimit(req, { preset: 'standard' });" `
    "const rateCheck = checkRateLimitFromRequest(req, { preset: 'standard' });"
Replace-FileContent $f `
    "if (rateLimitResult) return rateLimitResult;" `
    "if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, corsHeaders);"

# ── 2. smolagent-runtime: add call after OPTIONS handler ───────────────────
$f = "$root\supabase\functions\smolagent-runtime\index.ts"
# Read and find where to insert
$c = Get-Content $f -Raw -Encoding UTF8
$from = "`n  const corsHeaders = getCorsHeaders(req);`n"
$to = @"
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
"@
if ($c -match [regex]::Escape($from)) {
    $c = $c -replace [regex]::Escape($from), $to
    Set-Content -Path $f -Value $c -Encoding UTF8 -NoNewline
    Write-Host "[OK] smolagent-runtime (add OPTIONS)"
} else {
    Write-Host "[SKIP] smolagent-runtime OPTIONS pattern not found"
}

# Add rate limit check after the corsHeaders line (inside serve block)
$from2 = "  const corsHeaders = getCorsHeaders(req);`n  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });"
$to2 = $from2 + @"

  const rateCheck = checkRateLimitFromRequest(req, { preset: 'standard' });
  if (!rateCheck.allowed) return createRateLimitResponse(rateCheck, corsHeaders);
"@
if ($c -match [regex]::Escape($from2)) {
    $c = $c -replace [regex]::Escape($from2), $to2
    Set-Content -Path $f -Value $c -Encoding UTF8 -NoNewline
    Write-Host "[OK] smolagent-runtime (add rate limit)"
} else {
    Write-Host "[SKIP] smolagent-runtime rate limit pattern not found"
}

# ── 3. datahub-query: add after user auth check ────────────────────────────
$f = "$root\supabase\functions\datahub-query\index.ts"
$c = Get-Content $f -Raw -Encoding UTF8
$from = "if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } });`n`n    const rawBody"
$to = @"
if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' } });
    const rateCheck = _checkRateLimit(_getRateLimitIdentifier(req, user.id), _RATE_LIMITS.standard);
    if (!rateCheck.allowed) return _createRateLimitResponse(rateCheck, getCorsHeaders(req));

    const rawBody"@
if ($c -match [regex]::Escape($from)) {
    $c = $c -replace [regex]::Escape($from), $to
    Set-Content -Path $f -Value $c -Encoding UTF8 -NoNewline
    Write-Host "[OK] datahub-query"
} else {
    Write-Host "[SKIP] datahub-query pattern not found"
}

# ── 4. product-mockup: add after user auth check ────────────────────────────
$f = "$root\supabase\functions\product-mockup\index.ts"
$c = Get-Content $f -Raw -Encoding UTF8
$from = "if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);`n`n    const hfToken"
$to = @"
if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);
    const rateCheck = _checkRateLimit(_getRateLimitIdentifier(req, user.id), _RATE_LIMITS.standard);
    if (!rateCheck.allowed) return _createRateLimitResponse(rateCheck, _getCorsHeaders(req));

    const hfToken"@
if ($c -match [regex]::Escape($from)) {
    $c = $c -replace [regex]::Escape($from), $to
    Set-Content -Path $f -Value $c -Encoding UTF8 -NoNewline
    Write-Host "[OK] product-mockup"
} else {
    Write-Host "[SKIP] product-mockup pattern not found"
}

Write-Host "`nBatch complete."
