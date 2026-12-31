-- O consumo passa a somar so na cota do proprio agente.
--
-- Medido em producao em 30/12/2026: o gatilho `trg_usage_update_budget` (AFTER INSERT em
-- `usage_records`) chama `update_budget_on_usage()`, que faz
--   UPDATE public.budgets SET current_usd = current_usd + NEW.cost_usd
--   WHERE workspace_id = NEW.workspace_id AND is_active AND period = 'monthly';
-- sem nenhuma condicao de `agent_id`. Com as cotas por agente da 20261230050000, uma linha de
-- consumo de um agente somaria em TODAS as cotas do espaco: cada agente apareceria com 3x o que
-- gastou, chegaria ao alerta um terco antes e a cota deixaria de dizer quanto aquele agente gastou.
--
-- Aqui o gatilho soma na cota do proprio agente e, quando o agente nao tem cota mensal ativa, no
-- orcamento do espaco (agent_id NULL), que e o registro de consumo do espaco. Nenhuma linha de
-- consumo deixa de ser somada uma vez, e nenhuma e somada duas vezes.
--
-- Volta: docs/db/voltas/20261230051000_consumo_soma_na_cota_do_proprio_agente.sql

CREATE OR REPLACE FUNCTION public.update_budget_on_usage()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  UPDATE public.budgets
  SET current_usd = coalesce(current_usd, 0) + NEW.cost_usd,
      updated_at = now()
  WHERE workspace_id = NEW.workspace_id
    AND is_active = true
    AND period = 'monthly'
    AND (
      (NEW.agent_id IS NOT NULL AND agent_id = NEW.agent_id)
      OR (NEW.agent_id IS NOT NULL
          AND agent_id IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM public.budgets b
             WHERE b.agent_id = NEW.agent_id
               AND b.workspace_id = NEW.workspace_id
               AND b.is_active = true
               AND b.period = 'monthly'))
      OR (NEW.agent_id IS NULL AND agent_id IS NULL)
    );
  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.update_budget_on_usage() IS
  'Soma o consumo na cota mensal do proprio agente (budgets.agent_id = usage_records.agent_id). Sem cota do agente, soma no orcamento do espaco (agent_id NULL). Nunca em todos.';
