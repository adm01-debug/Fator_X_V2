#!/usr/bin/env node

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC_SECRET_ALLOWLIST = new Set([
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_PUBLISHABLE_KEY',
]);

// `on` entre aspas e a forma comum em YAML 1.1, que le `on` como booleano. Sem reconhece-la o
// workflow inteiro deixava de ser inspecionado.
const ON_BLOCK = /^(?:on|"on"|'on'):\s*(?:#.*)?$/u;
const ON_INLINE = String.raw`^(?:on|"on"|'on'):\s*`;
const PR_EVENT = String.raw`["']?pull_request(?:_target)?["']?`;

export function hasPullRequestTrigger(source) {
  const lines = source.split(/\r?\n/u);
  const onIndex = lines.findIndex((line) => ON_BLOCK.test(line));

  if (onIndex === -1) {
    // on: pull_request | on: [push, pull_request] | on: { pull_request: ... }
    return new RegExp(`${ON_INLINE}(?:${PR_EVENT}\\s*(?:#.*)?$|[[{].*\\bpull_request)`, 'mu').test(source);
  }

  for (let index = onIndex + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^[A-Za-z_-][A-Za-z0-9_-]*:\s*/u.test(line)) break;
    // Qualquer indentacao do bloco vale; a lista (`- pull_request`) tambem.
    if (new RegExp(`^\\s+(?:-\\s+)?${PR_EVENT}\\s*(?::|(?:#.*)?$)`, 'u').test(line)) return true;
  }

  return false;
}

