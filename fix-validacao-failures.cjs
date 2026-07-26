/**
 * FIX ALL VALIDATION FAILURES
 */
const fs = require('fs');
const path = require('path');
const DIR = 'supabase/functions';

// ── GAP-2: createRateLimitResponse(rateCheck) → add corsHeaders ──
const GAP2 = {
  'a2a-server': 'corsHeaders',
  'audio-transcribe': 'corsHeaders',
  'bitrix24-api': 'corsHeaders',
  'bitrix24-oauth': 'corsHeaders',
  'doc-ocr': 'corsHeaders',
};
Object.entries(GAP2).forEach(([name, hdrs]) => {
  const fp = path.join(DIR, name, 'index.ts');
  if (!fs.existsSync(fp)) { console.log(name + ': NOT FOUND'); return; }
  let c = fs.readFileSync(fp, 'utf8');
  const orig = c;
  // Pattern: createRateLimitResponse(rateCheck) → createRateLimitResponse(rateCheck, corsHeaders)
  c = c.replace(/createRateLimitResponse\s*\(\s*(\w+)\s*\)/g, (m, v) => {
    // Only fix if it's a rate limit variable (rateCheck, rate, etc.)
    if (/^[a-z][a-zA-Z0-9]*$/.test(v)) return `createRateLimitResponse(${v}, ${hdrs})`;
    return m;
  });
  if (c !== orig) { fs.writeFileSync(fp, c); console.log(name + ': GAP-2 fixed (missing corsHeaders)'); }
  else console.log(name + ': no changes');
});

// ── S24: RATE_LIMITS.medium/moderate → RATE_LIMITS.heavy/standard ──
const S24 = {
  'agent-conversational-builder': { medium: 'heavy' },
  'doc-rechunk': { moderate: 'heavy' },
  'slack-agent-notify': { medium: 'heavy' },
  'slack-alert-dispatcher': { medium: 'heavy' },
  'slack-dlq-retry': { medium: 'heavy' },
};
Object.entries(S24).forEach(([name, subs]) => {
  const fp = path.join(DIR, name, 'index.ts');
  if (!fs.existsSync(fp)) { console.log(name + ': NOT FOUND'); return; }
  let c = fs.readFileSync(fp, 'utf8');
  const orig = c;
  Object.entries(subs).forEach(([from, to]) => {
    c = c.replace(new RegExp('RATE_LIMITS\\.' + from + '\\b', 'g'), 'RATE_LIMITS.' + to);
  });
  if (c !== orig) { fs.writeFileSync(fp, c); console.log(name + ': S24 fixed (' + Object.entries(subs).map(([f,t]) => f+'→'+t).join(',') + ')'); }
  else console.log(name + ': no changes');
});

// ── S29: Duplicate const ──
const S29 = {
  'code-interpreter-execute': ['start'],
  'guardrails-engine': ['matches', 'found'],
  'guardrails-ml': ['score'],
  'llm-gateway': ['now'],
  'validate-access': ['h'],
};
Object.entries(S29).forEach(([name, vars]) => {
  const fp = path.join(DIR, name, 'index.ts');
  if (!fs.existsSync(fp)) { console.log(name + ': NOT FOUND'); return; }
  let c = fs.readFileSync(fp, 'utf8');
  const orig = c;
  vars.forEach(v => {
    const re = new RegExp('(?:^|\\n)\\s*const\\s+' + v + '\\s*=', 'g');
    let seen = 0;
    c = c.replace(re, m => { seen++; return seen === 1 ? m : m.replace('const ' + v + ' =', 'const _' + v + seen + ' ='); });
  });
  if (c !== orig) { fs.writeFileSync(fp, c); console.log(name + ': S29 fixed (' + vars.join(',') + ')'); }
  else console.log(name + ': no changes');
});
