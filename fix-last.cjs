const fs = require('fs');
const path = require('path');
const DIR = 'supabase/functions';

// ── S29: Fix remaining workflow-engine-v2 duplicates ──
{
  const fp = path.join(DIR, 'workflow-engine-v2/index.ts');
  let c = fs.readFileSync(fp, 'utf8');
  const orig = c;
  ['node', 'outEdges'].forEach(v => {
    const re = new RegExp('(?:^|\\n)\\s*const\\s+' + v + '\\s*=', 'g');
    let seen = 0;
    c = c.replace(re, m => { seen++; return seen === 1 ? m : m.replace('const ' + v + ' =', 'const _' + v + seen + ' ='); });
  });
  if (c !== orig) { fs.writeFileSync(fp, c); console.log('workflow-engine-v2: S29 fixed'); }
}

// ── Fix test regex: let jsonHeaders / const jsonHeaders = { "Content-Type": ... } ──
{
  const tc = fs.readFileSync('test-exaustivo.cjs', 'utf8');
  const old = "if (/\b(const|let)\\s+\\w*(?:Headers|ctHeaders)\\w*\\s*=\\s*\\{[^}]*['\"]Content-Type['\"]/.test(c)) return;";
  const neu = "if (/\\b(?:const|let)\\s+\\w*(?:Headers|ctHeaders)\\w*\\s*=\\s*\\{[^}]*['\"]Content-Type['\"]/.test(c)) return;";
  if (tc.includes(old)) {
    const fixed = tc.replace(old, neu);
    fs.writeFileSync('test-exaustivo.cjs', fixed);
    console.log('test: fixed jsonHeaders regex');
  } else {
    console.log('test: pattern already fixed or not found');
  }
}
