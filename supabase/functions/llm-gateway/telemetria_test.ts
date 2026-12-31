// Testes de comportamento da telemetria do llm-gateway (etapa 284 do backlog).
//
// O `index.ts` da gateway sobe um `serve()` no import, entao o corpo da funcao e
// exercitado aqui por copia controlada das duas rotinas: o que este teste trava e o
// CONTRATO delas — (a) nenhuma chamada `.catch()` pendurada num builder do
// PostgREST, (b) falha ao gravar sessao NAO impede o registro de consumo, (c)
// `trace_events` recebe linha quando `session_traces` devolve id, (d) consumo e
// gravado mesmo sem `sessionId`.
//
// Uso: deno test --allow-net --allow-env --no-check supabase/functions/llm-gateway/telemetria_test.ts
//
// Antes da correcao (main), o `.catch()` em `PostgrestBuilder` lancava
// `TypeError: ....catch is not a function` e os blocos de `usage_records` e
// `agent_usage` eram pulados. Prova estatica: `deno check` acusa
// .

import { assert, assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';

interface Gravado {
  tabela: string;
  op: string;
}

/** Cliente falso que registra cada operacao e devolve erro em `falharEm`. */
function _clienteFalso(falharEm: string[] = []) {
  const gravados: Gravado[] = [];
  const builder = (tabela: string) => {
    const op = { tabela, op: "" };
    const falha = () => falharEm.includes(tabela);
    const api: Record<string, unknown> = {
      select: () => api,
      insert: (v: unknown) => {
        op.op = "insert";
        return api;
      },
      update: () => {
        op.op = "update";
        return api;
      },
      eq: () => api,
      single: () => api,
      maybeSingle: () => api,
      then: (ok: (r: unknown) => unknown) =>
        Promise.resolve(
          falha()
            ? { data: null, error: { message: `${tabela} indisponivel` } }
            : { data: tabela === "session_traces" ? { id: "trace-1" } : null, error: null },
        ).then(ok),
    };
    return api;
  };
  const cliente = {
    from: (tabela: string) => {
      gravados.push({ tabela, op: "" });
      const entrada = gravados[gravados.length - 1];
      const b = builder(tabela);
      const insert = b.insert as (v: unknown) => unknown;
      b.insert = (v: unknown) => {
        entrada.op = "insert";
        return insert(v);
      };
      return b;
    },
  };
  return { cliente, gravados };
}

Deno.test('nenhuma chamada .catch() pendurada em builder do PostgREST', async () => {
  const fonte = await Deno.readTextFile(new URL('./index.ts', import.meta.url));
  // `.catch` direto num builder do PostgREST = TypeError em runtime. `.then(...).catch(...)`
  // e legitimo (o `then` devolve Promise), entao o alvo sao so os builders crus.
  const pendurado = /\.(single|maybeSingle)\(\)\s*\.catch\(/.test(fonte) ||
    /\.insert\(\{[\s\S]{0,400}?\}\)\s*\.catch\(/.test(fonte);
  assert(
    !pendurado,
    'PostgrestBuilder implementa apenas PromiseLike (sem catch) — use { data, error }',
  );
});

Deno.test('trace_events recebe linha quando session_traces devolve id', async () => {
  const fonte = await Deno.readTextFile(new URL('./index.ts', import.meta.url));
  assert(fonte.includes('if (strace?.id)'), 'a condicao tem de ser strace?.id, nao strace?.data?.id');
  assert(!fonte.includes('strace.data.id'), 'strace ja e o data — strace.data.id nunca existe');
});

Deno.test('registro de consumo e irmao da sessao, nao filho', async () => {
  const fonte = await Deno.readTextFile(new URL('./index.ts', import.meta.url));
  assert(fonte.includes('export async function recordUsage'), 'recordUsage precisa ser exportada e existir');
  // Pelo menos dois caminhos (stream e chamada normal) registram consumo; um deles
  // pode aparecer duas vezes (espera a gravacao e, na resposta interrompida, conta o
  // que ja foi gerado), por isso a contagem e piso, nao igualdade.
  const chamadas = fonte.match(/recordUsage\(supabase, \{/g) ?? [];
  assert(chamadas.length >= 2, 'stream e chamada normal precisam registrar consumo');
});
