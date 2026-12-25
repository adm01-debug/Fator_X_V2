import { describe, expect, it } from 'vitest';

import {
  criarTetoPorSessao,
  limparEvento,
  limparSpan,
  limparTrilha,
  mascararTexto,
  mascararValor,
  semQueryString,
} from '@/lib/sentryPrivacidade';

const dois = (n: number) => String(n).padStart(2, '0');

describe('mascararTexto', () => {
  it('troca e-mail, CPF, telefone e token por marcadores', () => {
    expect(mascararTexto('falha ao salvar maria.silva@cliente.com.br')).toBe(
      'falha ao salvar [email]',
    );
    expect(mascararTexto('cpf 123.456.789-09 inválido')).toBe('cpf [cpf] inválido');
    expect(mascararTexto('cpf 12345678909 inválido')).toBe('cpf [cpf] inválido');
    expect(mascararTexto('contato (11) 98765-4321')).toBe('contato [telefone]');
    expect(mascararTexto('whats +55 11 987654321')).toBe('whats [telefone]');
    // Token falso montado em pedaços: escrito inteiro, o gitleaks reprova a PR.
    const token = ['eyJhbGciOiJIUzI1NiIs', 'eyJzdWIiOiIxMjM0NTY3ODkw', 'SflKxwRJSMeKKF2QT4'].join(
      '.',
    );
    expect(mascararTexto(`Bearer ${token}`)).toBe('Bearer [token]');
  });

  it('esconde o valor da chave em erro do Postgres, qualquer que seja a coluna', () => {
    expect(mascararTexto('duplicate key: Key (nome)=(Maria da Silva) already exists.')).toBe(
      'duplicate key: Key (nome)=([valor]) already exists.',
    );
    expect(mascararTexto('Key (empresa_id, cpf)=(7, 12345678909) already exists')).toBe(
      'Key (empresa_id, cpf)=([valor]) already exists',
    );
  });
});

describe('bateria de cenários: dado de pessoa nunca passa', () => {
  const frases = [
    (x: string) => `Erro ao salvar colaborador ${x}`,
    (x: string) => `${x} não encontrado`,
    (x: string) => `payload={"campo":"${x}","ok":false}`,
    (x: string) => `filtro=eq.${x} recusado pelo banco`,
  ];

  it('600 CPFs em 3 formatos e 4 frases', () => {
    let conferidos = 0;
    for (let i = 0; i < 200; i += 1) {
      const d = String((12345678901 + i * 48611777) % 100000000000).padStart(11, '0');
      const formatos = [
        d,
        `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`,
        `${d.slice(0, 9)}-${d.slice(9)}`,
      ];
      for (const cpf of formatos) {
        const saida = mascararTexto(frases[i % frases.length](cpf));
        expect(saida, cpf).not.toContain(cpf);
        expect(saida, cpf).not.toMatch(/\d{5,}/);
        conferidos += 1;
      }
    }
    expect(conferidos).toBe(600);
  });

  it('telefones de todos os DDDs em 7 formatos', () => {
    let conferidos = 0;
    for (let ddd = 11; ddd <= 99; ddd += 1) {
      const a = dois((ddd * 37) % 100) + dois((ddd * 53) % 100);
      const b = dois((ddd * 71) % 100) + dois((ddd * 89) % 100);
      const formatos = [
        `(${ddd}) 9${a}-${b}`,
        `${ddd} 9${a} ${b}`,
        `${ddd}9${a}${b}`,
        `+55 ${ddd} 9${a}-${b}`,
        `+55${ddd}9${a}${b}`,
        `(${ddd}) ${a}-${b}`,
        `${ddd}.9${a}.${b}`,
      ];
      for (const fone of formatos) {
        const saida = mascararTexto(frases[ddd % frases.length](fone));
        // 11 dígitos colados também têm formato de CPF: o rótulo pode ser um ou outro.
        expect(saida, fone).toMatch(/\[(telefone|cpf)\]/);
        expect(saida, fone).not.toContain(b);
        conferidos += 1;
      }
    }
    expect(conferidos).toBe(89 * 7);
  });

  it('120 e-mails com nomes, pontos, sinais e domínios variados', () => {
    const nomes = ['maria', 'joao.silva', 'ana_paula', 'c.souza+teste', 'compras-01', 'J.P'];
    const dominios = ['gmail.com', 'empresa.com.br', 'sicoob.coop.br', 'x.io', 'sub.dominio.org'];
    let conferidos = 0;
    for (let i = 0; i < 120; i += 1) {
      const email = `${nomes[i % nomes.length]}${i}@${dominios[i % dominios.length]}`;
      const saida = mascararTexto(frases[i % frases.length](email));
      expect(saida, email).not.toContain('@');
      expect(saida, email).toContain('[email]');
      conferidos += 1;
    }
    expect(conferidos).toBe(120);
  });

  it('vários dados na mesma frase', () => {
    expect(mascararTexto('cliente ana@x.com, cpf 111.222.333-44, fone (62) 99999-8888, fim')).toBe(
      'cliente [email], cpf [cpf], fone [telefone], fim',
    );
  });
});

