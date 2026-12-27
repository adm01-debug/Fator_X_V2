import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Etapa 143 do `docs/qa/04-PLANO.md` (achado HK-UPSERT-01).
 *
 * CORREÇÃO AO DIAGNÓSTICO, medida no banco de produção em 02/12. O plano parte de
 * que as tabelas de Slack têm `UNIQUE` na chave natural e que só falta declarar
 * `onConflict`. Não têm: `pg_indexes` mostra EXATAMENTE um índice único por tabela
 * (`slack_agent_notifications_pkey`, `slack_rag_sources_pkey`,
 * `slack_bot_bindings_pkey`, `slack_channel_routes_pkey`), todos sobre `(id)`. A
 * migration `20260722112903_…sql`, que cria esses `UNIQUE`, não está aplicada.
 *
 * Consequências medidas, as duas contrárias ao que o plano previa:
 *  - `upsert` sem `onConflict` e sem `id` NÃO falha com 23505: é INSERT puro e
 *    duplica a linha a cada gravação;
 *  - `upsert` COM `onConflict` em coluna sem índice único falha com 42P10 — é o
 *    caso de `slack_bot_bindings`, que o plano indica como "o padrão correto da
 *    casa, copie-o".
 *
 * O hook consome `supabase` do client real; um teste de comportamento exigiria
 * banco. O que este arquivo trava é a forma: nenhum `upsert` sobrevive no hook, e
 * cada gravação decide entre `update` e `insert` pela chave natural.
 */
const CAMINHO = 'src/hooks/useSlackConfig.ts';

const fonte = readFileSync(resolve(process.cwd(), CAMINHO), 'utf-8');
const semComentario = fonte.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
/**
 * Prettier reformata o hook: quebra linha onde quiser e normaliza aspas duplas em
 * simples. Guard amarrado em espaço ou em aspas falha por motivo errado — aconteceu
 * nesta PR, pego pelo gate rodado depois do commit. Aqui espaço e aspas são
 * normalizados antes de casar.
 */
