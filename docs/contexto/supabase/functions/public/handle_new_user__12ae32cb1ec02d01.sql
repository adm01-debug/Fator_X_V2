CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Cadastro novo não ganha workspace nem papel (R6). Acesso só por convite de admin do workspace.
  RETURN NEW;
END;
$function$
