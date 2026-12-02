# P1 · Int-003 — notification-sender retorna success sem entregar

**Regra**: RN-18 · **Status**: **RESOLVIDA** (medido em 02/12/2026) · **Tipo**: fix · **Regra 8**: nao

## ⚠️ Medicao de 02/12/2026 — nao ha o que corrigir

Os tres canais que esta pendencia acusa de "retornar success sem entregar" estao
implementados de verdade no HEAD atual, cada um com chamada HTTP real, recusa explicita
quando falta credencial e propagacao do erro do provedor:

| Canal          | Provedor                         | Sem credencial                                             | Erro do provedor                                                                        |
| -------------- | -------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `sendEmail`    | Resend (`api.resend.com/emails`) | `{ success: false, error: 'Email API not configured' }`    | `!resp.ok` -> `success: false` com o status                                             |
| `sendWhatsApp` | Evolution (`/message/sendText/`) | `{ success: false, error: 'WhatsApp API not configured' }` | `!resp.ok` -> `success: false` com o status                                             |
| `sendSlack`    | `slack.com/api/chat.postMessage` | `{ success: false, error: 'Slack token not configured' }`  | confere **`data.ok`**, nao so o status HTTP — a API do Slack devolve 200 com `ok:false` |

E a linha que a pendencia aponta como "marca entregue de todo jeito" grava
`status: sendResult.success ? 'sent' : 'failed'` — ou seja, falha e registrada como
falha.

O `default` do switch (`sendResult = { success: true }` para canal nao suportado) e
**inalcancavel**: `channel` e validado por `z.enum(['email','whatsapp','slack','in_app',
'webhook'])`, entao qualquer outro valor e recusado com 400 antes do switch. Mexer nele
seria churn sem mudanca de comportamento.

`in_app` devolver `success: true` sem chamada externa esta correto: a propria linha em
`notifications` e a entrega.

**NAO verificado:** entrega real com credencial valida — exigiria as chaves de Resend,
Evolution e Slack, que nao estao neste ambiente.

O texto abaixo e o registro historico e esta mantido de proposito.

## Problema

`supabase/functions/notification-sender/index.ts`:

- `sendEmail` sessao (:186-213) retorna `{success:true}` sem enviar nada.
- `sendWhatsApp` (:240), `sendSlack` (:267) idem.
- :118/:124 marcam notificacao como entregue mesmo assim.
  Alerta critico de compliance/incidente fica registrado como "enviado" tendo desaparecido.

## Solucao

Integrar provedor real (Resend/Postmark/SMTP) ou retornar `{success:false, reason:"no provider"}` com status "pendente" e log. Nunca mentir.