describe('bateria de cenários: texto técnico fica intacto', () => {
  const intactos: string[] = [
    "TypeError: Cannot read properties of undefined (reading 'map')",
    'ChunkLoadError: Loading chunk 482 failed.',
    'at render (https://www.promogifts.com.br/assets/index-a1b2c3d4.js:1:234567)',
    'Request failed with status code 500',
    'pedido 4512 com 300 itens em 2026-12-25T12:31:40.994Z',
    'versão 11.27.0 do SDK, build 18.0.1',
    'CNPJ 12.345.678/0001-90 sem inscrição estadual',
    'total R$ 12.345,67 em 3 parcelas de R$ 4.115,22',
    'timeout de 30000ms excedido na rota /orcamentos/novo',
    'JSON inválido na posição 1024 de 2048',
    'commit 53dc37eab8f45f2ab9bd72a649530437bcfe7e10',
    'duração 0.35s, 100%, 1920x1080, porta 5432',
    'relation "public.product_variants" does not exist',
    'new row violates row-level security policy for table "quotes"',
  ];
  for (let i = 0; i < 100; i += 1) {
    const h = (n: number, t: number) =>
      ((i + 1) * n * 2654435761).toString(16).padStart(t, '0').slice(-t);
    intactos.push(
      `registro ${h(3, 8)}-${h(5, 4)}-4${h(7, 3)}-a${h(11, 3)}-${h(13, 12)} não existe`,
    );
    intactos.push(`item ${i * 977 + 1} do lote ${i + 1}`);
  }

  it(`${intactos.length} frases sem dado de pessoa não mudam`, () => {
    for (const texto of intactos) expect(mascararTexto(texto), texto).toBe(texto);
  });
});

describe('mascararValor', () => {
  it('percorre objetos e listas', () => {
    expect(
      mascararValor({ a: 'x@y.com', b: [{ c: 'cpf 123.456.789-09' }], d: 7, e: null }),
    ).toEqual({ a: '[email]', b: [{ c: 'cpf [cpf]' }], d: 7, e: null });
  });

  it('corta o que está fundo demais em vez de deixar sair sem máscara', () => {
    let fundo: unknown = { email: 'x@y.com' };
    for (let i = 0; i < 10; i += 1) fundo = { nivel: fundo };
    expect(JSON.stringify(mascararValor(fundo))).not.toContain('x@y.com');
  });

  it('não entra em laço com referência circular', () => {
    const a: Record<string, unknown> = { nome: 'x@y.com' };
    a.eu = a;
    expect(JSON.stringify(mascararValor(a))).not.toContain('x@y.com');
  });
});

describe('semQueryString', () => {
  it('tira o filtro da chamada ao banco, onde vai nome de pessoa', () => {
    expect(
      semQueryString('https://p.supabase.co/rest/v1/colaboradores?nome=ilike.*maria*&select=*'),
    ).toBe('https://p.supabase.co/rest/v1/colaboradores');
    expect(semQueryString('/clientes#aba=joao')).toBe('/clientes');
    expect(semQueryString('/sem-query')).toBe('/sem-query');
  });
});

describe('limparSpan', () => {
  it('tira a query do nome e dos atributos de endereço e descarta os de query', () => {
    const span = limparSpan({
      name: 'GET https://p.supabase.co/rest/v1/colaboradores?nome=ilike.*maria*',
      attributes: {
        'url.full': 'https://p.supabase.co/rest/v1/colaboradores?nome=ilike.*maria*',
        'url.query': '?nome=ilike.*maria*',
        'http.query': 'nome=ilike.*maria*',
        'http.response.status_code': 200,
        'sentry.op': 'http.client',
        observacao: 'contato ana@x.com',
      },
    });
    expect(JSON.stringify(span)).not.toContain('maria');
    expect(JSON.stringify(span)).not.toContain('ana@x.com');
    expect(span.name).toBe('GET https://p.supabase.co/rest/v1/colaboradores');
    expect(span.attributes['http.response.status_code']).toBe(200);
    expect(span.attributes['sentry.op']).toBe('http.client');
  });
});

