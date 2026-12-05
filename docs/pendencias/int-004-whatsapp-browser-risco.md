# P1 · Int-004 — Credenciais WhatsApp/Twilio lidas no browser (risco de vazamento)

**Regra**: RN-3/RN-8 · **Status**: **RESOLVIDA** (medido em 02/12/2026) · **Tipo**: feat/refactor · **Regra 8**: nao

## Medicao de 02/12/2026 — ja esta feito, exatamente como esta pendencia pedia

A solucao proposta aqui ("reescrever como edge function `whatsapp-outbound`") **existe**:
`supabase/functions/whatsapp-outbound/index.ts` esta na `main`, e
`src/services/whatsappOutboundService.ts` passou a ser um invocador — o cabecalho dele
cita esta pendencia por nome ("Architecture (Int-004)").

Os dois critérios de validacao desta pendencia foram conferidos por busca na arvore da
`main`, em `src/`:

| Procurado em `src/`                                                       | Ocorrencias |
| ------------------------------------------------------------------------- | ----------- |
| `api.twilio.com`, `graph.facebook.com`, `api.z-api.io`                    | **0**       |
| `twilio_auth_token`, `zapi_token`, `evolution_token`, `meta_access_token` | **0**       |

Nenhuma credencial de provedor e resolvida no browser.

**NAO verificado:** envio real com credencial valida, e a aba Network de um navegador de
verdade. O que esta verificado e que nao existe no codigo do front nenhum caminho que
leia token de provedor ou fale com host de provedor.

O texto abaixo e o registro historico e esta mantido de proposito.

## Problema

`src/services/whatsappOutboundService.ts:70-77,116,183,216,258` busca credenciais de Twilio/Meta/Z-API/Evolution do banco para dentro do browser e faz fetch direto para `api.twilio.com`, `graph.facebook.com`, `api.z-api.io`.
Hoje nao vaza porque a leitura esta quebrada (encrypted_value ilegivel como string) e CORS bloqueia. Mas o desenho expoe tokens de provedor no cliente.

## Risco real

Se Int-001 for consertado (decrypt server-side) SEM mover a chamada para o servidor, cria-se vazamento real de tokens no browser.

## Solucao

Reescrever como edge function `whatsapp-outbound` (recebe provider+mensagem, resolve credencial server-side, faz a chamada). O service front passa a chamar a edge.

## Validacao

- Nenhuma requisicao do browser referencia token de provedor (network tab).
- Envio via edge funciona com credencial valida.
- Enviar PR ANTES ou junto de Int-001.
