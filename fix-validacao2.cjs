/**
 * FIX REMAINING 6 BUGS FOUND BY VALIDATION
 */
const fs = require('fs');
const path = require('path');
const DIR = 'supabase/functions';

// ── GAP-2: createRateLimitResponse(rate/rateCheck) → add corsHeaders ──
const GAP2 = {
  'doc-parse': { rlVar: 'rate', hasGetCors: false },
  'doc-rechunk': { rlVar: 'rate', hasGetCors: false },
  'eval-engine-v2': { rlVar: 'rateCheck', hasGetCors: false },
  'guardrails-engine': { rlVar: 'rateCheck', hasGetCors: false },
  'guardrails-ml': { rlVar: 'rateCheck', hasGetCors: false },
};

Object.entries(GAP2).forEach(([name, { rlVar }]) => {
  const fp = path.join(DIR, name, 'index.ts');
  if (!fs.existsSync(fp)) { console.log(name + ': NOT FOUND'); return; }
  let c = fs.readFileSync(fp, 'utf8');
  const orig = c;

  // Add const corsHeaders after OPTIONS handler
  if (!/const\s+corsHeaders\s*=/.test(c)) {
    c = c.replace(
      /(if \(req\.method === 'OPTIONS'\) return handleCorsPreflight\(req\);)/,
      "$1\nconst corsHeaders = { 'Content-Type': 'application/json' };"
    );
  }

  // Fix single-arg call
  c = c.replace(
    new RegExp(`createRateLimitResponse\\s*\\(\\s*${rlVar}\\s*\\)`, 'g'),
    `createRateLimitResponse(${rlVar}, corsHeaders)`
  );

  if (c !== orig) { fs.writeFileSync(fp, c); console.log(name + ': GAP-2 FIXED ✓'); }
  else console.log(name + ': no changes');
});

// ── S24: RATE_LIMITS.medium → RATE_LIMITS.heavy ──
const S24 = {
  'slack-rag-sync': [['medium', 'heavy']],
  'slack-verify-connection': [['medium', 'heavy']],
  'validate-access': [['medium', 'heavy']],
};
Object.entries(S24).forEach(([name, subs]) => {
  const fp = path.join(DIR, name, 'index.ts');
  if (!fs.existsSync(fp)) { console.log(name + ': NOT FOUND'); return; }
  let c = fs.readFileSync(fp, 'utf8');
  const orig = c;
  subs.forEach(([from, to]) => { c = c.split(from).join(to); });
  if (c !== orig) { fs.writeFileSync(fp, c); console.log(name + ': S24 FIXED ✓'); }
  else console.log(name + ': no changes');
});

// ── S29: nlp-pipeline duplicate const 're' x4 → rename all ──
{
  const name = 'nlp-pipeline';
  const fp = path.join(DIR, name, 'index.ts');
  if (fs.existsSync(fp)) {
    let c = fs.readFileSync(fp, 'utf8');
    const orig = c;
    let seen = 0;
    c = c.replace(/(?:^|\n)\s*const\s+re\s*=/g, m => {
      seen++;
      return seen === 1 ? m : m.replace('const re =', 'const _re' + seen + ' =');
    });
    if (c !== orig) { fs.writeFileSync(fp, c); console.log(name + ': S29 FIXED ✓ (' + seen + ' occurrences)'); }
    else console.log(name + ': no changes');
  }
}
