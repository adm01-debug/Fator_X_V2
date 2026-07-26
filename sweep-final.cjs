/**
 * SWEEP FINAL — Corrigir TODOS os issues restantes
 */
const fs = require('fs');
const path = require('path');
const DIR = 'supabase/functions';

// ── S23: Fix requireEnv DUPLICATE (both outside AND inside Deno.serve) ──
const S23_FILES = ['graph-execute', 'slack-events-webhook', 'whatsapp-webhook'];
S23_FILES.forEach(name => {
  const fp = path.join(DIR, name, 'index.ts');
  if (!fs.existsSync(fp)) return;
  let c = fs.readFileSync(fp, 'utf8');
  const serveIdx = c.indexOf('Deno.serve');
  if (serveIdx < 0) return;
  // Remove requireEnv from inside serve (keep outside — runs at cold start)
  const serveBody = c.slice(serveIdx);
  const insideServe = serveBody.match(/const\s+\w+\s*=\s*requireEnv\s*\(/g) || [];
  if (insideServe.length === 0) { console.log(name + ': S23 already clean'); return; }
  // For each requireEnv inside serve, use Deno.env.get instead
  let newServe = serveBody.replace(/const\s+(\w+)\s*=\s*requireEnv\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    'const $1 = Deno.env.get("$2")');
  if (newServe !== serveBody) {
    c = c.slice(0, serveIdx) + newServe;
    fs.writeFileSync(fp, c);
    console.log(name + ': S23 fixed (requireEnv inside → Deno.env.get)');
  }
});

// ── S29: Fix ALL remaining duplicate declarations ──
const S29_FIXES = {
  'kb-analyze-gaps': ['parsed'],
  'llm-gateway': ['labels', 'startTime', 'latencyMs', 'costUsd', 'sorted'],
  'memory-tools': ['parsed'],
};
Object.entries(S29_FIXES).forEach(([name, dupVars]) => {
  const fp = path.join(DIR, name, 'index.ts');
  if (!fs.existsSync(fp)) return;
  let c = fs.readFileSync(fp, 'utf8');
  const orig = c;
  dupVars.forEach(v => {
    const re = new RegExp('(?:^|\\n)\\s*const\\s+' + v + '\\s*=', 'g');
    let seen = 0;
    c = c.replace(re, m => { seen++; return seen === 1 ? m : m.replace('const ' + v + ' =', 'const _' + v + seen + ' ='); });
  });
  if (c !== orig) { fs.writeFileSync(fp, c); console.log(name + ': S29 fixed (' + dupVars.join(',') + ')'); }
  else console.log(name + ': S29 no changes');
});

// ── S18: Add Content-Type to confirmed real issues ──
const S18_FIXES = {
  'agent-conversational-builder': [109],
  'agent-eval-runner': [247, 252],
  'agent-workflow-runner': [178],
  'automation-pipeline': [113],
  'bitrix24-webhook': [164, 181, 199, 207, 250],
};
Object.entries(S18_FIXES).forEach(([name, lines]) => {
  const fp = path.join(DIR, name, 'index.ts');
  if (!fs.existsSync(fp)) return;
  let c = fs.readFileSync(fp, 'utf8');
  const allLines = c.split('\n');
  let changed = 0;
  lines.forEach(l => {
    const idx = l - 1;
    const line = allLines[idx];
    // Check if Content-Type already present nearby
    const nearContentType = allLines.slice(Math.max(0, idx - 3), idx + 2).some(ln => /Content-Type/.test(ln));
    if (nearContentType) return;
    // Add Content-Type to headers spread
    if (/headers:\s*\{\s*\.{3}/.test(line) || /headers:\s*\{[^}]*\}\s*,/.test(line)) {
      allLines[idx] = line.replace(/(headers:\s*\{[^}]*?)(})\s*,?/, '$1, "Content-Type": "application/json" }');
      changed++;
    } else if (/new\s+Response\s*\(/.test(line)) {
      // Add third arg with headers
      allLines[idx] = line.replace(
        /new\s+Response\s*\(([^,]+),\s*(\{[^}]*status[^}]*\})\s*\)/,
        'new Response($1, { ...$2, "Content-Type": "application/json" })'
      );
      changed++;
    }
  });
  if (changed > 0) { fs.writeFileSync(fp, allLines.join('\n')); console.log(name + ': S18 fixed ' + changed + ' lines'); }
  else console.log(name + ': S18 no changes (may already have Content-Type)');
});
