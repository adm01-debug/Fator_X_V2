#!/usr/bin/env node
/**
 * Garante que docs/api/openapi.yaml cobre exatamente as edge functions
 * publicas de supabase/functions.
 *
 * O arquivo ja ficou defasado em 22 edges porque nada verificava isso no CI.
 */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const FUNCTIONS_DIR = 'supabase/functions';
const SPEC = 'docs/api/openapi.yaml';

const functions = readdirSync(FUNCTIONS_DIR).filter(
  (f) => !f.startsWith('_') && !f.includes('.'),
);

const spec = readFileSync(SPEC, 'utf8');
const documented = new Set();
for (const line of spec.split('\n')) {
  const m = /^ {2}\/([A-Za-z0-9._-]+):\s*$/.exec(line);
  if (m) documented.add(m[1]);
}

const missing = functions.filter((f) => !documented.has(f));
const orphan = [...documented].filter((d) => !functions.includes(d));

if (missing.length || orphan.length) {
  if (missing.length) {
    console.error(`Faltam ${missing.length} edge(s) na especificacao:`);
    for (const m of missing) console.error(`  - ${m}`);
  }
  if (orphan.length) {
    console.error(`${orphan.length} path(s) documentados sem edge correspondente:`);
    for (const o of orphan) console.error(`  - ${o}`);
  }
  console.error('\nRode `npm run openapi:generate` para regenerar.');
  process.exit(1);
}

console.log(`OK: ${functions.length} edges, ${documented.size} paths, correspondencia exata.`);
