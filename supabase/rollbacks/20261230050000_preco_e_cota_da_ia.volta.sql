-- Volta de 20261230050000_preco_e_cota_da_ia.sql.
-- Tira exatamente o que a entrega criou: as 3 faixas abertas de preco e as cotas por agente que
-- ela inseriu. Nao mexe em cota que ja existisse antes (a entrega nao cria nessa condicao) nem em
-- historico de preco com `effective_to` preenchido.

DELETE FROM public.budgets
 WHERE period = 'monthly'
   AND is_active
   AND current_usd = 0
   AND name LIKE '% — cota mensal'
   AND agent_id IN (SELECT id FROM public.agents);

DELETE FROM public.model_pricing
 WHERE effective_to IS NULL
   AND model_pattern IN ('claude-sonnet-4', 'claude-haiku-4', 'deepseek-flash')
   AND effective_from = TIMESTAMPTZ '2026-12-30 00:00:00-03';

COMMENT ON TABLE public.budgets IS NULL;