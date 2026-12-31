-- 028/029) O preco do modelo e a cota por agente deixam de abrir vazios, com a soma das cotas
-- dentro do teto do espaco.
--
-- Medido em producao em 30/12/2026: `model_pricing` com 0 linhas e `budgets` com 0 linhas — o
-- painel de custo do Agent Builder mostra "Nenhum preco cadastrado" e a projecao de gasto do
-- agente fica sem teto. O teto real continua sendo `workspace_budgets` (US$ 30/mes, US$ 5/dia,
-- hard_stop), e a soma das cotas dos agentes NUNCA passa desse teto: a cota de cada agente e
-- fatia do teto, nao o teto inteiro repetido (3 agentes x US$ 30 = US$ 90 seria gasto de US$ 90).
--
-- PRECO — cada faixa com a fonte e a data da consulta na pagina oficial do fornecedor:
--
--   claude-sonnet-4 / claude-haiku-4
--     fonte: docs.claude.com/en/docs/about-claude/pricing (Anthropic), consultado em 30/12/2026
--     Sonnet: entrada US$ 3,00 / saida US$ 15,00 por milhao de tokens -> 0,003 / 0,015 por 1k
--     Haiku:  entrada US$ 0,80 / saida US$  4,00 por milhao de tokens -> 0,0008 / 0,004 por 1k
--   deepseek-flash
--     fonte: api-docs.deepseek.com/quick_start/pricing (DeepSeek), consultado em 30/12/2026
--     entrada US$ 0,15 / saida US$ 0,60 por milhao de tokens -> 0,00015 / 0,0006 por 1k
--
-- So entram os modelos que os agentes usam hoje (medido: claude-haiku-4.5 e claude-sonnet-4-6).
-- Preco de modelo fora de uso entra quando alguem ligar o modelo, com a fonte daquele dia: preco
-- sem fonte e chute, e chute em custo vira conta errada.
--
-- `effective_to NULL` = faixa vigente; reajuste entra como faixa nova e o historico fica datado.
-- O indice unico por model_pattern com effective_to NULL impede duas faixas abertas do mesmo modelo.

INSERT INTO public.model_pricing (model_pattern, input_cost_per_1k, output_cost_per_1k, effective_from)
VALUES
  ('claude-sonnet-4', 0.003,   0.015, TIMESTAMPTZ '2026-12-30 00:00:00-03'),
  ('claude-haiku-4',  0.0008,  0.004, TIMESTAMPTZ '2026-12-30 00:00:00-03'),
  ('deepseek-flash',  0.00015, 0.0006, TIMESTAMPTZ '2026-12-30 00:00:00-03')
ON CONFLICT (model_pattern) WHERE effective_to IS NULL
DO UPDATE SET
  input_cost_per_1k  = EXCLUDED.input_cost_per_1k,
  output_cost_per_1k = EXCLUDED.output_cost_per_1k,
  updated_at         = now();

-- COTA POR AGENTE — a que o painel le (`budgets`). A soma das cotas ativas de um espaco e no
-- maximo o teto mensal dele: cada agente recebe teto/n_agentes, com a sobra dos centavos no
-- ultimo, para a soma fechar exata. Sem isso, o painel some o gasto de todos e passa do teto.
-- Se o teto do espaco mudar depois, ajustar a cota e migration nova (o historico de gasto fica).
INSERT INTO public.budgets (agent_id, workspace_id, name, period, limit_usd, current_usd, is_active, alert_threshold)
SELECT c.id, c.workspace_id, c.name || ' — cota mensal', 'monthly',
       round(c.cota, 2), 0, true, c.soft / 100.0
  FROM (
    SELECT a.id, a.workspace_id, a.name, coalesce(wb.soft_threshold_pct, 80) AS soft,
           (wb.monthly_limit_usd / n.qtd)
             + CASE WHEN a.rn = n.qtd
                    THEN wb.monthly_limit_usd
                         - round((wb.monthly_limit_usd / n.qtd)::numeric, 2) * n.qtd
                    ELSE 0 END AS cota
      FROM (
        SELECT ag.*, row_number() OVER (PARTITION BY ag.workspace_id ORDER BY ag.created_at, ag.id) AS rn
          FROM public.agents ag
      ) a
      JOIN public.workspace_budgets wb ON wb.workspace_id = a.workspace_id
      JOIN (SELECT workspace_id, count(*) AS qtd FROM public.agents GROUP BY workspace_id) n
        ON n.workspace_id = a.workspace_id
     WHERE coalesce(wb.monthly_limit_usd, 0) > 0
  ) c
 WHERE NOT EXISTS (
   SELECT 1 FROM public.budgets b
    WHERE b.agent_id = c.id AND b.period = 'monthly' AND b.is_active
 );

COMMENT ON TABLE public.budgets IS
  'Cota por agente que o painel le. A soma das cotas ativas de um espaco nao passa do teto de workspace_budgets; o teto que barra o gasto de verdade e check_budget sobre workspace_budgets.';