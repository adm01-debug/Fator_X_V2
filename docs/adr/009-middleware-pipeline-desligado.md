# ADR-009 — O `middlewarePipelineService` fica desligado, com o código preservado

- **Data:** 2026-12-04
- **Etapa do plano:** 189 (`docs/qa/04-PLANO.md`)
- **Estado:** aceito

## Contexto

`src/services/middlewarePipelineService.ts` (397 linhas) implementa um pipeline de
interceptors para requisições LLM: cache com TTL, retry com backoff, contagem de
tokens, redação de PII, contagem de custo. Medição feita em 04/12/2026:

- o único consumidor de produção é `src/services/index.ts` (barril do bundler);
- `MiddlewarePipelinePanel.tsx` menciona o nome só em comentário — não importa o service;
- os testes (`middleware-pipeline.test.ts`, `notification-and-middleware.test.ts`,
  bloco do `nexus-complete-test-suite.test.ts`) cobrem o service isolado.

Ou seja: **nenhuma requisição do produto passa por ele**. O caminho real de LLM tem,
no servidor, `llm-gateway` (orçamento, kill switch, guardrails, rate limit),
`_shared/rate-limiter.ts` e o retry próprio de `llmGatewayService.ts`.

## Decisão

O pipeline **continua no repositório, desligado, e declarado como desligado**:

- o cabeçalho do service registra que não está ligado e por quê;
- o painel em `MonitoringPage` mantém o selo **simulado** e o texto "não aplicada ao
  tráfego" (feito na etapa 188);
- nada novo é ligado ao pipeline até existir decisão de produto sobre ele.

## Por que não remover

O plano sugeria remover. A remoção destruiria trabalho de outro agente com 8 testes
sem ganho funcional, e a regra do projeto é preservar código parcial. O custo de
manter é o arquivo estar referenciado pelo barril; não entra no bundle enquanto
ninguém importar símbolos dele.

## Por que não ligar no front

Um interceptor de requisição só tem efeito onde a requisição sai — e ela sai da edge
function `llm-gateway`, em Deno, não do navegador. Ligar no cliente criaria a maquete
de uma maquete (interruptores que configuram um pipeline que nada atravessa) e um
segundo rate limit concorrente com `_shared/rate-limiter.ts`, que é o dono real.

## Se o pipeline for adotado

O destino é `supabase/functions/_shared/`, consumido pelo `llm-gateway`, **sem** uma
segunda camada de rate limit. É uma reescrita de ~400 linhas, não uma ligação, e
precisa de ADR próprio por tocar a function mais crítica do sistema.

## Consequências

- `grep -rn "middlewarePipelineService" src/ | grep -v test` continua devolvendo o
  service, o barril e o comentário do painel — estado declarado, não achado.
- Guard: `src/test/middleware-pipeline-desligado.test.ts` trava que o service não é
  importado por nada em produção, que o painel não o importa, e que o selo "simulado"
  existe.
