# ADR-008 — O marketplace vende em simulação e declara isso na tela

**Status:** aceito · **Data:** 04/12/2026 · **Etapas:** 182, 183, 185 do `docs/qa/04-PLANO.md`

## Contexto

A RPC `purchase_skill` (`supabase/migrations/20261126230000_recuperar_funcoes_e_tri…`, definição única)
grava a compra com `status = 'completed'` e `payment_provider = 'mock'` para skill paga, e `'free'` para
skill gratuita. Não existe gateway de pagamento no repositório: nenhuma chamada a Stripe, nenhuma cobrança,
`payment_ref` sempre nulo.

A coluna `skill_purchases.status` aceita `pending`, `completed`, `refunded` e `failed`, mas **só `completed`
é escrito** por qualquer caminho do sistema.

Medido em produção em 04/12/2026: `skill_marketplace_meta`, `skill_purchases`, `creator_payouts`,
`skill_registry`, `agent_skills`, `agent_installed_skills` e `skill_reviews` têm **0 linhas**. Nenhuma venda,
nenhum repasse e nenhum status inalcançável está em uso hoje.

## Decisão

1. **O banco não muda.** A RPC continua gravando `completed` + `mock`; o split continua calculado no servidor
   a partir de `v_meta.price_cents` e `skill_marketplace_meta.creator_payout_pct`.
2. **A tela declara a simulação.** `MarketplaceMonetizedPage.tsx` exibe o selo "cobrança simulada" no botão de
   compra de skill paga e no histórico de compras, e o toast de sucesso deixa de dizer "Compra concluída".
   Mesma forma do badge "simulado" de `AlertRuleEditor.tsx`.
3. **O CHECK de `skill_purchases` fica como está.** Estreitar para `('completed')` exigiria uma migration
   agora e outra para reabrir quando houver provedor real. O vocabulário é a intenção do ciclo de vida e
   `payment_provider` já distingue venda real de simulada; o que faltava era a tela não afirmar o que não
   aconteceu, e isso está resolvido no item 2.
4. **Nada gera dado financeiro a partir de simulação.** Não existe trigger que popule `creator_payouts` a
   partir de `skill_purchases`, e a página de payouts diz explicitamente que o cálculo de repasse não está
   ativo (etapa 184).

## Consequências

- Ligar cobrança real (desfecho (B) do plano) exige: provedor escolhido pelo dono, `payment_ref` preenchido,
  transições de `pending`/`failed`/`refunded` com escritor, e `get_creator_earnings` passando a filtrar por
  status — hoje ela soma `amount_cents` de **todas** as linhas sem filtro.
- Enquanto o provedor não existir, `creator_payout_pct` continua configurável apenas no banco (não há UI de
  edição do split, por decisão da etapa 185: quem define a comissão é a plataforma).

## Reversão

`git revert` dos commits das etapas 182/184/185 e remoção deste ADR. Nenhuma DDL foi aplicada em produção por
este ADR.
