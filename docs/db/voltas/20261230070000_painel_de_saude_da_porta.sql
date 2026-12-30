-- Volta da 20261230070000: o painel de saude da porta deixa de existir. Nada de dado e apagado —
-- a funcao so le edge_invocations, usage_records e workspace_budgets.
DROP FUNCTION IF EXISTS public.porta_de_modelo_saude(integer, uuid);
