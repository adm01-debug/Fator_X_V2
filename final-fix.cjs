/**
 * FINAL FIX: S23, S29 + S18 helper pattern
 */
const fs = require('fs');
const path = require('path');
const DIR = 'supabase/functions';

// ── S23: Fix requireEnv INSIDE serve in whatsapp-webhook ──
{
  const fp = path.join(DIR, 'whatsapp-webhook/index.ts');
  let c = fs.readFileSync(fp, 'utf8');
  const serveIdx = c.search(/Deno\.serve|serve\(/);
  if (serveIdx >= 0) {
    const fixed = c.slice(0, serveIdx) + c.slice(serveIdx).replace(
      /requireEnv\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
      (m, key) => `Deno.env.get("${key}") ?? ''`
    );
    if (fixed !== c) {
      fs.writeFileSync(fp, fixed);
      console.log('whatsapp-webhook: S23 fixed (requireEnv inside → Deno.env.get)');
    }
  }
}

// ── S29: Fix remaining duplicates ──
const DUP = {
  'notebook-podcast-generate': ['err'],
  'notification-sender': ['resp'],
  'openclaw-proxy': ['t', 'scoped', 'workspaceId', 'breaker'],
  'openclaw-webhook': ['d'],
};
Object.entries(DUP).forEach(([name, vars]) => {
  const fp = path.join(DIR, name, 'index.ts');
  if (!fs.existsSync(fp)) return;
  let c = fs.readFileSync(fp, 'utf8');
  const orig = c;
  vars.forEach(v => {
    const re = new RegExp('(?:^|\\n)\\s*const\\s+' + v + '\\s*=', 'g');
    let seen = 0;
    c = c.replace(re, m => { seen++; return seen === 1 ? m : m.replace('const ' + v + ' =', 'const _' + v + seen + ' ='); });
  });
  if (c !== orig) { fs.writeFileSync(fp, c); console.log(name + ': S29 fixed (' + vars.join(',') + ')'); }
});

// ── S18: automation-pipeline json() helper — explicit Content-Type ──
{
  const fp = path.join(DIR, 'automation-pipeline/index.ts');
  if (fs.existsSync(fp)) {
    let c = fs.readFileSync(fp, 'utf8');
    const orig = c;
    c = c.replace(
      /function json\(data: unknown, status = 200\) \{\n\s+return new Response\(JSON\.stringify\(data\), \{\n\s+status,/,
      `function json(data: unknown, status = 200) {\n  return new Response(JSON.stringify(data), {\n    "Content-Type": "application/json",\n    status,`
    );
    if (c !== orig) { fs.writeFileSync(fp, c); console.log('automation-pipeline: S18 json() helper explicit Content-Type'); }
  }
}
