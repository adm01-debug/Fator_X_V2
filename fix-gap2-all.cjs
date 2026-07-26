/**
 * GAP-2 FIX: Scan ALL functions for single-arg createRateLimitResponse
 */
const fs = require('fs');
const path = require('path');
const DIR = 'supabase/functions';

const funcs = fs.readdirSync(DIR).filter(f => {
  try { return fs.statSync(path.join(DIR, f)).isDirectory(); } catch { return false; }
});

let fixed = 0;

funcs.forEach(name => {
  const fp = path.join(DIR, name, 'index.ts');
  if (!fs.existsSync(fp)) return;
  const c = fs.readFileSync(fp, 'utf8');

  // Check if this file has single-arg createRateLimitResponse
  const lines = c.split('\n');
  let hasBad = false;
  lines.forEach((l, i) => {
    const m = l.match(/createRateLimitResponse\(([^)]+)\)/);
    if (m && !/^import/.test(l)) {
      const args = m[1].split(',').map(a => a.trim()).filter(a => a);
      if (args.length === 1) hasBad = true;
    }
  });
  if (!hasBad) return;

  let c2 = c;

  // 1. Add const corsHeaders if not already present
  if (!/const\s+corsHeaders\s*=/.test(c)) {
    const replaced = c2.replace(
      /(if \(req\.method === 'OPTIONS'\) return handleCorsPreflight\(req\);)/,
      "$1\nconst corsHeaders = { 'Content-Type': 'application/json' };"
    );
    if (replaced !== c2) c2 = replaced;
  }

  if (!/const\s+corsHeaders\s*=/.test(c2)) {
    const replaced = c2.replace(
      /(if \(req\.method === 'OPTIONS'\) return new Response\([^)]+\);)/,
      "$1\nconst corsHeaders = { 'Content-Type': 'application/json' };"
    );
    if (replaced !== c2) c2 = replaced;
  }

  // 2. Find ALL single-arg calls and fix them
  // Pattern: createRateLimitResponse(VAR) where VAR is a simple identifier
  c2 = c2.replace(/createRateLimitResponse\s*\(\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\)/g, (match, varName) => {
    // Skip if already has 2 args (this shouldn't match, but be safe)
    if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(varName) && varName !== 'import') {
      return `createRateLimitResponse(${varName}, corsHeaders)`;
    }
    return match;
  });

  if (c2 !== c) {
    fs.writeFileSync(fp, c2);
    console.log(name + ': GAP-2 FIXED ✓');
    fixed++;
  }
});

console.log('\nTotal fixed: ' + fixed);
