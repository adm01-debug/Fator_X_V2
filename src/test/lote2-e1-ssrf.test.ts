/**
 * Endereço que vem de fora (usuário, regra gravada ou modelo) não leva a edge para a rede interna:
 * browser-agent-run (A0688), automation-pipeline (A0716/A0717), audio-transcribe e doc-ocr
 * (A0758, DOC-OCR-02).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { isPrivateHost } from '../../supabase/functions/_shared/scheduleTarget.ts';
import {
  carregarEdge,
  estado,
  gravado,
  interceptarFetch,
  limparEstado,
  pedido,
  type Handler,
} from './lote2-e1-suporte';

vi.mock('https://esm.sh/@supabase/supabase-js@2.49.4', async () => (await import('./lote2-e1-suporte')).modSupabase); // prettier-ignore
vi.mock('https://esm.sh/zod@4.6.6', async () => (await import('./lote2-e1-suporte')).modZod);
vi.mock('https://deno.land/std@0.168.0/http/server.ts', async () => (await import('./lote2-e1-suporte')).modHttp); // prettier-ignore
vi.mock('https://deno.land/x/xhr@0.1.0/mod.ts', () => ({}));
vi.mock('https://deno.land/std@0.168.0/encoding/base64.ts', async () => (await import('./lote2-e2-suporte')).modBase64); // prettier-ignore
vi.mock('https://deno.land/std@0.208.0/crypto/timing_safe_equal.ts', () => ({
  timingSafeEqual: (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), // prettier-ignore
}));
vi.mock('../../supabase/functions/_shared/edgeTelemetry.ts', async () => (await import('./lote2-e1-suporte')).modTelemetria); // prettier-ignore

const METADADOS = 'http://169.254.169.254/latest/meta-data/';
const WS = '22222222-2222-4222-8222-222222222222';
const REGRA = '11111111-1111-4111-8111-111111111111';

let navegador: Handler;
let automacao: Handler;
let transcricao: Handler;
let ocr: Handler;

beforeAll(async () => {
  navegador = await carregarEdge('browser-agent-run');
  automacao = await carregarEdge('automation-pipeline');
  transcricao = await carregarEdge('audio-transcribe');
  ocr = await carregarEdge('doc-ocr');
});

beforeEach(() => {
  limparEstado();
  estado.tabelas.workspace_members = [{ id: 'm1', user_id: 'u1', workspace_id: WS }];
});

/** Cada pedido usa um usuário próprio: o limite por minuto não é o assunto daqui. */
let seq = 0;
const novoUsuario = () => {
  const id = `u-ssrf-${seq++}`;
  estado.tabelas.workspace_members.push({ id, user_id: id, workspace_id: WS });
  return `Bearer usuario:${id}`;
};

describe('faixas internas', () => {
  it.each(['[::1]', '[::ffff:a9fe:a9fe]', '[fd00::1]', 'localhost.', '10.0.0.1', 'x.internal'])(
    'recusa %s',
    (host) => expect(isPrivateHost(host)).toBe(true),
  );
  it.each(['fcbarcelona.com', 'fdic.gov', '[2606:4700::1111]', 'promobrindes.com.br'])(
    'aceita %s',
    (host) => expect(isPrivateHost(host)).toBe(false),
  );
});

describe('browser-agent-run', () => {
  const decisao = (args: Record<string, unknown>) =>
    new Response(
      JSON.stringify({
        choices: [
          { message: { tool_calls: [{ function: { arguments: JSON.stringify(args) } }] } },
        ],
      }),
    );
  const pagina = () => new Response('<title>ok</title>', { headers: { 'content-type': 'text/html' } }); // prettier-ignore
  const pedir = (start_url: string) =>
    navegador(pedido({ goal: 'ler a página', start_url, max_steps: 2 }, novoUsuario()));

  it.each([METADADOS, 'http://localhost:8000/', 'file:///etc/passwd', 'https://u:s@site.com/'])(
    'não abre sessão nem busca %s',
    async (url) => {
      const chamadas = interceptarFetch(pagina);
      // `file:` já cai no contrato (422); os demais, na conferência de destino (400).
      expect([400, 422]).toContain((await pedir(url)).status);
      expect(chamadas).toEqual([]);
      expect(gravado('browser_sessions', 'insert')).toEqual([]);
    },
  );

  it('não segue o modelo quando ele manda navegar para dentro', async () => {
    const chamadas = interceptarFetch((url) =>
      url.includes('site.com')
        ? pagina()
        : decisao({ action: 'navigate', text: METADADOS, reasoning: 'x' }),
    );
    expect(await (await pedir('https://site.com/')).json()).toMatchObject({ status: 'failed' });
    expect(chamadas.map((c) => c.url)).not.toContain(METADADOS);
  });

  it('não segue redirecionamento para dentro, mas segue o público', async () => {
    const chamadas = interceptarFetch((url) => {
      if (url === 'https://site.com/') return new Response(null, { status: 302, headers: { location: '/novo' } }); // prettier-ignore
      if (url === 'https://site.com/novo') return new Response(null, { status: 302, headers: { location: METADADOS } }); // prettier-ignore
      return pagina();
    });
    expect(await (await pedir('https://site.com/')).json()).toMatchObject({ status: 'failed' });
    expect(chamadas.map((c) => c.url)).toEqual(['https://site.com/', 'https://site.com/novo']);
  });

  it('página pública continua funcionando', async () => {
    interceptarFetch((url) =>
      url.includes('site.com')
        ? pagina()
        : decisao({ action: 'done', result: 'achei', reasoning: 'x' }),
    );
    expect(await (await pedir('https://site.com/')).json()).toMatchObject({
      status: 'completed',
      final_result: 'achei',
    });
  });
});

