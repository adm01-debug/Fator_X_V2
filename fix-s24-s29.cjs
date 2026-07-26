const fs = require('fs');
const path = require('path');
const DIR = 'supabase/functions';

// ── S24: RATE_LIMITS.medium/moderate → RATE_LIMITS.heavy/standard ──
const S24 = {
  'agent-conversational-builder': [['RATE_LIMITS.medium', 'RATE_LIMITS.heavy']],
  'doc-rechunk': [['RATE_LIMITS.moderate', 'RATE_LIMITS.heavy']],
  'slack-agent-notify': [['RATE_LIMITS.medium', 'RATE_LIMITS.heavy']],
  'slack-alert-dispatcher': [['RATE_LIMITS.medium', 'RATE_LIMITS.heavy']],
  'slack-dlq-retry': [['RATE_LIMITS.medium', 'RATE_LIMITS.heavy']],
};
Object.entries(S24).forEach(([name, subs]) => {
  const fp = path.join(DIR, name, 'index.ts');
  if (!fs.existsSync(fp)) { console.log(name + ': NOT FOUND'); return; }
  let c = fs.readFileSync(fp, 'utf8');
  const orig = c;
  subs.forEach(([from, to]) => { c = c.split(from).join(to); });
  if (c !== orig) { fs.writeFileSync(fp, c); console.log(name + ': S24 fixed (' + subs.map(s=>s[0]+'→'+s[1]).join(',') + ')'); }
  else console.log(name + ': no changes');
});

// ── S29: Duplicate const declarations ──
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
