// Gera scripts/shims/lucide.ts — reexporta apenas os icones lucide usados em src/.
// Rodar de novo sempre que um icone novo for importado de "lucide-react":
//   node scripts/gen-lucide-shim.mjs
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const barrelPath = path.join(root, 'node_modules/lucide-react/dist/esm/lucide-react.mjs');
const barrel = fs.readFileSync(barrelPath, 'utf8');

const aliasToFile = new Map();
for (const m of barrel.matchAll(/export \{([^}]*)\} from '\.\/icons\/([a-z0-9-]+)\.mjs'/g)) {
  for (const alias of m[1].matchAll(/default as ([A-Za-z0-9_]+)/g)) aliasToFile.set(alias[1], m[2]);
}

const typeOnly = new Set(['LucideIcon', 'LucideProps', 'IconNode']);
const names = new Set();
const importRe = /import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+["']lucide-react["']/gs;
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.tsx?$/.test(entry.name)) {
      for (const m of fs.readFileSync(full, 'utf8').matchAll(importRe)) {
        for (const raw of m[1].split(',')) {
          const name = raw.trim().replace(/^type\s+/, '').split(' as ')[0].trim();
          if (name && !typeOnly.has(name)) names.add(name);
        }
      }
    }
  }
};
walk(path.join(root, 'src'));

const missing = [...names].filter((n) => !aliasToFile.has(n));
if (missing.length) {
  console.error('Icones sem correspondencia no lucide:', missing.join(', '));
  process.exit(1);
}

const lines = [
  '// GERADO por scripts/gen-lucide-shim.mjs — NAO editar a mao.',
  '// O barrel do lucide-react 1.x faz `import * as index from "./icons/index.mjs"`',
  '// e reexporta `icons`, arrastando ~1600 icones para o bundle. Este modulo',
  '// reexporta apenas os icones usados em src/.',
  'export type { LucideIcon, LucideProps } from "lucide-react";',
  '',
  ...[...names].sort().map((n) => `export { default as ${n} } from "lucide-react/icons/${aliasToFile.get(n)}";`),
  '',
];
fs.mkdirSync(path.join(root, 'scripts/shims'), { recursive: true });
fs.writeFileSync(path.join(root, 'scripts/shims/lucide.ts'), lines.join('\n'), 'utf8');
console.log(`scripts/shims/lucide.ts: ${names.size} icones`);
