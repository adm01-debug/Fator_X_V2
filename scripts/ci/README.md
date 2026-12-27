# scripts/ci — guards portados do Zapp Web V2

Guards e ratchets rodados por `.github/workflows/guards.yml`. Cada `*.mjs` tem o `*.unit.mjs` ao
lado; `node --test scripts/ci/*.unit.mjs` roda a suíte inteira (245 testes).

## Ratchets — não exigem repo limpo, exigem que não piore

| Script | Baseline | Medido aqui em 2026-11-08 | Como apertar |
|---|---|---|---|
| `lint-ratchet.mjs` | `eslint-baseline.json` | 24 ocorrências | corrija e `--update-baseline` |
| `typecheck-ratchet.mjs` | `typecheck-baseline.json` | 14 erros de tipo | idem |
| `implicit-any-ratchet.mjs` | `implicit-any-baseline.json` | 0 | já está em zero: qualquer novo quebra |
| `a11y-button-name-ratchet.mjs` | `a11y-button-name-baseline.json` | 280 violações | idem |
| `math-random-ratchet.mjs` | `math-random-baseline.json` | 0 fora da lista de exceções | idem |
| `adr006-ratchet.mjs` | `adr006-baseline.json` | 0 em `src/services`/`src/integrations` + 110 em `src/{components,hooks,lib,pages,stores}` (2026-12-04) | idem |
| `unbounded-select-ratchet.mjs` | `unbounded-select-baseline.json` | 96 consultas em 55 arquivos (2026-12-05) | corrija e baixe o baseline |

`adr006-ratchet.mjs` (etapa 148 de `docs/qa/04-PLANO.md`) conta `from(` / `rpc(` chamados pelo client de auth (`src/integrations/supabase/client.ts`) em `src/services` e `src/integrations`. Pelo ADR-006 esse client serve para `auth.*` e `functions.invoke`; todo `from()`/`rpc()` vai pelo `supabaseExternal`. Respeita `import ... as`, ignora `import type`, comentarios e `*.test.*`/`*.spec.*`; os dois clients e `src/lib/supabaseExtended.ts` ficam de fora. Hoje as duas URLs apontam para o mesmo projeto, entao a violacao e latente: o ratchet e a unica coisa que impede o numero de subir. Desde a etapa 162 o mesmo script roda um segundo escopo (`src/components`, `src/hooks`, `src/lib`, `src/pages`, `src/stores`) gravado em `baselineExtended`, com baseline separado para nao esconder o progresso do escopo antigo. O escopo antigo chegou a 0 na mesma etapa (8 chamadas `supabase.rpc` migradas para `supabaseExternal`); as 110 do escopo ampliado sao a fila da Onda 4. Casts (`supabase as Tipo`) sao resolvidos antes da contagem: so conta chamada real `.from(`/`.rpc(`, nao a referencia ao alias.
`math-random-ratchet.mjs` (etapa 140 de `docs/qa/04-PLANO.md`) conta `Math.random` em `src/` fora
de `ALLOWED_FILES`, que lista arquivo por arquivo os usos legítimos (id descartável, jitter visual,
backoff) com o motivo. Comentários e arquivos `*.test.*`/`*.spec.*` não contam. Uso novo em arquivo
não listado **pode** ser legítimo: acrescente ao `ALLOWED_FILES` com o motivo no mesmo PR, ou use uma
API melhor (`crypto.randomUUID`). O guard existe porque `Math.random` virou métrica de negócio na
tela em três lugares (etapas 105, 134, 135) — nunca é para isso.

`unbounded-select-ratchet.mjs` (etapa 262 de `docs/qa/04-PLANO.md`) conta consulta de leitura sem teto
em `src/services`, `src/hooks` e `src/lib`: cadeia que sai de `.from(` e tem `.select(`, sem `.limit(`,
`.range(`, `.single(`, `.maybeSingle(` e sem `{ count: ... }` no `select`. Mede por AST (TypeScript
compiler API), não por regex: a cadeia é quebrada em várias linhas e o teto costuma vir depois de um filtro
condicional, então regex de linha erra nos dois sentidos. Escritas (`insert`/`update`/`upsert`/`delete`) não
contam. É ratchet, não gate absoluto — exigir zero barraria toda PR antes de a correção das ondas terminar.

