# P1 · Int-005 — .env.example documenta segredo que nenhuma linha le

**Regra**: RN-6 · **Status**: **REABERTA** (27/12/2026) · **Tipo**: docs/config · **Regra 8**: nao

## Medicao de 27/12/2026

- O fantasma Bitrix segue fora; das 4 variaveis abaixo so `BITRIX24_DOMAIN` continua no `.env.example` (as edges que
  liam as outras tres foram removidas).
- **Faltam no `.env.example`** nomes lidos pelo codigo: `OPENCLAW_URL` e `OPENCLAW_API_TOKEN`
  (`supabase/functions/openclaw-proxy/index.ts:75-76`), `OPENCLAW_WEBHOOK_SECRET` (`openclaw-webhook/index.ts:83`),
  `WHATSAPP_ROUTER_TOKEN` (`whatsapp-router/index.ts:44`) e `SLACK_NOTIFY_SECRET` (`slack-agent-notify/index.ts:63`).
- **Sobram no `.env.example`** 7 variaveis sem nenhum leitor em `src/`, `scripts/`, `supabase/`, `.github/` ou
  `vite.config.ts`: `VITE_LANGFUSE_PUBLIC_KEY`, `VITE_LANGFUSE_SECRET_KEY`, `VITE_LANGFUSE_HOST`,
  `VITE_OTEL_EXPORTER_OTLP_ENDPOINT`, `VITE_OTEL_SERVICE_NAME`, `VITE_APP_URL` e `VITE_APP_ENV`. Um "secret" com
  prefixo `VITE_` iria para o bundle publico se alguem o preenchesse.

## Medicao de 02/12/2026

- **O fantasma ja havia sido removido.** `grep BITRIX24 .env.example` nao devolve nada, e
  `grep -rn BITRIX24_WEBHOOK_TOKEN` no repo inteiro tambem nao: a variavel que ninguem
  lia saiu do arquivo em algum momento depois de 21/11.
- **Os 4 reais continuavam ausentes**, e sao lidos pelo codigo:
  - `BITRIX24_CLIENT_ID`, `BITRIX24_CLIENT_SECRET` -> `supabase/functions/bitrix24-oauth/index.ts`
  - `BITRIX24_DOMAIN` -> `bitrix24-oauth`, `bitrix24-api/index.ts:50`, `crm-bitrix-sync/index.ts`
  - `BITRIX24_APP_TOKEN` -> `bitrix24-webhook/index.ts:94`, por `requireEnv` (e o segredo
    compartilhado da assinatura, nao opcional)

Esta PR acrescenta os 4 ao `.env.example`, com `REPLACE_ME` e um comentario dizendo quem
le cada um. **Nenhum valor real entra no arquivo** — so nome de variavel.

O texto abaixo e o registro historico e esta mantido de proposito.

## Problema

`.env.example:29` documenta `BITRIX24_WEBHOOK_TOKEN`, variavel que NENHUMA linha de codigo le. Os 4 secrets Bitrix reais (`BITRIX24_CLIENT_ID`, `BITRIX24_CLIENT_SECRET`, `BITRIX24_DOMAIN`, `BITRIX24_APP_TOKEN`) estao ausentes do example.

## Solucao

Atualizar `.env.example`: remover/`deprecated` para `BITRIX24_WEBHOOK_TOKEN` e adicionar os 4 secrets reais + DEEPSEEK/OPENCLAW documentados.

## Validacao

- grep dos 4 nomes em codigo encontra uso.
- Nenhuma var documento fantasmas.
