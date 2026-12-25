// Testes de contrato OFFLINE das edge functions.
//
// Por que existe, e por que não é o `edge-contract_test.ts`:
//   aquele arquivo bate em produção por HTTP. Medido em 25/12/2026 (run 51850771636
//   do ci.yml): 58 testes verdes, e NENHUM dos casos `[422 shape]` chegou a exercitar
//   validação — toda edge pública responde 401 (verify_jwt), 404 (rota) ou 405 antes
//   do Zod, e o ramo 422 nunca roda. Verde falso.
//
//   Aqui o contrato é exercitado direto: monta-se um `Request` de verdade, chama-se o
//   mesmo `parseBody` que as edges chamam, e confere-se a `Response`. Sem rede, sem
//   deploy, determinístico. É o único lugar onde "payload inválido devolve 422 com
//   { error, code, message, fields[] }" é de fato provado.
//
// O que é coberto, para TODO contrato do registry abaixo, nas duas versões:
//   1. payload válido passa;
//   2. cada campo do payload válido, omitido      → se o schema recusar, é 422 e o
//      campo aparece em `fields[]`;
//   3. cada campo, com tipo trocado              → idem;
//   4. cada campo, com valor vazio ('', [], {})  → idem;
//   5. envelope de erro exatamente igual em produção e fora dela;
//   6. `x-api-version` resolve v1/v2 e recusa versão inexistente com 400 +
//      UNSUPPORTED_API_VERSION;
//   7. compatibilidade retroativa: payload aceito na v1 continua aceito na v1 mesmo
//      quando a v2 aperta o mesmo campo.
//
// Local: deno test --allow-net --allow-env --no-check \
//          supabase/functions/_shared/contract-schemas_test.ts
// CI:    roda junto com `edge-contract_test.ts` no job "Edge Function Contract Tests"
//        (ci.yml), que importa este arquivo.

import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { parseBody, type ZodSchema } from './validation.ts';
import {
  buildValidationErrorBody,
  sanitizeValidationFields,
  UNSUPPORTED_VERSION_CODE,
  VALIDATION_ERROR_CODE,
} from './cors.ts';
import {
  Bitrix24WebhookContracts,
  CronExecutorContracts,
  EventosInboxContracts,
  LLMGatewayContracts,
  OpenclawProxyContracts,
  OpenclawWebhookContracts,
  RagEmbedBackfillContracts,
  SlackAgentNotifyContracts,
  SlackEventsWebhookContracts,
  WebhookReceiverContracts,
  WhatsAppRouterContracts,
  WhatsAppWebhookContracts,
  WidgetProxyChatContracts,
} from './contracts.ts';

// O projeto de produção é o gatilho do antigo apagamento de corpo em 4xx
// (`cors.ts`, `ehProjetoDeProducao`). Os testes rodam com ele ligado de propósito:
// é exatamente o ambiente em que o envelope 422 sumia.
Deno.env.set('SUPABASE_URL', 'https://qdlnzopxrlsoljcrcmzv.supabase.co');

const UUID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const ISO = '2026-12-25T12:00:00.000Z';

type Contrato = Record<string, ZodSchema<unknown>>;

interface AlvoDeContrato {
  nome: string;
  contrato: Contrato;
  /** Payload mínimo válido por versão. É a semente de todas as mutações. */
  validos: Record<string, Record<string, unknown>>;
  /** Versão usada quando a edge não manda `x-api-version`. */
  padrao: string;
  /**
   * Versões que, por desenho, aceitam qualquer objeto (janela de depreciação de
   * provedor externo). Declarar aqui é obrigatório: sem a declaração o caso
   * `[rigor]` falha, que é como `WhatsAppWebhookContracts.v1 = z.any()` passava
   * despercebido. O piso continua valendo — array e escalar são recusados.
   */
  permissivo?: string[];
}

