CREATE OR REPLACE FUNCTION public.ia_credito_so_acrescimo()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF TG_TABLE_NAME = 'ia_credito_papel' AND TG_OP = 'UPDATE' THEN
    IF OLD.revogado_em IS NULL AND NEW.revogado_em IS NOT NULL
       AND (to_jsonb(NEW) - 'revogado_por' - 'revogado_em' - 'revogado_motivo')
         = (to_jsonb(OLD) - 'revogado_por' - 'revogado_em' - 'revogado_motivo') THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'Histórico da carteira de IA: só acréscimo (% em %)', TG_OP, TG_TABLE_NAME USING ERRCODE = '42501';
END;
$function$
