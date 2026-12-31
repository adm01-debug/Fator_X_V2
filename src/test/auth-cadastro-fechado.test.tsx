/**
 * Cadastro livre fechado na producao (ordem do dono, 31/12/2026 11:27).
 *
 * O Supabase responde "Signups not allowed" a qualquer `auth.signUp`. Enquanto a tela
 * oferecia "Criar conta", quem tentava caia num erro de servidor sem explicacao. Agora
 * a tela de login nao oferece cadastro e diz o caminho: peca acesso ao administrador.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const TELA = fs.readFileSync(path.join(ROOT, 'src/pages/AuthPage.tsx'), 'utf8');

describe('tela de login com o cadastro livre fechado', () => {
  it('nao oferece criar conta', () => {
    expect(TELA).not.toMatch(/Criar conta/);
    expect(TELA).not.toMatch(/Criar sua conta/);
  });

  it('diz que o acesso e pelo administrador', () => {
    expect(TELA).toContain('peca acesso ao administrador'.replace('peca', 'pe\u00e7a'));
  });

  it('continua entrando e recuperando senha', () => {
    expect(TELA).toContain('Entrar');
    expect(TELA).toMatch(/Recuperar senha/);
    expect(TELA).toMatch(/handleForgotPassword/);
  });
});