# ADR 006: Dual-Client Architecture (Internal Auth + External Data)

## Status
Accepted — 2026-12-03 (etapa 147 do plano QA).

> **Decisão do dono (2026-12-03): manter os dois clients.** Os bancos do DataHub devem voltar a ser
> separados; por isso a arquitetura de dois clients fica aceita e a regra abaixo passa a ser escrita em
> termos que um script consegue contar. Se o dono decidir usar um banco só, esta decisão muda de "trocar o
> client" para "remover o client externo".

## Context
The Nexus Agents Studio requires a robust separation between user authentication and application data. We use a "Dual-Client" architecture where:
1. The primary `supabase` client (local) handles authentication, session management, and project-specific configuration.
2. The secondary `supabaseExternal` client handles all application data (agents, traces, workflows) stored in a dedicated high-performance database.

**Fato que muda a leitura de tudo:** hoje as duas URLs apontam para o **mesmo** projeto
(`.env.example:10` e `:19`). Toda chamada que usa o client errado é, portanto, **latente**: não falha em
runtime porque o banco é o mesmo. Os comentários de `.env.example:14-21` dizem que os valores estão
"espelhados para o mesmo banco" e que, quando os projetos externos do DataHub voltarem, basta trocar as duas
variáveis. No dia da troca, cada chamada no client errado passa a bater no banco errado sem erro de
compilação — por isso a regra é verificada por CI desde já.

## Decision
We will formalize the usage of two distinct Supabase clients, in mechanical terms:

- **`src/integrations/supabase/client.ts`** (importado como `supabase`): usado **somente** para
  `supabase.auth.*` e `supabase.functions.invoke(...)`. **Nenhum** `supabase.from(` e **nenhum**
  `supabase.rpc(` direto.
- **`src/integrations/supabase/externalClient.ts`** (importado como `supabaseExternal`): usado para **todo**
  `from()` e **toda** `rpc()` — diretos ou via `fromTable()` / `rpcCall()`.

### Exceção nominal
- `isUserLockedOut` (`src/lib/supabaseExtended.ts:35-42`): é operação de auth e usa o client local
  deliberadamente. O guard `src/test/architecture-dual-client.test.ts` trava isso nos dois sentidos.

Não existe outra exceção, e não existe exceção por diretório.

### O que a regra **não** proíbe
`fromTable()` e `rpcCall()` (`src/lib/supabaseExtended.ts:23,29,47-49`) são ancorados no client **externo**
(`looseClient = supabaseExternal`). Um arquivo que importa `client.ts` **e** usa `fromTable` **não** viola a
regra por esse caminho: ele toca o client de auth apenas para `auth.*` / `functions.invoke`. As violações
contadas pelo guard são as chamadas `supabase.from(` / `supabase.rpc(` **diretas** no identificador que o
import de `client.ts` vincula.

### Relação com o ADR-004
O `docs/adr/004-dynamic-table-access.md` autoriza `(supabase as any).from('tabela')` para tabelas planejadas.
Isso **não** autoriza escolher o client: quando houver, essa chamada deve usar o `supabaseExternal`. Este ADR
não reescreve nem revoga o 004.

### Verificação
A regra vale em **todo** `src/` e é contada por `scripts/ci/adr006-ratchet.mjs` em dois escopos, cada um com
baseline decrescente próprio em `scripts/ci/adr006-baseline.json`:

- `baseline` — `src/services/` e `src/integrations/`. Chegou a **0** na etapa 162 (as oito últimas chamadas
  eram `supabase.rpc` em `accountLockoutService`, `consentService`, `credentialVaultService` e
  `notebookSearchService`, migradas para `supabaseExternal`). Qualquer ocorrência nova quebra a CI.
- `baselineExtended` — `src/components/`, `src/hooks/`, `src/lib/`, `src/pages/` e `src/stores/`.
  Está em 110 (etapa 162); a redução é da Onda 4.

Casts (`supabase as Tipo`, inclusive multilinha) são resolvidos antes da contagem: conta a chamada real
`.from(`/`.rpc(`, não a referência ao alias tipado. Comentários, `import type` e arquivos
`*.test.*`/`*.spec.*` ficam de fora. Os testes de `src/test/architecture-dual-client.test.ts` cobrem a
exceção nominal `isUserLockedOut`.

### Synchronization
To ensure RLS works on the external client, the `AuthContext` must call `syncExternalAuth(session.access_token)` whenever the session changes.

## Consequences
- **Pros**: Better scalability, isolation of user credentials from business data, ability to use dedicated DB resources for intensive operations.
- **Cons**: Requires explicit token synchronization, slightly more complex service layer.
