/**
 * Etapa 026 do Plano de IA — painel de saude da porta.
 *
 * O painel so e util se: existir, exigir sessao e papel de gestao, devolver so o
 * consumo do proprio workspace e so agregado (sem prompt nem dado de cliente), e o
 * no_ar seguir as travas de verdade.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const FONTE = readFileSync(join(process.cwd(), 'supabase/functions/llm-gateway/index.ts'), 'utf8');
const PAGINA = readFileSync(join(process.cwd(), 'src/pages/SaudePortaPage.tsx'), 'utf8');
const APP = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');
const MENU = readFileSync(join(process.cwd(), 'src/components/layout/AppSidebar.tsx'), 'utf8');
const PERMISSOES = readFileSync(join(process.cwd(), 'src/lib/navegacao/permissoesMenu.ts'), 'utf8');

describe('etapa 026 — painel de saude da porta', () => {
  it('exige sessao antes de responder: a rota vem depois do pedido de autorizacao', () => {
    const rota = FONTE.indexOf("endsWith('/saude')");
    const auth = FONTE.indexOf("req.headers.get('Authorization')");
    expect(rota).toBeGreaterThan(-1);
    expect(auth).toBeGreaterThan(-1);
    expect(rota).toBeGreaterThan(auth);
  });

  it('exige papel de gestao, perguntado com a sessao da pessoa', () => {
    expect(FONTE).toContain("supabase.rpc('ia_credito_ve_painel')");
    expect(FONTE).toContain('health_not_manager');
  });

  it('so devolve numeros do workspace de quem pediu', () => {
    expect(FONTE).toContain('async function lerSaude(janelaMin: number, workspaceId: string)');
    expect(FONTE).toContain("url.searchParams.set('workspace_id', `eq.${workspaceId}`)");
  });

  it('responde 503 quando a porta nao esta no ar', () => {
    expect(FONTE).toContain('status: saude.no_ar ? 200 : 503');
  });

  it('no_ar segue as travas degradadas de verdade', () => {
    expect(FONTE).toContain('resposta.no_ar = travas.length === 0;');
    expect(FONTE).toContain('const travas = degradedGuardrails();');
  });

  it('le taxa de erro e tempo de resposta do consumo gravado', () => {
    expect(FONTE).toContain("url.searchParams.set('record_type', 'eq.llm_call')");
    expect(FONTE).toContain('latencia_p95_ms');
    expect(FONTE).toContain('taxa_erro');
  });

  it('nao devolve prompt nem mensagem: o select e so de agregado', () => {
    expect(FONTE).toContain("url.searchParams.set('select', 'metadata,cost_usd,created_at')");
    expect(FONTE).not.toMatch(/select.*\bprompt\b/);
  });

  it('mostra o estado do disjuntor de cada provedor', () => {
    expect(FONTE).toContain('getBreaker(provedor).snapshot().state');
  });

  it('a pagina esta registrada, no menu e consome o endpoint', () => {
    expect(APP).toContain('path="/saude-da-porta"');
    expect(APP).toContain("import('./pages/SaudePortaPage')");
    expect(MENU).toContain("url: '/saude-da-porta'");
    expect(PAGINA).toContain('llm-gateway/saude?janela_min=');
  });

  it('rota e link do menu so para administrador', () => {
    expect(APP).toMatch(
      /path="\/saude-da-porta"[\s\S]{0,300}<ProtectedRoute permission="monitoring\.read">/,
    );
    expect(PERMISSOES).toContain("'/saude-da-porta': 'monitoring.read'");
    expect(MENU).toContain("'/saude-da-porta'");
  });

  it('o painel traz os tres numeros pedidos pelo dono', () => {
    expect(PAGINA).toContain('Estado');
    expect(PAGINA).toContain('Taxa de erro');
    expect(PAGINA).toContain('Tempo de resposta');
  });
});