export function hasPushTriggerUnrestricted(source) {
  // Scalar: on: push (single event, no branch restriction), including quoted forms
  if (new RegExp(`${ON_INLINE}(?:"push"|'push'|push)\\s*(?:#.*)?$`, 'mu').test(source)) return true;

  // Inline array: on: [push] or on: [push, pull_request] etc.
  if (new RegExp(`${ON_INLINE}\\[[^\\]]*\\bpush\\b[^\\]]*\\]`, 'mu').test(source)) return true;

  const lines = source.replace(/\r\n?/gu, '\n').split('\n');
  const onIndex = lines.findIndex((l) => ON_BLOCK.test(l));
  if (onIndex === -1) return false;

  let pushStart = -1;
  let pushIndent = 0;
  let pushEnd = lines.length;

  for (let i = onIndex + 1; i < lines.length; i++) {
    const line = lines[i];
    // Top-level key ends the 'on:' block
    if (/^[^\s#]/.test(line)) { pushEnd = i; break; }
    // Detect: push: (empty), push: {} (inline empty mapping), push: null, push: Null, push: NULL, push: ~
    // Also handles YAML anchor form: push: &anchor-name (anchor before an implicit null value)
    const pushMatch = /^(\s+)push:\s*(?:&[^\s[\]{},]+\s*)?(?:\{\}|null|Null|NULL|~)?\s*(?:#.*)?$/.exec(line);
    if (pushMatch) { pushStart = i; pushIndent = pushMatch[1].length; continue; }
    // Detect: push: { key: value } (nonempty inline mapping)
    const pushInlineMatch = /^(\s+)push:\s*(\{[^}]+\})\s*(?:#.*)?$/.exec(line);
    if (pushInlineMatch) {
      const inlineContent = pushInlineMatch[2];
      if (
        /\bbranches:\s*\[\s*(?:"main"|'main'|main)\s*\]/.test(inlineContent) &&
        !/\btags(?:-ignore)?:/.test(inlineContent)
      ) {
        continue;
      }
      return true;
    }
    // Inside push block: detect sibling key at same or lesser indent = end of push
    if (pushStart !== -1) {
      const indentMatch = /^(\s+)\S/.exec(line);
      if (indentMatch && indentMatch[1].length <= pushIndent && !/^\s*#/.test(line)) {
        pushEnd = i; break;
      }
    }
  }

  if (pushStart === -1) return false;

  // Restricted to main only = branches: [main] (or quoted), without any tags: filter.
  // A tags: filter alongside branches: [main] means tag pushes bypass the branch restriction.
  // The block list form (branches: / - main) is the same restriction.
  const bloco = lines.slice(pushStart + 1, pushEnd);
  const inicio = bloco.findIndex((line) => /^\s+branches:\s*(?:#.*)?$/u.test(line));
  if (inicio !== -1 && !bloco.some((line) => /^\s+tags(?:-ignore)?:/.test(line))) {
    const itens = [];
    for (const line of bloco.slice(inicio + 1)) {
      const item = /^\s+-\s+(["']?)([^"'#]+?)\1\s*(?:#.*)?$/u.exec(line);
      if (!item) break;
      itens.push(item[2]);
    }
    if (itens.length === 1 && itens[0] === 'main') return false;
  }
  for (let i = pushStart + 1; i < pushEnd; i++) {
    if (
      /^\s+branches:\s*\[\s*(?:"main"|'main'|main)\s*\]\s*(?:#.*)?$/.test(lines[i]) &&
      !lines.slice(pushStart + 1, pushEnd).some((line) => /^\s+tags(?:-ignore)?:/.test(line))
    ) {
      return false;
    }
  }

  return true;
}

function _findSecretRefs(source, file) {
  const violations = [];
  const expressionPattern = /\$\{\{([\s\S]*?)\}\}/gu;
  for (const match of source.matchAll(expressionPattern)) {
    const expression = match[1];
    if (!/\bsecrets\b/u.test(expression)) continue;

    const expressionIndex = match.index ?? 0;
    const lineNumber = source.slice(0, expressionIndex).split(/\r?\n/u).length;
    const lineStart = source.lastIndexOf('\n', expressionIndex) + 1;
    const rawLine = source.slice(lineStart, source.indexOf('\n', expressionIndex) === -1
      ? source.length
      : source.indexOf('\n', expressionIndex));
    if (rawLine.trimStart().startsWith('#')) continue;

    const names = [...expression.matchAll(/\bsecrets\.([A-Za-z_][A-Za-z0-9_]*)/gu)]
      .map((m) => m[1]);
    const hasDynamicAccess = /\bsecrets\s*\[/u.test(expression);
    const hasWholeContextAccess = names.length === 0 && !hasDynamicAccess;

    for (const name of names) {
      if (!PUBLIC_SECRET_ALLOWLIST.has(name)) {
        violations.push({ file, line: lineNumber, secret: name });
      }
    }

    if (hasDynamicAccess || hasWholeContextAccess) {
      violations.push({
        file,
        line: lineNumber,
        secret: hasDynamicAccess ? 'dynamic secrets[...] access' : 'whole secrets context',
      });
    }
  }
  return violations;
}

function _findInheritLeaks(source, file) {
  // Match all YAML scalar forms of `secrets: inherit`, including anchor form `&name inherit`.
  // Restricts to horizontal whitespace ([ \t]*) to prevent crossing line boundaries,
  // and anchors to end-of-line ($) so a mapping key named `inherit` on the next line
  // is never mistaken for the inherit scalar.
  // Uses [^\s\[\]{},]+ for anchor names to cover YAML-valid names with hyphens (e.g. &all-secrets).
  const inheritMatch = /^([ \t]+)secrets:[ \t]*(?:&[^\s\[\]{},]+[ \t]+)?(?:"inherit"|'inherit'|inherit)(?:[ \t]*(?:#.*)?)?$/mu.exec(source);
  if (!inheritMatch) return [];
  const lineNumber = source.slice(0, inheritMatch.index).split(/\r?\n/u).length;
  return [{ file, line: lineNumber, secret: 'secrets:inherit (reusable workflow call)' }];
}

export function findPullRequestSecretLeaks(source, file = 'workflow.yml') {
  if (!hasPullRequestTrigger(source)) return [];
  return [..._findSecretRefs(source, file), ..._findInheritLeaks(source, file)];
}

export function findPushSecretLeaks(source, file = 'workflow.yml') {
  if (!hasPushTriggerUnrestricted(source)) return [];
  return [..._findSecretRefs(source, file), ..._findInheritLeaks(source, file)];
}

export function scanWorkflowDirectory(workflowsDirectory) {
  const seen = new Set();
  return readdirSync(workflowsDirectory)
    .filter((file) => /\.ya?ml$/u.test(file))
    .sort()
    .flatMap((file) => {
      const source = readFileSync(path.join(workflowsDirectory, file), 'utf8');
      const violations = [
        ...findPullRequestSecretLeaks(source, file),
        ...findPushSecretLeaks(source, file),
      ];
      return violations.filter((v) => {
        const key = `${v.file}:${v.line}:${v.secret}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    });
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const workflowsDirectory = path.join(root, '.github', 'workflows');
  const violations = scanWorkflowDirectory(workflowsDirectory);

  if (violations.length > 0) {
    // Em stdout de proposito: o guards.yml publica este relatorio com `| tee`, que so captura
    // stdout. Em stderr ele saia vazio justamente quando havia divida; o exit 1 marca a falha.
    for (const violation of violations) {
      console.log(
        `ERRO: ${violation.file}:${violation.line} referencia ${violation.secret} em workflow de PR ou push irrestrito.`,
      );
    }
    console.log('Mova operações privilegiadas para workflow confiável sem pull_request ou restrinja push a [main].');
    process.exitCode = 1;
    return;
  }

  console.log('OK: workflows de PR e push irrestrito nao recebem secrets privilegiados.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
