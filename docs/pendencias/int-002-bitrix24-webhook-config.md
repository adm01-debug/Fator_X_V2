# P1 · Int-002 — bitrix24-webhook fora do config.toml (401 no gateway)

**Regra**: RN-7 · **Status**: **RESOLVIDA** (medido em 02/12/2026) · **Tipo**: fix/base · **Regra 8**: nao se aplica mais

## Medicao de 02/12/2026 — ja esta feito

`supabase/config.toml` **tem** o bloco, nas linhas 21-22 da `main`:

```toml
[functions.bitrix24-webhook]
verify_jwt = false
```

Entao o 401 do gateway descrito abaixo nao acontece mais por esta causa. A parte de
`.env.example` (Int-005) foi fechada em PR separada: os 4 secrets reais do Bitrix estao
documentados lá agora.

**NAO verificado:** um POST real simulando o Bitrix chegando ao codigo. O que esta
verificado e a configuracao que causava o 401.

O texto abaixo e o registro historico e esta mantido de proposito.

## Problema

`supabase/config.toml` lista `verify_jwt = false` apenas para openclaw-webhook, whatsapp-router, rag-embed-backfill, slack-events-webhook, migrate-helper, widget-proxy. `bitrix24-webhook` NAO esta -> default `verify_jwt=true` -> Bitrix24 (nao emite JWT Supabase) recebe 401 antes de chegar ao codigo.

## Solucao

Adicionar ao `supabase/config.toml`:

```toml
[functions.bitrix24-webhook]
verify_jwt = false
```

E corrigir `.env.example` (Int-005): documentar `BITRIX24_CLIENT_ID/SECRET/DOMAIN/APP_TOKEN`.

## Validacao

- actionlint / deploy da edge.
- POST de teste simulando Bitrix chega ao codigo (sem 401).
