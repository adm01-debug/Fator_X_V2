# Performance de consulta — referência para agentes

Ler antes de escrever ou alterar **qualquer listagem em `src/services/`**. O `AGENTS.md` diz a regra em uma
linha; aqui está a forma canônica e de onde ela veio.

Medido sobre 171 arquivos: **120 `select()` sem `limit`/`range`/`single`/`maybeSingle`/`count` em 50 arquivos**
de `src/services/` e **162 `select('*')` em 56 arquivos** (inventário de services, §9.1 e §9.2). Nenhuma
dessas consultas estava errada por si — o repositório tem a técnica em três lugares e não tinha a convenção
escrita. Esta página é a convenção.

## A regra

Nenhuma função exportada de `src/services/` devolve conjunto de tamanho indeterminado. Toda listagem:

1. tem `limit` **com default** e `offset`, nos parâmetros;
2. ordena explicitamente (`created_at` descendente, salvo motivo);
3. devolve **`{ data, total }`** (ou o equivalente tipado da tabela, como `{ traces, total }`), nunca só o array.

## A forma canônica

`src/services/agentTracesService.ts:54-60` é o modelo a imitar — lista explícita de colunas, `count: 'exact'`,
ordenação, `range(offset, offset + limit - 1)` e defaults nos parâmetros:

```ts
export async function listAgentTraces(params: ListTracesParams = {}): Promise<ListTracesResult> {
  const { agentId, level, event, search, sinceHours = 24, from, to, limit = 500, offset = 0 } = params;
  let q = supabaseExternal
    .from('agent_traces')
    .select('id, agent_id, session_id, level, event, input, output, metadata, latency_ms, tokens_used, cost_usd, created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
```

`src/services/executionHistoryService.ts:152-157` é o segundo exemplo, com a forma que a maioria das listagens
de tabela deve seguir:

```ts
export async function listExecutions(
  filters?: ExecutionFilter,
  limit: number = 50,
  offset: number = 0,
): Promise<{ data: ExecutionRecord[]; total: number }> {
```

**A referência é essa, não `src/hooks/use-paginated-query.ts`.** O hook (`pageSize = 20` em `:55`, contagem e
dados em consultas separadas em `:84-89`, `.range(from, to)` em `:94`) serve ao componente que pagina **na
tela**. Service devolve página e total; quem pagina é o consumidor.

## Os três defaults do projeto

| Default   | Quando usar                                                                     | Origem                          |
| --------- | ------------------------------------------------------------------------------- | ------------------------------- |
| `limit = 50`  | listagem que vai para tabela na tela                                        | `executionHistoryService.ts:155` |
| `limit = 500` | série temporal / telemetria que alimenta gráfico                            | `agentTracesService.ts:55`       |
| `pageSize = 20` | consumidor é `usePaginatedQuery` (paginação visível na tela)              | `use-paginated-query.ts:55`      |

Escolher um limite fora desses três exige justificar na PR.

## Colunas

`select('*')` só é aceitável quando o consumidor usa de fato quase todas as colunas. Caso contrário, lista
explícita — como em `agentTracesService.ts:58`. Payload trafega pela rede e entra no cache do React Query;
coluna que ninguém lê é custo puro.

## Quando `count: 'exact'` é o problema, e não a solução

`{ count: 'exact' }` faz o Postgres varrer a tabela. Use **apenas** quando a tela mostra o total; para responder
"tem mais página?", peça `limit + 1` linhas e descarte a última.

Isso é um problema **diferente** do payload, com correção diferente. Hoje há consultas que são **só** contagem
em tabela de volume — `src/services/knowledgeService.ts:281-284` e `src/services/cerebroService.ts:17-20`
(três `select('*', { count: 'exact', head: true })` sem filtro em `documents`, `chunks` e `collections`).
Elas não baixam payload nenhum, mas varrem a tabela inteira. A saída não é `range`: é `count: 'planned'`/
estimado, ou coluna materializada.

## O atalho que não se deve tomar

**Não criar wrapper genérico** (`paginatedSelect(table, opts)`) para as etapas seguintes usarem. O preço já
está visível em `src/hooks/use-paginated-query.ts:8-20`: para escapar da recursão de tipos do `Database`, a
tipagem virou uma `interface QueryBuilder` manual com `select`/`eq`/`order`/`range` tipados a dedo, mais um
`eslint-disable-next-line react-hooks/exhaustive-deps` em `:109`. Nos services o problema seria multiplicado —
eles usam `.in()`, `.gte()`, `.lte()`, `.ilike()`, `.contains()`, `.not()` e `.maybeSingle()`.

O padrão aqui é **assinatura repetida, não abstração** — exatamente como `agentTracesService` e
`executionHistoryService` já fazem.
