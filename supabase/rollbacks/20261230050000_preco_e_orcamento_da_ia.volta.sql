-- Desfazer 20261230050000: tira as faixas de preco e os tetos por agente que ela inseriu.
--
-- So apaga o que a migration inseriu: preco das 8 linhas listadas e orcamento mensal por agente
-- com nome terminando em ' — teto mensal' e current_usd ainda em 0 (orcamento ja usado fica).

DELETE FROM public.model_pricing
 WHERE effective_to IS NULL
   AND model_pattern IN (
     'deepseek-flash', 'deepseek/deepseek-chat-v3-0324',
     'claude-sonnet-4', 'claude-haiku-4', 'gpt-4o', 'gpt-4o-mini',
     'gemini-2.5-pro', 'gemini-2.5-flash'
   );

DELETE FROM public.budgets
 WHERE period = 'monthly'
   AND name LIKE '% — teto mensal'
   AND coalesce(current_usd, 0) = 0;