O ratchet falha só quando aparece ocorrência **nova**. Baixar o número é bem-vindo: rode com
`--update-baseline` no mesmo PR que corrige.

## Gate de dependências — ainda **não** ligado no CI

| Script | Baseline | Medido aqui em 2026-12-02 | Status |
|---|---|---|---|
| `audit-gate.mjs` | `audit-baseline.json` (vazio) | 1 high de runtime (`zod <4.6.6`), 1 high só de dev (`vite`) | criado na etapa 056; ligar no `Security Audit` é a etapa 058 |

Falha com `high`/`critical` de **runtime** fora do baseline, só relata as de **dev**, e falha quando
uma exceção do baseline tem `revisar_em` no passado — é isso que impede a exceção de virar
permanente, que é o defeito do `npm audit --audit-level=critical` atual (`ci.yml:30`).

## Guards que passam limpos hoje (bloqueiam no CI)

| Script | O que barra |
|---|---|
| `check-bundle-secrets.mjs` | JWT de `service_role` no `dist/` e `.env.production` com chave que não é anon |
| `check-e2e-artifact-secrets.mjs` | workflow que publica report do Playwright junto das credenciais de E2E |
| `check-edge-error-exposure.mjs` | edge function devolvendo `error.message`/`.stack` em resposta 5xx (vazamento de detalhe interno) |
| `commit-msg-lint.mjs` | mensagem de commit fora do Conventional Commits (hook `.husky/commit-msg`) |
| `gerar-matriz-edge-tabela.mjs --check` | `docs/migration/MATRIZ_EDGE_TABELA.md` fora de sincronia com `.from()` das edges |

`check-edge-error-exposure.mjs` só ficou bloqueante em 2026-11-09, depois de corrigir um buraco
real no próprio guard: a assinatura deste repo é `errorResponse(req, message, status, details?)`
(req primeiro — `_shared/cors.ts`), mas o regex original só detectava a ordem `errorResponse(err.message,
status, req)` do repo de origem do script (Zapp Web V2). A chamada na ordem certa deste repo
(`errorResponse(req, err.message, 500)`) não batia em nenhum padrão e ficava invisível. Corrigido com
checagem agnóstica de posição de argumento (varre todos os args do `errorResponse`, não assume
onde está `.message`/`.stack` nem o status) — revelou e permitiu corrigir 32 vazamentos reais em
produção que o guard original nunca tinha visto.

## Guards informativos — dívida herdada da main (não bloqueiam)

Rodam no job `achados-herdados` com `continue-on-error`. Números medidos em 2026-11-09:

| Script | Achados | O que é |
|---|---|---|
| `check-supabase-url-import-meta.mjs` | só acima do baseline | `src/` lendo `VITE_SUPABASE_URL`/`PUBLISHABLE_KEY` direto do `import.meta.env`; as herdadas estão em `supabase-url-baseline.json` e a catraca bloqueia pelo teste `src/test/supabase-url-catraca.test.ts` |
| `check-pr-workflow-secrets.mjs` | 14 (27/12/2026) | secret privilegiado referenciado em workflow de PR ou push irrestrito (`ci.yml`, `release-drafter.yml`) |

Quando o número de um deles chegar a zero, mova o passo para um job bloqueante.

## Inventário

`inventario-*.unit.mjs` testam `scripts/inventario/` (ver `inventario/estado/README.md`).

## Manifesto de edge functions

`scripts/edge-deploy/generate-manifest.mjs` lê `supabase/config.toml` + `supabase/functions/` e
grava `supabase/deployment-manifest.json` (87 funções, 124 arquivos, sha256 por função e do
manifesto inteiro). `--check` falha se o commitado não bater com a árvore — é o que detecta edge
alterada sem o manifesto atualizado. Rodado no job `artefatos-gerados`.

Do pipeline de deploy do Zapp (`collect-remote`, `deploy-plan`, `verify-remote`, `stable-inventory`,
`secrets-scope`, `health-check`, `smoke-functions`) só o manifesto foi portado: o resto exige
`SUPABASE_ACCESS_TOKEN` e o workflow `deploy-functions.yml`, que este repo não tem.
