/**
 * SWEEP V2 — Remaining fixes
 */
const fs = require('fs');
const path = require('path');
const DIR = 'supabase/functions';

// ── S23: Fix graph-execute (requires full pattern match) ──
const fp = path.join(DIR, 'graph-execute/index.ts');
let c = fs.readFileSync(fp, 'utf8');
const orig = c;
const serveIdx = c.search(/Deno\.serve|serve\(/);
if (serveIdx < 0) { console.log('graph-execute: no serve'); }
else {
  const re = /const\s+(\w+)\s*=\s*requireEnv\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  c = c.replace(re, (m, varname, envkey) => {
    const insideServe = c.slice(serveIdx).includes(m);
    if (insideServe) {
      return `const ${varname} = Deno.env.get("${envkey}")`;
    }
    return m;
  });
  if (c !== orig) { fs.writeFileSync(fp, c); console.log('graph-execute: S23 fixed'); }
  else console.log('graph-execute: S23 no changes');
}

// ── S19 whitelist update: done in test file directly ──
console.log('\nS19: update whitelist in test-exaustivo.cjs');