describe('criarTetoPorSessao', () => {
  it('laço de erro: 1.000 vezes o mesmo erro, saem 2', () => {
    const cabe = criarTetoPorSessao();
    let enviados = 0;
    for (let i = 0; i < 1000; i += 1) if (cabe('TypeError|x is undefined')) enviados += 1;
    expect(enviados).toBe(2);
  });

  it('tempestade de erros diferentes: 1.000 na mesma hora, saem 20', () => {
    const cabe = criarTetoPorSessao();
    let enviados = 0;
    for (let i = 0; i < 1000; i += 1) if (cabe(`Error|falha no item ${i}`)) enviados += 1;
    expect(enviados).toBe(20);
  });

  it('aba aberta o dia inteiro: a janela zera e erro novo volta a sair, erro repetido não', () => {
    let relogio = 0;
    const cabe = criarTetoPorSessao(20, 2, 3_600_000, () => relogio);
    expect(cabe('A')).toBe(true);
    expect(cabe('A')).toBe(true);
    for (let i = 0; i < 30; i += 1) cabe(`manha ${i}`);
    expect(cabe('novo de manhã')).toBe(false);
    relogio = 3_600_000;
    expect(cabe('novo à tarde')).toBe(true);
    expect(cabe('A')).toBe(false);
  });

  it('pior caso de um dia: 24 horas de erros sempre diferentes ficam em 480', () => {
    let relogio = 0;
    const cabe = criarTetoPorSessao(20, 2, 3_600_000, () => relogio);
    let enviados = 0;
    for (let minuto = 0; minuto < 24 * 60; minuto += 1) {
      relogio = minuto * 60_000;
      for (let i = 0; i < 5; i += 1) if (cabe(`e${minuto}-${i}`)) enviados += 1;
    }
    expect(enviados).toBe(480);
  });
});

describe('limparEvento e limparTrilha', () => {
  it('nada de pessoa sobra no evento inteiro', () => {
    const evento = limparEvento({
      message: 'falha de ana@x.com',
      request: {
        url: 'https://app.exemplo.com/clientes?nome=maria',
        query_string: 'nome=maria',
        cookies: { s: 'maria' },
        headers: { Referer: 'https://app.exemplo.com/?q=maria', 'User-Agent': 'UA' },
      },
      exception: {
        values: [{ type: 'Error', value: 'GET /rest/v1/x?nome=ilike.*maria* falhou' }],
      },
      extra: { cpf: '123.456.789-09' },
      tags: { quem: 'ana@x.com' },
      breadcrumbs: [
        { category: 'console', message: 'maria' },
        { category: 'ui.click', message: 'div > button[aria-label="Excluir maria"]' },
        { category: 'fetch', data: { url: '/rest/v1/x?nome=ilike.*maria*' } },
      ],
      user: { id: 'u-1', email: 'ana@x.com', username: 'maria' },
    });
    const texto = JSON.stringify(evento);
    expect(texto).not.toContain('maria');
    expect(texto).not.toContain('ana@x.com');
    expect(texto).not.toContain('123.456');
    expect(evento.user).toEqual({ id: 'u-1' });
    expect(evento.request.headers).toEqual({ 'User-Agent': 'UA' });
    expect(evento.breadcrumbs).toHaveLength(2);
    expect(limparTrilha({ category: 'console', message: 'x' })).toBeNull();
  });
});

describe('itens conferidos um a um', () => {
  const sem = (saida: unknown) => expect(JSON.stringify(saida)).not.toContain('segredo');

  it('registro do Postgres, arquivo do Storage, query e fragmento em texto', () => {
    sem(mascararTexto('Failing row contains (1, segredo (filha), null).'));
    sem(mascararTexto('Failing row contains (1, segredo cortado'));
    sem(mascararTexto('Key (nome)=(segredo (filha)) already exists'));
    sem(mascararTexto('https://p.supabase.co/storage/v1/object/public/docs/u1/segredo.pdf'));
    sem(mascararTexto('POST /storage/v1/object/docs/segredo%20cpf.pdf'));
    sem(mascararTexto('GET https://app.exemplo.com/a?segredo falhou'));
    sem(mascararTexto('voltou para https://app.exemplo.com/#access_token=segredo'));
  });

  it('campos secretos pelo nome', () => {
    sem(
      mascararValor({
        token: 'segredo',
        Senha: 'segredo',
        password: 1,
        a: { fileName: 'segredo' },
      }),
    );
    sem(mascararValor({ access_token: 'segredo', apiKey: 'segredo', audio_path: 'u/segredo.mp3' }));
    expect(mascararValor({ prompt_tokens: 12 })).toEqual({ prompt_tokens: 12 });
  });

  it('objeto lançado como erro leva só código e mensagem', () => {
    const evento = limparEvento({
      extra: { __serialized__: { code: '23505', message: 'duplicado', details: 'segredo' } },
    });
    expect(evento.extra.__serialized__).toEqual({ code: '23505', message: 'duplicado' });
  });

  it('span e clique sem rótulo nem dado do usuário', () => {
    const rotulos =
      'a[aria-label="segredo um"] > b[title="segredo? dois"] > i[alt="segredo"][name="segredo"]';
    sem(
      limparSpan({
        name: rotulos,
        attributes: { 'lcp.element': rotulos, 'user.email': 'segredo' },
      }),
    );
    sem(limparTrilha({ category: 'ui.click', message: rotulos }));
  });
});

describe('tópico do fórum público', () => {
  it('o identificador não sai', () => {
    expect(mascararTexto('/help/acme/forum/segredo123')).toBe('/help/acme/forum/[codigo]');
  });
});