describe('automation-pipeline', () => {
  const comRegra = (url: string) => {
    estado.tabelas.automation_rules = [
      { id: REGRA, workspace_id: WS, is_active: true, action_type: 'webhook', action_config: { url }, run_count: 0 }, // prettier-ignore
    ];
  };

  it('regra de outro workspace responde 404 e não executa', async () => {
    comRegra('https://cliente.com/gancho');
    const chamadas = interceptarFetch(() => new Response('ok'));
    const res = await automacao(pedido({ rule_id: REGRA }, 'Bearer usuario:intruso'));
    expect(res.status).toBe(404);
    expect(chamadas).toEqual([]);
    expect(estado.gravacoes).toEqual([]);
  });

  it('não chama destino interno e registra a falha', async () => {
    comRegra(METADADOS);
    const chamadas = interceptarFetch(() => new Response('ok'));
    const res = await automacao(pedido({ rule_id: REGRA }, novoUsuario()));
    expect(await res.json()).toMatchObject({ status: 'failed', result: { ok: false } });
    expect(chamadas).toEqual([]);
    expect(gravado('automation_logs', 'insert')[0]).toMatchObject({ status: 'failed' });
  });

  it.each([
    [200, 'success'],
    [500, 'failed'],
  ])('destino público que responde %i fica como %s', async (status, esperado) => {
    comRegra(`https://cliente-${status}.com/gancho`);
    // Sem segredo de assinatura a entrega é recusada antes de sair.
    estado.rpc.workspace_secret_value = () => ({ data: 'segredo-do-workspace', error: null });
    interceptarFetch(() => new Response('ok', { status }));
    const res = await automacao(pedido({ rule_id: REGRA }, novoUsuario()));
    expect(await res.json()).toMatchObject({ status: esperado });
    expect(gravado('automation_logs', 'insert')[0]).toMatchObject({ status: esperado });
  });
});

describe('download de áudio e imagem por link', () => {
  const casos: Array<[string, () => Handler, string]> = [
    ['audio-transcribe', () => transcricao, 'audio_url'],
    ['doc-ocr', () => ocr, 'image_url'],
  ];

  it.each(casos)('%s não busca endereço interno', async (_nome, edge, campo) => {
    const chamadas = interceptarFetch(() => new Response('x'));
    expect((await edge()(pedido({ [campo]: METADADOS }, novoUsuario()))).status).toBe(400);
    expect(chamadas).toEqual([]);
  });

  it.each(casos)('%s para de ler no teto', async (_nome, edge, campo) => {
    let lidos = 0;
    interceptarFetch(
      () =>
        new Response(
          new ReadableStream({
            pull(c) {
              lidos += 1;
              c.enqueue(new Uint8Array(1024 * 1024));
              if (lidos === 40) c.close();
            },
          }),
        ),
    );
    const res = await edge()(pedido({ [campo]: 'https://site.com/grande' }, novoUsuario()));
    expect(res.status).toBe(413);
    expect(lidos).toBeLessThan(30);
  });

  it('doc-ocr lê foto grande e aceita o nome de ação do smolagent (A0724)', async () => {
    const chamadas = interceptarFetch((url) =>
      url.includes('site.com')
        ? new Response(Uint8Array.from([0xff, 0xd8, 0xff, ...new Uint8Array(400_000)]), { headers: { 'content-type': 'image/jpeg' } }) // prettier-ignore
        : new Response(JSON.stringify({ choices: [{ message: { content: 'texto lido' } }] })),
    );
    const res = await ocr(
      pedido({ action: 'extract_text', image_url: 'https://site.com/nota.jpg' }, novoUsuario()),
    );
    expect(await res.json()).toMatchObject({ text: 'texto lido', action: 'ocr' });
    expect(chamadas).toHaveLength(2);
  });
});
