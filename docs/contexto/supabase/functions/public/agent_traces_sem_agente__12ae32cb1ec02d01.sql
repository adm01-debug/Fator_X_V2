CREATE OR REPLACE FUNCTION public.agent_traces_sem_agente()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.agent_id = '00000000-0000-0000-0000-000000000000'::uuid THEN
    NEW.agent_id := NULL;
  END IF;
  RETURN NEW;
END $function$