const compacto = semComentario.replace(/\s+/g, ' ').replace(/"/g, "'");

describe('useSlackConfig — gravação por chave natural, sem depender de UNIQUE', () => {
  it('nenhum upsert sobrou no hook', () => {
    // Enquanto não houver índice único, `upsert` é INSERT puro (duplica) ou 42P10.
    expect(semComentario, 'voltou um upsert ao hook de Slack').not.toMatch(/\.upsert\(/);
  });

  it('o onConflict que falha com 42P10 saiu', () => {
    expect(semComentario, 'onConflict voltou sem índice único no banco').not.toMatch(/onConflict/);
  });

  it('as quatro gravações passam pela busca por chave natural', () => {
    const chamadas = semComentario.match(/acharIdPorChaveNatural\(/g) ?? [];
    // 1 declaração + 4 usos.
    expect(chamadas.length).toBe(5);
    for (const tabela of [
      'slack_channel_routes',
      'slack_agent_notifications',
      'slack_rag_sources',
      'slack_bot_bindings',
    ]) {
      expect(compacto, `${tabela} não busca pela chave natural antes de gravar`).toMatch(
        new RegExp(`acharIdPorChaveNatural\\( ?'${tabela}'`),
      );
    }
  });

  it('cada gravação escolhe entre update e insert', () => {
    for (const tabela of [
      'slack_channel_routes',
      'slack_agent_notifications',
      'slack_rag_sources',
      'slack_bot_bindings',
    ]) {
      expect(compacto, `${tabela} perdeu o update por id`).toMatch(
        new RegExp(`from\\( ?'${tabela}' ?\\) ?\\.update\\(payload\\) ?\\.eq\\( ?'id'`),
      );
      expect(compacto, `${tabela} perdeu o insert`).toMatch(
        new RegExp(`from\\( ?'${tabela}' ?\\) ?\\.insert\\(\\{ \\.\\.\\.payload,`),
      );
    }
  });

  it('as chaves naturais são as que a migration pretendia', () => {
    // Se o dono aplicar a DDL, estes são os índices únicos a criar — e a chave
    // usada aqui tem de continuar batendo com eles.
    expect(compacto).toMatch(
      /acharIdPorChaveNatural\( ?'slack_agent_notifications', ?\{ ?workspace_id: workspaceId, ?agent_id: input\.agent_id, ?channel_id: input\.channel_id,/,
    );
    expect(compacto).toMatch(
      /acharIdPorChaveNatural\( ?'slack_rag_sources', ?\{ ?workspace_id: workspaceId, ?channel_id: input\.channel_id,/,
    );
    expect(compacto).toMatch(
      /acharIdPorChaveNatural\( ?'slack_bot_bindings', ?\{ ?workspace_id: workspaceId,/,
    );
  });

  it('a busca é determinística, porque pode haver duplicata herdada', () => {
    const corpo = compacto.slice(
      compacto.indexOf('async function acharIdPorChaveNatural'),
      compacto.indexOf('export interface UpsertRouteInput'),
    );
    expect(corpo).toMatch(/\.order\( ?'id', ?\{ ?ascending: true ?\} ?\)/);
    expect(corpo).toMatch(/\.limit\(1\)/);
    // Erro de leitura não pode virar "não existe" e disparar um insert duplicado.
    expect(corpo, 'o erro da busca voltou a ser engolido').toMatch(/if \(error\) throw error/);
  });

  it('o id do formulário tem precedência sobre a chave natural', () => {
    /**
     * Regressão real pega na revisão adversarial desta PR. A busca pela chave
     * natural de `slack_channel_routes` é `(workspace_id, category, channel_id)`.
     * Editando uma rota e trocando a categoria ou o canal, a busca não acha
     * nada e a gravação caía no `insert`: em vez de alterar a rota que o
     * usuário abriu, criava uma segunda. `slack_agent_notifications` tinha o
     * mesmo defeito (trocar agente ou canal). `slack_rag_sources` já estava
     * certo — era a inconsistência que denunciava os outros dois.
     *
     * `slack_bot_bindings` fica fora de propósito: a chave é só
     * `workspace_id` e o input não tem `id`.
     */
    for (const tabela of [
      'slack_channel_routes',
      'slack_agent_notifications',
      'slack_rag_sources',
    ]) {
      // `includes` e não RegExp: `??`, `(` e `.` exigiriam escape triplo dentro
      // de template literal e já quebraram este guard uma vez.
      expect(
        compacto,
        `${tabela}: a busca pela chave natural precisa vir depois de idDoFormulario ??`,
      ).toContain(`idDoFormulario ?? (await acharIdPorChaveNatural('${tabela}'`);
    }
    // E o `id` não pode seguir no payload: num insert ele colidiria com a
    // primary key da linha que o usuário estava editando. As três gravações
    // acima tiram o `id` do input antes de montar o payload — `slack_bot_bindings`
    // continua com `...input` de propósito, porque seu input não tem `id`.
    const retiradas = compacto.match(/\{ id: idDoFormulario, \.\.\./g) ?? [];
    expect(retiradas.length, 'alguma gravação deixou de retirar o id do input').toBe(3);
    // O payload em si: espalha só o que sobrou da retirada, nunca o input nem o id.
    const payloads = [
      ...compacto.matchAll(
        /\{ id: idDoFormulario, \.\.\.(\w+) \} = input; const payload = \{([^;]*)\};/g,
      ),
    ];
    expect(payloads).toHaveLength(3);
    for (const [, campos, corpo] of payloads) {
      expect(corpo).toContain(`...${campos}`);
      expect(corpo, 'alguma gravação voltou a espalhar o id no payload').not.toMatch(
        /\.\.\.input\b|(?:^|[{,]\s*)id\s*[:,}]|idDoFormulario/,
      );
    }
  });

  it('o erro da gravação continua propagando para o toast', () => {
    // O hook mostra `toast.error` no onError; engolir aqui apagaria a mensagem.
    const gravacoes =
      semComentario.match(
        /const \{ data, error \} = await consulta[\s\S]{0,80}?if \(error\) throw error/g,
      ) ?? [];
    expect(gravacoes.length).toBe(4);
  });
});
