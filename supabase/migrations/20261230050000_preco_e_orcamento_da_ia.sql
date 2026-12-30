-- 2) A tabela de preco e o orcamento deixam de abrir vazios
--
-- PLANO-IA etapas 028 (contingencia) e 029 (painel de preco). Medido em producao em
-- 30/12/2026: `model_pricing` com 0 linhas e `budgets` com 0 linhas -- o painel de custo do
-- Agent Builder (BillingModule.tsx:363) mostrava "Nenhum preco cadastrado" e a projecao de
-- crescimento ficava desconhecida. `workspace_budgets` tinha o orcamento da IA (US$ 5/dia,
-- US$ 30/mes, hard_stop) mas a tabela por agente, que e a que o painel le, estava vazia.
--
-- Preco: as linhas saem do seed de 20260401200000, que nao esta em producao. Fonte DeepSeek
-- direto (api-docs.deepseek.com, 21/12/2026): 1k de entrada US$ 0,00015, 1k de saida US$ 0,0006.
-- Os demais ids sao os legados do seed (o sistema so chama o de cima: ai-provider.ts:22), com o
-- valor publicado pelo provedor na mesma data.
--
-- `effective_to NULL` = faixa vigente; reajuste entra como faixa nova e o historico fica datado
-- (20261202000000_pricing_com_vigencia.sql). O indice unico por model_pattern impede duas faixas
-- abertas para o mesmo modelo, por isso o ON CONFLICT.

INSERT INTO public.model_pricing (model_pattern, input_cost_per_1k, output_cost_per_1k)
VALUES
  ('deepseek-flash',                 0.00015,  0.0006),
  ('deepseek/deepseek-chat-v3-0324', 0.00028,  0.00042),
  ('claude-sonnet-4',                0.003,    0.015),
  ('claude-haiku-4',                 0.0008,   0.004),
  ('gpt-4o',                         0.005,    0.015),
  ('gpt-4o-mini',                    0.00015,  0.0006),
  ('gemini-2.5-pro',                 0.00125,  0.005),
  ('gemini-2.5-flash',               0.000075, 0.0003)
ON CONFLICT (model_pattern) WHERE effective_to IS NULL
DO UPDATE SET
  input_cost_per_1k  = EXCLUDED.input_cost_per_1k,
  output_cost_per_1k = EXCLUDED.output_cost_per_1k,
  updated_at         = now();

-- Orcamento por agente (tabela `budgets`, a que o painel le): sem linha, a projecao de custo do
-- agente fica sem teto. O teto real de gasto continua sendo o de `workspace_budgets`; esta linha
-- e o mesmo valor, por agente, para o painel nao abrir vazio. `current_usd` comeca em 0 e passa a
-- ser debitado pelo registro de uso.
INSERT INTO public.budgets (agent_id, workspace_id, name, period, limit_usd, current_usd, is_active, alert_threshold)
SELECT a.id, a.workspace_id, a.name || ' — teto mensal', 'monthly', wb.monthly_limit_usd, 0, true, wb.soft_threshold_pct / 100.0
  FROM public.agents a
  JOIN public.workspace_budgets wb ON wb.workspace_id = a.workspace_id
 WHERE NOT EXISTS (
   SELECT 1 FROM public.budgets b
    WHERE b.agent_id = a.id AND b.period = 'monthly' AND b.is_active
 );
