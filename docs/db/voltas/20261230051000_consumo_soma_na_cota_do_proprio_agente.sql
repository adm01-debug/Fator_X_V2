-- Volta da 20261230051000: o gatilho volta a somar em todas as cotas mensais ativas do espaco,
-- como estava em producao em 30/12/2026.
CREATE OR REPLACE FUNCTION public.update_budget_on_usage()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  UPDATE public.budgets
  SET current_usd = current_usd + NEW.cost_usd,
      updated_at = now()
  WHERE workspace_id = NEW.workspace_id
    AND is_active = true
    AND period = 'monthly';
  RETURN NEW;
END;
$function$;
