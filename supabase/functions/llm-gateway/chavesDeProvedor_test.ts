/**
 * Etapa 447: teste diario das chaves de provedor com aviso ao gestor de TI.
 *
 * Ensaio pedido pelo plano: "uma chave invalida de ensaio gerando o aviso no mesmo dia".
 * Aqui a chave invalida de ensaio responde 401 no provedor e levanta o aviso pelo mesmo
 * caminho do `ia_credito_avisar_gestor` (dedupe por `origem`), sem tocar a rede nem o banco.
 *
 * Local: deno test --allow-read supabase/functions/llm-gateway/chavesDeProvedor_test.ts
 */

import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  cabecalhosDoProvedor,
  CHAVES_DA_PORTA,
  testarChavesDeProvedor,
  verificarChave,
  type AmbienteDeChaves,
  type ChaveDoServidor,
} from './chavesDeProvedor.ts';

const DIA = new Date('2026-12-31T12:00:00Z');

function ambienteDe(
  respostas: Record<string, { status: number; corpo: string }>,
  segredos: Record<string, string>,
): AmbienteDeChaves {
  return {
    lerEnv: (nome) => segredos[nome],
    pedir: (url) => Promise.resolve(respostas[url] ?? { status: 500, corpo: 'sem resposta' }),
  };
}

const CHAVE_OPENAI: ChaveDoServidor = {
  env: 'OPENAI_API_KEY',
  provedor: 'openai',
  url: 'https://api.openai.com/v1/models',
};

Deno.test('chave valida: provedor responde 200 com modelos e a varredura fica ok sem aviso', async () => {
  const avisos: string[] = [];
  const ambiente = ambienteDe(
    { [CHAVE_OPENAI.url]: { status: 200, corpo: '{"data":[{"id":"gpt-4o"}]}' } },
    { OPENAI_API_KEY: 'sk-boa' },
  );
  const v = await verificarChave(CHAVE_OPENAI, ambiente);
  assertEquals(v.situacao, 'ok');
  await testarChavesDeProvedor(ambiente, (a, _t, o) => {
    avisos.push(`${a}|${o}`);
    return Promise.resolve();
  }, DIA, [CHAVE_OPENAI]);
  assertEquals(avisos.length, 0);
});

Deno.test('ENSAIO: chave invalida de ensaio gera aviso de chave recusada no mesmo dia', async () => {
  const avisos: Array<{ assunto: string; texto: string; origem: string }> = [];
  const ambiente = ambienteDe(
    {
      [CHAVE_OPENAI.url]: {
        status: 401,
        corpo: '{"error":{"message":"Incorrect API key provided","code":"invalid_api_key"}}',
      },
    },
    { OPENAI_API_KEY: 'sk-de-ensaio-invalida' },
  );
  const vereditos = await testarChavesDeProvedor(ambiente, (assunto, texto, origem) => {
    avisos.push({ assunto, texto, origem });
    return Promise.resolve();
  }, DIA, [CHAVE_OPENAI]);

  assertEquals(vereditos[0].situacao, 'chave_recusada');
  assertEquals(avisos.length, 1);
  assertEquals(avisos[0].assunto, 'IA: chave de provedor recusada');
  assertEquals(avisos[0].origem, 'provedor_chave:openai:chave_recusada:2026-12-31');
  // O texto nunca carrega o valor do segredo.
  assert(!avisos[0].texto.includes('sk-de-ensaio-invalida'));
  assert(avisos[0].texto.includes('OPENAI_API_KEY'));
});

Deno.test('sem credito (402) e modelo retirado (404) tambem avisam, cada um com seu assunto', async () => {
  const avisos: string[] = [];
  const ambiente = ambienteDe(
    {
      'https://api.anthropic.com/v1/models': { status: 402, corpo: 'credit balance is too low' },
      'https://api.deepseek.com/models': { status: 404, corpo: 'model not found' },
    },
    { ANTHROPIC_API_KEY: 'sk-ant', DEEPSEEK_API_KEY: 'sk-ds' },
  );
  await testarChavesDeProvedor(ambiente, (assunto, _t, origem) => {
    avisos.push(`${assunto}|${origem}`);
    return Promise.resolve();
  }, DIA, [CHAVES_DA_PORTA[3], CHAVES_DA_PORTA[0]]);
  assertEquals(avisos.includes('IA: provedor sem credito|provedor_chave:anthropic:sem_credito:2026-12-31'), true);
  assertEquals(avisos.includes('IA: modelo retirado pelo provedor|provedor_chave:deepseek:modelo_retirado:2026-12-31'), true);
});

Deno.test('chave faltando (segredo ausente no servidor) avisa', async () => {
  const avisos: string[] = [];
  const ambiente = ambienteDe({}, {});
  const v = await verificarChave(CHAVE_OPENAI, ambiente);
  assertEquals(v.situacao, 'faltando');
  await testarChavesDeProvedor(ambiente, (a, t, o) => {
    avisos.push(`${a}|${o}|${t}`);
    return Promise.resolve();
  }, DIA, [CHAVE_OPENAI]);
  assertEquals(avisos.length, 1);
  assert(avisos[0].startsWith('IA: chave de provedor faltando|provedor_chave:openai:faltando:2026-12-31|'));
});

Deno.test('queda passageira (5xx/rede) nao vira falha permanente nem avisa', async () => {
  const avisos: string[] = [];
  const ambiente = ambienteDe({ [CHAVE_OPENAI.url]: { status: 503, corpo: 'unavailable' } }, {
    OPENAI_API_KEY: 'sk-boa',
  });
  const vereditos = await testarChavesDeProvedor(ambiente, (a, _t, o) => {
    avisos.push(`${a}|${o}`);
    return Promise.resolve();
  }, DIA, [CHAVE_OPENAI]);
  assertEquals(vereditos[0].situacao, 'ok');
  assertEquals(avisos.length, 0);

  const semRede: AmbienteDeChaves = {
    lerEnv: () => 'sk-boa',
    pedir: () => Promise.reject(new Error('network down')),
  };
  const v = await verificarChave(CHAVE_OPENAI, semRede);
  assertEquals(v.situacao, 'ok');
  assert(v.mensagem.includes('sem resposta'));
});

Deno.test('aviso que falha nao derruba a varredura das outras chaves', async () => {
  const vistas: string[] = [];
  const ambiente = ambienteDe(
    {
      [CHAVE_OPENAI.url]: { status: 401, corpo: 'invalid_api_key' },
      'https://api.deepseek.com/models': { status: 401, corpo: 'invalid_api_key' },
    },
    { OPENAI_API_KEY: 'sk-x', DEEPSEEK_API_KEY: 'sk-y' },
  );
  const vereditos = await testarChavesDeProvedor(ambiente, (_a, _t, origem) => {
    vistas.push(origem);
    if (origem.includes('openai')) return Promise.reject(new Error('banco fora'));
    return Promise.resolve();
  }, DIA, [CHAVE_OPENAI, CHAVES_DA_PORTA[0]]);
  assertEquals(vereditos.length, 2);
  assertEquals(vistas.length, 2);
});

Deno.test('cabecalho de autenticacao por provedor', () => {
  assertEquals(cabecalhosDoProvedor('openai', 'k'), { Authorization: 'Bearer k' });
  assertEquals(cabecalhosDoProvedor('anthropic', 'k')['x-api-key'], 'k');
  assertEquals(cabecalhosDoProvedor('google', 'k')['x-goog-api-key'], 'k');
});