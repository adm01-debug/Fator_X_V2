/**
 * Etapa 287 do `docs/qa/04-PLANO.md` (UI-ORPH-01).
 *
 * Quatro paths antigos serviam a mesma pagina que outro path ja serve, e nenhum deles
 * era alcancavel pela UI. Podem estar em favorito ou documento do cliente, entao viram
 * `<Navigate replace>` em vez de sumirem: o link antigo continua levando ao lugar certo.
 *
 * O `App` inteiro nao serve para medir isso -- sem sessao o `AuthGuardLayout` manda
 * qualquer path para `/auth` e todo caso passaria por engano. Aqui as rotas sao montadas
 * soltas, sem guarda, com destinos de sonda que imprimem o pathname final.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, Navigate } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';

function Sonda({ nome }: { nome: string }) {
  return <div>destino:{nome}</div>;
}

function montar(entrada: string) {
  return render(
    <MemoryRouter initialEntries={[entrada]}>
      <Routes>
        <Route path="/dashboard" element={<Navigate to="/" replace />} />
        <Route path="/super-cerebro" element={<Navigate to="/brain" replace />} />
        <Route path="/deploy/openclaw" element={<Navigate to="/openclaw" replace />} />
        <Route path="/vendas" element={<Navigate to="/crm" replace />} />
        <Route path="/" element={<Sonda nome="dashboard" />} />
        <Route path="/brain" element={<Sonda nome="brain" />} />
        <Route path="/openclaw" element={<Sonda nome="openclaw" />} />
        <Route path="/crm" element={<Sonda nome="crm" />} />
      </Routes>
    </MemoryRouter>,
  );
}

const APP = fs.readFileSync(path.resolve(__dirname, '../App.tsx'), 'utf8');

describe('paths-alias antigos (etapa 287)', () => {
  it.each([
    ['/dashboard', '/'],
    ['/super-cerebro', '/brain'],
    ['/deploy/openclaw', '/openclaw'],
    ['/vendas', '/crm'],
  ])('App.tsx registra %s como redirect para %s', (de, para) => {
    expect(APP).toContain(`path="${de}" element={<Navigate to="${para}" replace />}`);
  });

  it.each(['/builder', '/agent-builder', '/super-cerebro/n/:notebookId/note/:noteId'])(
    'App.tsx não serve mais %s',
    (morto) => {
      expect(APP).not.toContain(`path="${morto}"`);
    },
  );

  it.each([
    ['/dashboard', 'dashboard'],
    ['/super-cerebro', 'brain'],
    ['/deploy/openclaw', 'openclaw'],
    ['/vendas', 'crm'],
  ])('%s leva ao destino %s', (entrada, destino) => {
    montar(entrada);
    expect(screen.getByText(`destino:${destino}`)).toBeTruthy();
  });
});