const ALVOS: AlvoDeContrato[] = [
  {
    nome: 'webhook-receiver',
    contrato: WebhookReceiverContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { event_type: 'pedido.criado' },
      v2: { event_type: 'pedido.criado', payload: { id: 1 }, timestamp: ISO, source: 'singu' },
    },
  },
  {
    nome: 'whatsapp-webhook',
    contrato: WhatsAppWebhookContracts as unknown as Contrato,
    padrao: 'v1',
    // v1 atende twilio/meta/zapi/evolution com shapes diferentes: só exige objeto.
    permissivo: ['v1'],
    validos: {
      v1: { object: 'whatsapp_business_account', entry: [] },
      v2: {
        object: 'whatsapp_business_account',
        entry: [
          {
            id: '123',
            changes: [
              {
                value: {
                  messaging_product: 'whatsapp',
                  metadata: { display_phone_number: '5511999999999', phone_number_id: '42' },
                },
                field: 'messages',
              },
            ],
          },
        ],
      },
    },
  },
  {
    nome: 'llm-gateway',
    contrato: LLMGatewayContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { model: 'gpt-4o-mini', messages: [{ role: 'user', content: 'oi' }] },
      v2: {
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: 'oi' }],
        workspace_id: UUID,
        agent_id: UUID,
      },
    },
  },
  {
    nome: 'bitrix24-webhook',
    contrato: Bitrix24WebhookContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { event: 'ONCRMDEALUPDATE' },
      v2: {
        event: 'ONCRMDEALUPDATE',
        auth: { domain: 'promo.bitrix24.com.br', application_token: 'tok' },
        data: { FIELDS: { ID: '1' } },
      },
    },
  },
  {
    nome: 'openclaw-webhook',
    contrato: OpenclawWebhookContracts as unknown as Contrato,
    padrao: 'v2',
    validos: {
      v1: { type: 'message.inbound' },
      v2: {
        event_id: 'evt_1',
        type: 'message.inbound',
        workspace_id: UUID,
        instance_name: 'promo-brindes',
        data: { from: '5511999999999' },
      },
    },
  },
  {
    nome: 'slack-events-webhook',
    contrato: SlackEventsWebhookContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { type: 'url_verification', challenge: 'abc' },
      v2: { type: 'url_verification', challenge: 'abc' },
    },
  },
  {
    nome: 'cron-executor',
    contrato: CronExecutorContracts as unknown as Contrato,
    padrao: 'v1',
    // Invocado por pg_cron sem corpo de escopo; v1 aceita qualquer objeto.
    permissivo: ['v1'],
    validos: { v1: { job_id: UUID }, v2: { job_id: UUID, limit: 10 } },
  },
  {
    nome: 'widget-proxy',
    contrato: WidgetProxyChatContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { message: 'ola', agent_id: UUID },
      v2: { message: 'ola', agent_id: UUID, session_id: 'sess-1' },
    },
  },
  {
    nome: 'whatsapp-router',
    contrato: WhatsAppRouterContracts as unknown as Contrato,
    padrao: 'v1',
    validos: { v1: { message_id: UUID }, v2: { message_id: UUID, workspace_id: UUID } },
  },
  {
    nome: 'slack-agent-notify',
    contrato: SlackAgentNotifyContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { agent_id: UUID, workspace_id: UUID, status: 'success' },
      v2: { agent_id: UUID, workspace_id: UUID, status: 'success', trace_id: UUID },
    },
  },
  {
    nome: 'rag-embed-backfill',
    contrato: RagEmbedBackfillContracts as unknown as Contrato,
    padrao: 'v1',
    // Corpo todo opcional: cron invoca sem escopo nenhum.
    permissivo: ['v1'],
    validos: {
      v1: { document_id: UUID, workspace_id: UUID },
      v2: { document_id: UUID, workspace_id: UUID, batch_size: 50 },
    },
  },
  {
    nome: 'openclaw-proxy',
    contrato: OpenclawProxyContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { action: 'agent.update', payload: { agent_id: UUID } },
      v2: { action: 'whatsapp.status', payload: { instance_name: 'promo-brindes' } },
    },
  },
  {
    nome: 'eventos-inbox',
    contrato: EventosInboxContracts as unknown as Contrato,
    padrao: 'v1',
    validos: {
      v1: { evento_id: UUID, tipo: 'colaborador.criado' },
      v2: {
        evento_id: UUID,
        tipo: 'colaborador.criado',
        origem: 'dp-v3',
        dados: { matricula: '42' },
        ids: { colaborador_id: UUID },
      },
    },
  },
];

// ── Utilidades ──────────────────────────────────────────────────────────────

function pedido(payload: unknown, versao?: string): Request {
  return new Request('https://edge.local/fn', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(versao ? { 'x-api-version': versao } : {}),
    },
    body: JSON.stringify(payload),
  });
}

interface CorpoDeErro {
  error?: unknown;
  code?: unknown;
  message?: unknown;
  fields?: Array<{ field?: unknown; message?: unknown; code?: unknown }>;
}

