// Etapas 446 e 450: chave recusada nao encerra a cadeia (cai na reserva) e erro permanente
// avisa o gestor de TI; rotina pausa na primeira resposta permanente.
//
// Prova declarada no PLANO (446): "ensaio com chave invalida no provedor principal
// respondendo pela reserva, com o aviso aberto". Aqui o ensaio e do classificador e do
// aviso; a reserva em si e a `callWithFallback` e o `continue` do streaming, que nao mudam.
//
// Uso: deno test --allow-net --allow-env --no-check supabase/functions/llm-gateway/falhasDeProvedor_test.ts

import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  classificarFalha,
  diaDoAviso,
  lerErroLancado,
  tratarFalhaDaCadeia,
  type Avisador,
} from './falhasDeProvedor.ts';

const CORPO_CHAVE = '{"error":{"message":"Incorrect API key provided","code":"invalid_api_key"}}';
const CORPO_SALDO = '{"error":{"message":"You exceeded your current quota","code":"insufficient_quota"}}';
const CORPO_MODELO = '{"error":{"message":"The model `gemini-2.0` does not exist","code":"model_not_found"}}';

Deno.test('chave recusada no principal: classifica permanente por status e por codigo', () => {
  assertEquals(classificarFalha('deepseek', 401, CORPO_CHAVE), 'chave_recusada');
  assertEquals(classificarFalha('openai', 403, ''), 'chave_recusada');
  assertEquals(classificarFalha('openai', 400, CORPO_CHAVE), 'chave_recusada');
});

Deno.test('sem credito e modelo retirado nao se confundem com chave', () => {
  assertEquals(classificarFalha('openai', 429, CORPO_SALDO), 'sem_credito');
  assertEquals(classificarFalha('openai', 402, ''), 'sem_credito');
  assertEquals(classificarFalha('google', 404, CORPO_MODELO), 'modelo_retirado');
  assertEquals(classificarFalha('google', 400, '{"error":"model gemini-x is not supported"}'), 'modelo_retirado');
});

Deno.test('queda passageira nunca pausa nada', () => {
  assertEquals(classificarFalha('openrouter', 500, 'oops'), null);
  assertEquals(classificarFalha('openrouter', 502, 'bad gateway'), null);
  assertEquals(classificarFalha('deepseek', 429, 'rate limit exceeded'), null);
  assertEquals(classificarFalha('deepseek', undefined, 'fetch failed'), null);
});

Deno.test('le status e corpo da mensagem que o provedor lanca', () => {
  const erro = lerErroLancado('deepseek', new Error(`deepseek HTTP 401: ${CORPO_CHAVE}`));
  assertEquals(erro.status, 401);
  assertEquals(classificarFalha(erro.provedor, erro.status, erro.mensagem), 'chave_recusada');
});

Deno.test('chave invalida no principal com reserva respondendo: aviso aberto, sem pausa para pessoa', async () => {
  const avisos: Array<{ assunto: string; texto: string; origem: string }> = [];
  const avisador: Avisador = {
    avisarGestor: (assunto, texto, origem) => {
      avisos.push({ assunto, texto, origem });
      return Promise.resolve();
    },
  };
  // A cadeia inteira caiu; o primeiro elo recusou a chave.
  const r = await tratarFalhaDaCadeia(
    [
      { provedor: 'deepseek', status: 401, mensagem: `HTTP 401: ${CORPO_CHAVE}` },
      { provedor: 'openrouter', status: 502, mensagem: 'HTTP 502: bad gateway' },
    ],
    { ehRotina: false, funcao: 'zapp-web', workspaceId: 'ws-1' },
    avisador,
    new Date('2026-12-31T15:00:00Z'),
  );
  assertEquals(r.tipo, 'chave_recusada');
  assertEquals(r.pausar, false);
  assertEquals(avisos.length, 1);
  assertEquals(avisos[0].assunto, 'IA: chave de provedor recusada');
  assertEquals(avisos[0].texto.includes('zapp-web'), true);
  assertEquals(avisos[0].origem, 'llm_gateway:deepseek:chave_recusada:zapp-web:2026-12-31');
});

Deno.test('mesmo dia e mesma chave: a origem do aviso e igual, e o banco nao repete', async () => {
  const origens: string[] = [];
  const avisador: Avisador = {
    avisarGestor: (_a, _t, origem) => {
      origens.push(origem);
      return Promise.resolve();
    },
  };
  const quem = { ehRotina: false, funcao: 'vendedor', workspaceId: null };
  const falha = [{ provedor: 'openai', status: 401, mensagem: 'HTTP 401: invalid api key' }];
  await tratarFalhaDaCadeia(falha, quem, avisador, new Date('2026-12-31T13:00:00Z'));
  await tratarFalhaDaCadeia(falha, quem, avisador, new Date('2026-12-31T23:00:00Z'));
  assertEquals(origens[0], origens[1]);
  // E no dia seguinte vira outro aviso.
  await tratarFalhaDaCadeia(falha, quem, avisador, new Date('2027-01-01T13:00:00Z'));
  assertEquals(origens[2] !== origens[0], true);
});

Deno.test('rotina com modelo retirado pausa; pessoa nao', async () => {
  const avisador: Avisador = { avisarGestor: () => Promise.resolve() };
  const falha = [{ provedor: 'google', status: 404, mensagem: `HTTP 404: ${CORPO_MODELO}` }];
  const rotina = await tratarFalhaDaCadeia(
    falha,
    { ehRotina: true, funcao: 'perfil', workspaceId: null },
    avisador,
  );
  assertEquals(rotina.pausar, true);
  assertEquals(rotina.tipo, 'modelo_retirado');
  const pessoa = await tratarFalhaDaCadeia(
    falha,
    { ehRotina: false, funcao: 'perfil', workspaceId: null },
    avisador,
  );
  assertEquals(pessoa.pausar, false);
});

Deno.test('cadeia que so caiu por queda passageira nao avisa nem pausa', async () => {
  const avisos: string[] = [];
  const avisador: Avisador = {
    avisarGestor: (a) => {
      avisos.push(a);
      return Promise.resolve();
    },
  };
  const r = await tratarFalhaDaCadeia(
    [
      { provedor: 'deepseek', status: 503, mensagem: 'HTTP 503' },
      { provedor: 'openrouter', status: 502, mensagem: 'HTTP 502' },
    ],
    { ehRotina: true, funcao: 'x', workspaceId: null },
    avisador,
  );
  assertEquals(r.pausar, false);
  assertEquals(avisos.length, 0);
});

Deno.test('aviso que falha nao derruba a resposta', async () => {
  const avisador: Avisador = {
    avisarGestor: () => Promise.reject(new Error('banco fora')),
  };
  const r = await tratarFalhaDaCadeia(
    [{ provedor: 'openai', status: 401, mensagem: 'HTTP 401: invalid api key' }],
    { ehRotina: false, funcao: 'x', workspaceId: null },
    avisador,
  );
  assertEquals(r.tipo, 'chave_recusada');
  assertEquals(diaDoAviso(new Date('2026-12-31T02:00:00Z')).length, 10);
});
