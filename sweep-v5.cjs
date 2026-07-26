/**
 * SWEEP FINAL V5 — Last 2 categories
 */
const fs = require('fs');
const path = require('path');
const DIR = 'supabase/functions';

// ── S29: Fix remaining duplicates ──
const DUP = {
  'product-mockup': ['resultBuffer', 'genResp', 'resultBase64'],
  'rag-embed-backfill': ['msg'],
  'rag-ingest': ['chunks'],
  'rag-rerank': ['resp'],
  'smolagent-runtime': ['model', 'maxSteps'],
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
  else console.log(name + ': no changes');
});

// ── S18: Verify migrate-helper, product-mockup, smolagent-runtime responses ──
['migrate-helper', 'product-mockup', 'smolagent-runtime'].forEach(name => {
  const fp = path.join(DIR, name, '/index.ts'.replace('/', ''));
  // Use correct path
  const fp2 = path.join(DIR, name + '/index.ts');
  if (!fs.existsSync(fp2)) return;
  const c = fs.readFileSync(fp2, 'utf8');
  const lines = c.split('\n');
  const targetLines = name === 'migrate-helper' ? [19, 20, 27, 28]
                     : name === 'product-mockup' ? [13, 14]
                     : [14, 15];
  console.log('--- ' + name + ' ---');
  targetLines.forEach(l => {
    if (l <= lines.length) console.log('  ' + l + ': ' + JSON.stringify(lines[l-1]));
  });
});