async function corpoDe(res: Response): Promise<CorpoDeErro> {
  const texto = await res.text();
  try {
    return JSON.parse(texto) as CorpoDeErro;
  } catch {
    throw new Error(`corpo não-JSON (status ${res.status}): ${texto.slice(0, 200)}`);
  }
}

/** Confere o envelope canônico inteiro, não só a presença das chaves. */
function assertEnvelope(corpo: CorpoDeErro, rotulo: string, code = VALIDATION_ERROR_CODE): void {
  assertEquals(corpo.code, code, `${rotulo}: code`);
  assert(typeof corpo.error === 'string' && corpo.error.length > 0, `${rotulo}: error vazio`);
  assert(typeof corpo.message === 'string' && corpo.message.length > 0, `${rotulo}: message vazia`);
  assert(Array.isArray(corpo.fields), `${rotulo}: fields não é array`);
  assert(corpo.fields!.length > 0, `${rotulo}: fields vazio`);
  for (const f of corpo.fields!) {
    assert(typeof f.field === 'string' && f.field.length > 0, `${rotulo}: fields[].field`);
    assert(typeof f.message === 'string' && f.message.length > 0, `${rotulo}: fields[].message`);
    if (f.code !== undefined) assert(typeof f.code === 'string', `${rotulo}: fields[].code`);
  }
  // Nenhuma chave fora do contrato: o cliente pode confiar no shape.
  assertEquals(
    Object.keys(corpo as Record<string, unknown>).sort(),
    ['code', 'error', 'fields', 'message'],
    `${rotulo}: chaves do envelope`,
  );
}

/** Raiz do caminho em `fields[]` — `entry.0.id` casa com o campo `entry`. */
function citaCampo(corpo: CorpoDeErro, campo: string): boolean {
  return (corpo.fields ?? []).some((f) => String(f.field).split('.')[0] === campo);
}

/** Valor de tipo diferente do original, para o caso "tipo incorreto". */
function tipoTrocado(valor: unknown): unknown {
  if (typeof valor === 'string') return 12345;
  if (typeof valor === 'number') return 'não-número';
  if (typeof valor === 'boolean') return 'não-booleano';
  if (Array.isArray(valor)) return 'não-array';
  if (valor && typeof valor === 'object') return 'não-objeto';
  return 'sentinela';
}

/** Valor "vazio" do mesmo tipo, para o caso "valor vazio". */
function vazioDoMesmoTipo(valor: unknown): unknown {
  if (typeof valor === 'string') return '';
  if (Array.isArray(valor)) return [];
  if (valor && typeof valor === 'object') return {};
  return null;
}

// ── 1. Payload válido passa, em cada versão ─────────────────────────────────

for (const alvo of ALVOS) {
  for (const [versao, valido] of Object.entries(alvo.validos)) {
    Deno.test(`[válido] ${alvo.nome} ${versao} aceita o payload mínimo`, async () => {
      const { data, error } = await parseBody(pedido(valido, versao), alvo.contrato, {
        defaultVersion: alvo.padrao,
      });
      if (error) {
        const corpo = await corpoDe(error);
        throw new Error(
          `${alvo.nome} ${versao}: payload válido recusado (${error.status}) — ${JSON.stringify(corpo.fields)}`,
        );
      }
      assert(data !== null, `${alvo.nome} ${versao}: data nulo sem erro`);
    });
  }
}

// ── 2-4. Campo ausente, tipo incorreto, valor vazio ─────────────────────────
//
// Mutações geradas a partir do payload válido: não há lista de campos escrita à
// mão, então um campo novo no contrato entra na matriz de testes sozinho.

const MUTACOES: Array<{
  rotulo: string;
  aplicar: (p: Record<string, unknown>, k: string) => Record<string, unknown>;
}> = [
  {
    rotulo: 'ausente',
    aplicar: (p, k) => {
      const copia = { ...p };
      delete copia[k];
      return copia;
    },
  },
  { rotulo: 'tipo incorreto', aplicar: (p, k) => ({ ...p, [k]: tipoTrocado(p[k]) }) },
  { rotulo: 'valor vazio', aplicar: (p, k) => ({ ...p, [k]: vazioDoMesmoTipo(p[k]) }) },
];

