/**
 * O gerenciador é npm (`npm ci` no CI e na Vercel). Os lockfiles do bun ficavam parados ao
 * lado e faziam os scripts de contexto declararem o projeto como "bun".
 */
import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const existe = (nome: string) => existsSync(resolve(process.cwd(), nome));

describe('um lockfile só', () => {
  it('só o package-lock.json', () => {
    expect(existe('package-lock.json')).toBe(true);
    for (const nome of ['bun.lock', 'bun.lockb', 'yarn.lock', 'pnpm-lock.yaml']) {
      expect(existe(nome), `${nome} voltou ao repositório`).toBe(false);
    }
  });
});
