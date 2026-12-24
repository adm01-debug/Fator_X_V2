# P1 · Int-001 — workspace_secrets.key_value lido por 6 pontos apos remocao da coluna

**Regra**: RN-4/RN-5 · **Status**: **pendente, com a premissa invertida e o escopo dobrado** (medido em 02/12/2026) · **Tipo**: feat/fix · **Regra 8**: SIM (DDL + gestao de chave de criptografia) — **decisao do dono**

## ⚠️ Medicao de 02/12/2026 — leia antes de agir

**A premissa esta invertida.** Esta pendencia diz que a migration `20260405225419`
removeu `key_value` e que "recriar key_value e PROIBIDO". Medido em
`information_schema.columns` no banco de producao, a tabela `public.workspace_secrets`
tem **as duas** colunas:

| Coluna            | Tipo    | Nulo?        |
| ----------------- | ------- | ------------ |
| `key_value`       | `text`  | **NOT NULL** |
| `encrypted_value` | `bytea` | nulavel      |

Ou seja: a coluna de **texto claro nunca saiu**, e e ela que e **obrigatoria**. A
criptografada e a opcional. Nao ha nada a "recriar" — ha o contrario a fazer.

**O escopo e mais que o dobro do registrado.** A pendencia lista 6 pontos. Busca na
arvore da `main` por `key_value`, fora dos tipos gerados: **13 arquivos**.

- Front: `src/services/llmGatewayService.ts:204,211`, `src/services/settingsService.ts:63,92`
- Edges que **leem** a chave: `llm-gateway:519,550,571`, `eval-judge:108,118,125,132`,
  `rag-embed-v2:202`, `rag-rerank:63`, `rag-rerank-v2:201`, `rag-ingest:101`,
  `whatsapp-outbound:77`, `bitrix24-api:20`, `crm-bitrix-sync:76`
- Edges que **gravam**: `bitrix24-oauth:91,92`
- Usos que nao sao segredo (o campo guarda um dominio/telefone, nao uma chave):
  `bitrix24-webhook:116`, `whatsapp-webhook:344`

E `encrypted_value` **nao e usado por nenhuma linha de codigo** — so aparece nos tipos
gerados (`src/integrations/supabase/types.ts`). A coluna criptografada esta morta.

**O que existe de infraestrutura:** `pgcrypto` esta instalado (`pgp_sym_encrypt`/
`pgp_sym_decrypt` disponiveis) e existe a funcao de projeto `encrypt_secret_value` — o
lado da **escrita**. Nao existe funcao de projeto que **descriptografe**
`encrypted_value`, que e justamente o que o passo 1 desta pendencia pede.

**Exposicao hoje: nenhuma.** `public.workspace_secrets` tem **0 linhas** (medido). Nao ha
segredo de cliente guardado em texto claro neste momento — e e por isso que esta e a hora
de decidir, antes do primeiro cliente salvar uma chave.

**Por que isto e seu, e nao meu:** fechar isso exige (a) escolher onde vive a chave de
criptografia, (b) migration em producao para tornar `encrypted_value` obrigatorio e
`key_value` dispensavel, e (c) migrar 13 arquivos de leitura/escrita de uma vez, porque as
88 edges sobem juntas no deploy. Os tres sao decisao de dono pelas regras do repositorio.

**Observacao sobre os usos que nao sao segredo:** `bitrix24-webhook:116` e
`whatsapp-webhook:344` usam `key_value` como **identificador** (dominio Bitrix, telefone),
nao como credencial. Criptografar essa coluna sem tratar esses dois casos quebra os dois
webhooks — eles fazem `.eq('key_value', ...)`, que nao funciona sobre valor criptografado.
Este e o detalhe que faz a correcao sair errada em silencio.

O texto abaixo e o registro historico e esta mantido de proposito.

## Problema

Migration `20260405225419` removeu `key_value`; codigo nao migrou. Pontos que leem/escrevem `key_value`:

- `supabase/functions/llm-gateway/index.ts:518,549,570` (BYO-key OpenAI/Anthropic/Google/OpenRouter sempre vazia -> cadeia de fallback so tem HF_API_TOKEN e LOVABLE_API_KEY)
- `supabase/functions/bitrix24-oauth/index.ts:74,78` (callback OAuth nunca grava token)
- `supabase/functions/bitrix24-api/index.ts:20` (erro 42703 -> "Bitrix24 nao conectado")
- `supabase/functions/crm-bitrix-sync/index.ts:76` (sync nunca roda)
- `src/services/whatsappOutboundService.ts` (leitura errada, ver Int-004)

## Requisito

Escrever camada server-side de decrypt de `encrypted_value` ANTES (RN-5). Recriar key_value e PROIBIDO (voltaria texto claro).

## Solucao proposta

1. Nova funcao SQL/edge que descriptografa `encrypted_value` (chave de encriptacao em secret).
2. Migrar as 6 leituras para usar a camada.
3. Bitrix OAuth grava `encrypted_value` (criptografado) em vez de key_value.

## Validacao

- OAuth Bitrix grava token e API le.
- llm-gateway resolve BYO-key.
- crm-bitrix-sync roda.

---

## Medicao de 23/12/2026 — o codigo migrou; o que falta e so a criptografia

Reverificado no head da fold #607. A premissa "13 arquivos leem key_value" **nao
se sustenta mais**: a migracao de codigo foi feita.

| Frente | Estado medido | Evidencia |
| --- | --- | --- |
| Front (`settingsService`, `llmGatewayService`) | **migrado** | grava em `encrypted_value`; rotacao pela RPC `rotate_workspace_secret` |
| `llm-gateway`, `eval-judge`, `rag-*`, `whatsapp-outbound` | **migrado** | todos por `workspace_secret_value()` via `_shared/workspaceSecrets.ts` |
| `whatsapp-webhook` (identificador, nao segredo) | **migrado** | le so `key_name`/`workspace_id` e compara o valor pela RPC |
| `bitrix24-api`, `crm-bitrix-sync`, `bitrix24-oauth`, `bitrix24-webhook` | **extintos** | sunset Bitrix na #607 |
| Criptografia do valor | **AUSENTE** | `20261207010000:96` faz `encrypted_value = trim(p_value)` — texto puro numa coluna `bytea` |

**Conclusao:** nao ha codigo pendente a migrar. O unico item que sobra e o que
sempre foi decisao de dono (regra 8): escolher onde vive a chave e passar a usar
`pgp_sym_encrypt`/`pgp_sym_decrypt` na escrita e na leitura. Ate entao o nome
`encrypted_value` e enganoso, mas a **exposicao e nula** — a RPC e
`SECURITY DEFINER` concedida so ao `service_role` e o navegador nunca recebe o valor
(`get_masked_secrets`).