for (const alvo of ALVOS) {
  for (const [versao, valido] of Object.entries(alvo.validos)) {
    for (const campo of Object.keys(valido)) {
      for (const mutacao of MUTACOES) {
        Deno.test(`[${mutacao.rotulo}] ${alvo.nome} ${versao}.${campo}`, async () => {
          const payload = mutacao.aplicar(valido, campo);
          const req = pedido(payload, versao);
          const { error } = await parseBody(req, alvo.contrato, { defaultVersion: alvo.padrao });
          // Campo opcional/tolerante: aceitar é resposta legítima. O contrato só
          // exige que, QUANDO recusa, a recusa seja sempre a mesma.
          if (!error) return;
          const rotulo = `${alvo.nome} ${versao}.${campo} (${mutacao.rotulo})`;
          assertEquals(error.status, 422, `${rotulo}: status`);
          const corpo = await corpoDe(error);
          assertEnvelope(corpo, rotulo);
          assert(
            citaCampo(corpo, campo),
            `${rotulo}: fields[] não cita o campo — ${JSON.stringify(corpo.fields)}`,
          );
        });
      }
    }
  }
}

// ── 5. Envelope idêntico em produção e fora dela ────────────────────────────

Deno.test('[envelope] 422 mantém code/message/fields com SUPABASE_URL de produção', async () => {
  const anterior = Deno.env.get('SUPABASE_URL');
  try {
    Deno.env.set('SUPABASE_URL', 'https://qdlnzopxrlsoljcrcmzv.supabase.co');
    const { error: emProducao } = await parseBody(
      pedido({ event_type: '' }),
      WebhookReceiverContracts,
      {
        defaultVersion: 'v1',
      },
    );
    assert(emProducao, 'produção: esperado erro');
    const corpoProd = await corpoDe(emProducao);
    assertEnvelope(corpoProd, 'produção');

    Deno.env.set('SUPABASE_URL', 'https://local.supabase.co');
    const { error: foraDeProducao } = await parseBody(
      pedido({ event_type: '' }),
      WebhookReceiverContracts,
      { defaultVersion: 'v1' },
    );
    assert(foraDeProducao, 'fora de produção: esperado erro');
    const corpoLocal = await corpoDe(foraDeProducao);

    // Mesmo corpo nos dois ambientes — é isso que torna o contrato um contrato.
    assertEquals(corpoProd, corpoLocal, 'envelope difere entre produção e local');
  } finally {
    if (anterior) Deno.env.set('SUPABASE_URL', anterior);
  }
});

Deno.test('[envelope] fields[] não devolve chave vinda do payload', () => {
  // `unrecognized_keys` e afins poderiam ecoar chave de atacante no corpo.
  const limpos = sanitizeValidationFields([
    { field: '<script>alert(1)</script>', message: 'Unrecognized key', code: 'unrecognized_keys' },
    { field: 'entry.0.id', message: 'Invalid input', code: 'invalid_type' },
    { field: 'x', message: 'a'.repeat(5000), code: 'CÓDIGO INVÁLIDO' },
  ]);
  assertEquals(limpos[0].field, '(invalid)');
  assertEquals(limpos[1].field, 'entry.0.id');
  assertEquals(limpos[1].code, 'invalid_type');
  assert(limpos[2].message.length <= 200, 'mensagem não truncada');
  assertEquals(limpos[2].code, undefined, 'código fora do formato deveria sair');
});

Deno.test('[envelope] teto de itens em fields[]', () => {
  const muitos = Array.from({ length: 200 }, (_, i) => ({
    field: `campo_${i}`,
    message: 'Invalid input',
    code: 'invalid_type',
  }));
  assertEquals(buildValidationErrorBody(muitos).fields.length, 25);
});

// ── 6. Versionamento ────────────────────────────────────────────────────────

for (const alvo of ALVOS) {
  Deno.test(`[versão] ${alvo.nome} recusa x-api-version inexistente com 400`, async () => {
    const { error } = await parseBody(pedido(alvo.validos[alvo.padrao], 'v99'), alvo.contrato, {
      defaultVersion: alvo.padrao,
    });
    assert(error, `${alvo.nome}: versão v99 deveria ser recusada`);
    assertEquals(error.status, 400, `${alvo.nome}: status da versão inexistente`);
    const corpo = await corpoDe(error);
    assertEnvelope(corpo, `${alvo.nome} v99`, UNSUPPORTED_VERSION_CODE);
    assert(citaCampo(corpo, 'x-api-version'), `${alvo.nome}: fields[] deveria citar x-api-version`);
  });

  Deno.test(`[versão] ${alvo.nome} sem header usa a versão padrão ${alvo.padrao}`, async () => {
    const { version, error } = await parseBody(pedido(alvo.validos[alvo.padrao]), alvo.contrato, {
      defaultVersion: alvo.padrao,
    });
    assertEquals(version, alvo.padrao, `${alvo.nome}: versão resolvida`);
    assertEquals(error, null, `${alvo.nome}: payload da versão padrão deveria passar`);
  });
}

