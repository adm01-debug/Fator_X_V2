import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const raiz = resolve(__dirname, '..', '..');
const ler = (rel: string) => readFileSync(resolve(raiz, rel), 'utf-8');

const itensDoMenu = [
  ...ler('src/components/layout/AppSidebar.tsx').matchAll(/\{ title: '([^']+)', url: '([^']+)'/g),
].map(([, titulo, url]) => ({ titulo, url }));

function rotasDoApp(): Record<string, string> {
  const texto = ler('src/App.tsx');
  const mapa: Record<string, string> = {};
  const blocos = texto.matchAll(/path="([^"]+)"\s*\n\s*element=\{(.{0,700}?)\n {20,22}\}/gs);
  for (const bloco of blocos) {
    const componentes = [...bloco[2].matchAll(/<([A-Z]\w+)/g)]
      .map((m) => m[1])
      .filter((nome) => !['SafePage', 'ProtectedRoute', 'Suspense'].includes(nome));
    if (componentes.length > 0) mapa[bloco[1]] = componentes[componentes.length - 1];
  }
  return mapa;
}

function tituloDaTela(componente: string): string | undefined {
  try {
    const texto = ler(`src/pages/${componente}.tsx`);
    const achado = texto.match(/title="([^"]+)"/);
    return achado?.[1];
  } catch {
    return undefined;
  }
}

const rotas = rotasDoApp();

describe('E129 - o menu usa o mesmo nome da tela', () => {
  it('nenhum rotulo do menu se repete', () => {
    const vistos = new Map<string, string>();
    for (const { titulo, url } of itensDoMenu) {
      expect(vistos.has(titulo), `${titulo} aparece em ${vistos.get(titulo)} e ${url}`).toBe(false);
      vistos.set(titulo, url);
    }
  });

  it('cobre as telas que estavam divergentes', () => {
    expect(itensDoMenu.length).toBeGreaterThanOrEqual(115);
  });

  const rotasConferidas = [
    '/memory',
    '/tools',
    '/prompts',
    '/synthetic-data',
    '/compliance-reports',
    '/compliance-frameworks',
    '/observability/synthetic',
    '/observability/playbooks',
    '/voice',
    '/voice-agents',
    '/marketplace-pro',
    '/rbac/roles',
    '/settings',
    '/budgets',
  ];

  it.each(rotasConferidas)('%s tem rotulo do menu igual ao titulo da tela', (rota) => {
    const item = itensDoMenu.find((i) => i.url === rota);
    expect(item, `rota ${rota} ausente do menu`).toBeTruthy();
    const componente = rotas[rota];
    expect(componente, `rota ${rota} sem componente mapeado`).toBeTruthy();
    const titulo = tituloDaTela(componente!);
    expect(titulo, `componente ${componente} sem titulo`).toBeTruthy();
    expect(item!.titulo).toBe(titulo);
  });

  it('os pares confundiveis continuam distintos', () => {
    expect(itensDoMenu.find((i) => i.url === '/synthetic-data')?.titulo).toBe('Dados Sintéticos');
    expect(itensDoMenu.find((i) => i.url === '/observability/synthetic')?.titulo).toBe(
      'Monitoramento Sintético',
    );
    expect(itensDoMenu.find((i) => i.url === '/observability/playbooks')?.titulo).toBe(
      'Playbooks de Incidente',
    );
    expect(itensDoMenu.find((i) => i.url === '/security/ir')?.titulo).toBe('Playbooks de IR');
    expect(itensDoMenu.find((i) => i.url === '/compliance-reports')?.titulo).toBe(
      'Relatórios de Conformidade',
    );
    expect(itensDoMenu.find((i) => i.url === '/compliance-frameworks')?.titulo).toBe(
      'Frameworks de Compliance',
    );
  });
});