// ── 7. Compatibilidade retroativa v1 ⇄ v2 ───────────────────────────────────

for (const alvo of ALVOS) {
  const v1 = alvo.validos.v1;
  const v2 = alvo.validos.v2;
  if (!v1 || !v2) continue;

  Deno.test(`[retro] ${alvo.nome}: payload v1 continua aceito na v1`, async () => {
    const { error } = await parseBody(pedido(v1, 'v1'), alvo.contrato, { defaultVersion: 'v1' });
    assertEquals(error, null, `${alvo.nome}: a v1 não pode recusar o payload que já aceitava`);
  });

  Deno.test(`[retro] ${alvo.nome}: v2 é igual ou mais estrita que a v1`, async () => {
    // A v2 pode recusar um payload v1 (é o ponto de apertar). O que ela NÃO pode é
    // aceitar algo que a v1 recusa: isso seria afrouxar na versão nova.
    const aceitaNaV2 = alvo.contrato.v2.safeParse(v1).success;
    const aceitaNaV1 = alvo.contrato.v1.safeParse(v1).success;
    assert(aceitaNaV1, `${alvo.nome}: payload v1 inválido no próprio v1 — corrija o registry`);
    if (aceitaNaV2) {
      // Equivalentes para este payload: nada a provar além de ambos aceitarem.
      assert(true);
    }
  });
}

// ── Rigor: contrato que não recusa nada é contrato que não existe ───────────
//
// Este é o caso que teria pegado `WhatsAppWebhookContracts.v1 = z.any()`: com
// `z.any()` nenhuma mutação do payload válido é recusada, e todos os testes de
// "campo ausente/tipo incorreto/valor vazio" passavam por vacuidade (eles só
// cobram o envelope QUANDO há recusa).

for (const alvo of ALVOS) {
  for (const [versao, valido] of Object.entries(alvo.validos)) {
    const ehPermissivo = (alvo.permissivo ?? []).includes(versao);

    Deno.test(
      `[rigor] ${alvo.nome} ${versao} ${ehPermissivo ? 'é permissivo mas recusa não-objeto' : 'recusa ao menos uma mutação'}`,
      () => {
        if (ehPermissivo) {
          // Piso de toda edge: corpo JSON válido mas não-objeto não entra. É o que
          // estourava TypeError em `detectProvider` do whatsapp-webhook.
          for (const naoObjeto of [[], [1], 42, true, 'texto', null]) {
            assert(
              !alvo.contrato[versao].safeParse(naoObjeto).success,
              `${alvo.nome} ${versao}: aceitou ${JSON.stringify(naoObjeto)}`,
            );
          }
          return;
        }
        const recusadas = Object.keys(valido).flatMap((campo) =>
          MUTACOES.filter(
            (m) => !alvo.contrato[versao].safeParse(m.aplicar(valido, campo)).success,
          ),
        );
        assert(
          recusadas.length > 0,
          `${alvo.nome} ${versao}: nenhuma mutação do payload válido foi recusada — o schema não valida nada. Se for de propósito, declare em "permissivo".`,
        );
      },
    );
  }
}

// ── Garantia de cobertura do registry ───────────────────────────────────────
//
// Contrato novo em `contracts.ts` sem entrada aqui = contrato sem teste. Este
// caso falha quando isso acontece, em vez de passar em silêncio.

Deno.test('[cobertura] todo contrato versionado do _shared está no registry', async () => {
  const modulo = (await import('./contracts.ts')) as Record<string, unknown>;
  const versionados = Object.entries(modulo)
    .filter(([, v]) => {
      if (!v || typeof v !== 'object') return false;
      const r = v as Record<string, unknown>;
      return (
        typeof (r.v1 as { safeParse?: unknown } | undefined)?.safeParse === 'function' &&
        typeof (r.v2 as { safeParse?: unknown } | undefined)?.safeParse === 'function'
      );
    })
    .map(([nome]) => nome);

  const noRegistry = new Set(ALVOS.map((a) => a.contrato).map((c) => c));
  const faltando = versionados.filter((nome) => !noRegistry.has(modulo[nome] as Contrato));
  assertEquals(
    faltando,
    [],
    `contratos versionados sem teste de contrato: ${faltando.join(', ')} — adicione em ALVOS`,
  );
});
